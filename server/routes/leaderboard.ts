import { Router } from "express";
import crypto from "node:crypto";
import { z } from "zod";
import { getDb, toPlainList } from "../db/client.js";
import { getUserByApiToken, requireAuth } from "../lib/auth.js";

const router = Router();

function rangeCutoff(range: string): string | null {
  const now = new Date();
  if (range === "week") {
    const d = new Date(now.getTime() - 7 * 86400_000);
    return d.toISOString();
  }
  if (range === "month") {
    const d = new Date(now.getTime() - 30 * 86400_000);
    return d.toISOString();
  }
  return null;
}

router.get("/leaderboard", requireAuth, (req, res) => {
  const metric = req.query.metric === "time" ? "time" : "tokens";
  const range = req.query.range === "month" || req.query.range === "all" ? req.query.range : "week";
  const cutoff = rangeCutoff(range);
  const db = getDb();

  // Strictly opt-in only!
  const users = toPlainList<any>(
    db
      .prepare(
        `SELECT u.id, u.username, u.display_name, u.avatar, u.leaderboard_opt_in,
                p.tile_label, p.visibility as proj_vis
         FROM users u
         LEFT JOIN user_projects p ON p.user_id = u.id
         WHERE u.leaderboard_opt_in = 1`
      )
      .all()
  );

  const tokSql = cutoff
    ? "SELECT user_id, COALESCE(SUM(tokens), 0) as total FROM token_usage WHERE recorded_at >= ? GROUP BY user_id"
    : "SELECT user_id, COALESCE(SUM(tokens), 0) as total FROM token_usage GROUP BY user_id";
  const tokRows = (cutoff ? db.prepare(tokSql).all(cutoff) : db.prepare(tokSql).all()) as { user_id: string; total: number }[];
  const tokMap = new Map(tokRows.map((r) => [r.user_id, Number(r.total)]));

  const timeSql = cutoff
    ? "SELECT user_id, COALESCE(SUM(duration_minutes), 0) as total FROM focus_sessions WHERE ended_at >= ? GROUP BY user_id"
    : "SELECT user_id, COALESCE(SUM(duration_minutes), 0) as total FROM focus_sessions GROUP BY user_id";
  const timeRows = (cutoff ? db.prepare(timeSql).all(cutoff) : db.prepare(timeSql).all()) as { user_id: string; total: number }[];
  const timeMap = new Map(timeRows.map((r) => [r.user_id, Number(r.total)]));

  const streakFor = (uid: string) => {
    const days = db
      .prepare("SELECT DISTINCT substr(ended_at, 1, 10) as day FROM focus_sessions WHERE user_id = ? ORDER BY day DESC")
      .all(uid) as { day: string }[];
    let streak = 0;
    const today = new Date();
    for (let i = 0; i < 365; i++) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      if (days.some((r) => r.day === key)) streak++;
      else if (i > 0) break;
    }
    return streak;
  };

  const entries = users.map((u) => {
    const showProj = u.id === req.user!.id || u.proj_vis === "everyone" || u.proj_vis === "rooms";
    return {
      userId: u.id,
      username: u.username,
      displayName: u.display_name,
      avatar: u.avatar,
      projectLabel: showProj ? (u.tile_label || "") : "",
      tokens: tokMap.get(u.id) || 0,
      minutes: timeMap.get(u.id) || 0,
      streakDays: streakFor(u.id),
      isMe: u.id === req.user!.id,
    };
  });

  const byTokens = [...entries].sort((a, b) => b.tokens - a.tokens || b.minutes - a.minutes);
  const byTime = [...entries].sort((a, b) => b.minutes - a.minutes || b.tokens - a.tokens);

  const primary = (metric === "tokens" ? byTokens : byTime).map((e, i) => ({ ...e, rank: i + 1 }));
  const altRankMap = new Map((metric === "tokens" ? byTime : byTokens).map((e, i) => [e.userId, i + 1]));

  const meIndex = primary.findIndex((e) => e.isMe);
  const meEntry = meIndex >= 0 ? primary[meIndex] : null;
  const aboveEntry = meIndex > 0 ? primary[meIndex - 1] : null;

  res.json({
    metric,
    range,
    totalSharing: primary.length,
    optedIn: Boolean(req.user!.leaderboard_opt_in),
    podium: primary.slice(0, 3),
    rows: primary.slice(0, 25),
    me: meEntry
      ? {
          ...meEntry,
          altRank: altRankMap.get(meEntry.userId) ?? null,
          above: aboveEntry
            ? {
                displayName: aboveEntry.displayName,
                rank: aboveEntry.rank,
                tokensDiff: Math.max(0, aboveEntry.tokens - meEntry.tokens),
                minutesDiff: Math.max(0, aboveEntry.minutes - meEntry.minutes),
              }
            : null,
        }
      : null,
  });
});

const reportTokenSchema = z.object({
  tokens: z.number().int().positive().max(1_000_000_000),
  agent: z.string().trim().max(40).optional().default("cursor"),
  project: z.string().trim().max(80).optional().default(""),
  recordedAt: z.string().datetime().optional(),
});

router.post("/tokens/report", (req, res) => {
  // Accept Bearer API token OR authenticated session cookie
  const authHeader = req.headers.authorization || "";
  let targetUser = req.user || null;
  let source: "api" | "manual" = "manual";

  if (authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    const byToken = getUserByApiToken(token);
    if (!byToken) {
      res.status(401).json({ error: "Invalid API token" });
      return;
    }
    targetUser = byToken;
    source = "api";
  }

  if (!targetUser) {
    res.status(401).json({ error: "Authentication or Bearer API token required" });
    return;
  }

  const parsed = reportTokenSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid token report" });
    return;
  }

  const d = parsed.data;
  const db = getDb();
  const id = "tk_" + crypto.randomUUID().slice(0, 8);
  const recordedAt = d.recordedAt || new Date().toISOString();
  db.prepare(
    "INSERT INTO token_usage (id, user_id, tokens, agent, project, source, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).run(id, targetUser.id, d.tokens, d.agent, d.project, source, recordedAt);

  res.status(201).json({ id, tokens: d.tokens, agent: d.agent, project: d.project, source, recordedAt });
});

export default router;
