import { Router } from "express";
import crypto from "node:crypto";
import { z } from "zod";
import { getDb, toPlain } from "../db/client.js";
import { AuthUser, generateApiToken, requireAuth, sanitizeUser } from "../lib/auth.js";
import { getUserSetupForViewer, sharesStudyRoom, ViewContext } from "../lib/visibility.js";

const router = Router();

const visibilityEnum = z.enum(["everyone", "rooms", "only_me"]);
const themeEnum = z.enum(["dark", "night", "morning", "sunset", "sage"]);

function getUserStats(userId: string) {
  const db = getDb();
  const totals = db
    .prepare("SELECT COALESCE(SUM(duration_minutes), 0) as mins, COUNT(*) as cnt FROM focus_sessions WHERE user_id = ?")
    .get(userId) as { mins: number; cnt: number };
  const days = db
    .prepare("SELECT DISTINCT substr(ended_at, 1, 10) as day FROM focus_sessions WHERE user_id = ? ORDER BY day DESC")
    .all(userId) as { day: string }[];
  let streak = 0;
  const today = new Date();
  for (let i = 0; i < 365; i++) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    if (days.some((r) => r.day === key)) streak++;
    else if (i > 0) break;
  }
  const freqRooms = db
    .prepare(
      `SELECT room_name as name, COUNT(*) as sessions
       FROM focus_sessions WHERE user_id = ?
       GROUP BY room_name ORDER BY sessions DESC LIMIT 4`
    )
    .all(userId) as { name: string; sessions: number }[];

  const recentActivity = db
    .prepare(
      `SELECT id, room_name, task_title, duration_minutes, ended_at
       FROM focus_sessions WHERE user_id = ?
       ORDER BY ended_at DESC LIMIT 5`
    )
    .all(userId) as { id: string; room_name: string; task_title: string; duration_minutes: number; ended_at: string }[];

  return {
    totalHours: Math.round(totals.mins / 60),
    totalMinutes: totals.mins,
    totalSessions: totals.cnt,
    streakDays: streak,
    frequentRooms: freqRooms,
    recentActivity,
  };
}

router.get("/profile/me", requireAuth, (req, res) => {
  const u = req.user!;
  const asParam = req.query.as as string | undefined;
  const ctx: ViewContext = asParam === "everyone" || asParam === "rooms" ? asParam : "self";
  const setup = getUserSetupForViewer(u.id, u.id, ctx);
  const stats = getUserStats(u.id);
  res.json({
    user: sanitizeUser(u, true),
    setup,
    stats,
    viewContext: ctx,
  });
});

router.get("/profile/:username", requireAuth, (req, res) => {
  const db = getDb();
  const row = db.prepare("SELECT * FROM users WHERE LOWER(username) = ?").get(String(req.params.username).toLowerCase());
  if (!row) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  const target = toPlain<AuthUser>(row);
  const isSelf = target.id === req.user!.id;
  const reqCtx = req.query.context === "rooms" ? "rooms" : "everyone";
  // "rooms" visibility is only honoured when the viewer actually shares a study room with the owner.
  const ctx: ViewContext = isSelf ? "self" : reqCtx === "rooms" && sharesStudyRoom(req.user!.id, target.id) ? "rooms" : "everyone";
  const setup = getUserSetupForViewer(target.id, req.user!.id, ctx);
  const stats = getUserStats(target.id);
  res.json({
    user: sanitizeUser(target, isSelf),
    setup,
    stats,
    viewContext: ctx,
  });
});

const patchProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(40).optional(),
  bio: z.string().trim().max(240).optional(),
  avatar: z.string().regex(/^p(0[1-9]|1[0-6])$/).optional(),
  tagLabel: z.string().trim().max(30).optional(),
});

router.patch("/profile/me", requireAuth, (req, res) => {
  const parsed = patchProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid profile data" });
    return;
  }
  const db = getDb();
  const u = req.user!;
  const d = parsed.data;
  db.prepare(
    "UPDATE users SET display_name = ?, bio = ?, avatar = ?, tag_label = ? WHERE id = ?"
  ).run(
    d.displayName ?? u.display_name,
    d.bio ?? u.bio,
    d.avatar ?? u.avatar,
    d.tagLabel ?? u.tag_label,
    u.id
  );
  const updated = toPlain<AuthUser>(db.prepare("SELECT * FROM users WHERE id = ?").get(u.id));
  res.json({ user: sanitizeUser(updated, true) });
});

const createSetupSchema = z.object({
  kind: z.enum(["agent", "skill", "stack"]),
  name: z.string().trim().min(1).max(60),
  subtitle: z.string().trim().max(120).optional().default(""),
  icon: z.string().trim().max(32).optional().default("cursor"),
  meta: z.string().trim().max(32).optional().default(""),
  visibility: visibilityEnum.default("everyone"),
});

router.post("/profile/setup", requireAuth, (req, res) => {
  const parsed = createSetupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid setup item" });
    return;
  }
  const db = getDb();
  const id = "su_" + crypto.randomUUID().slice(0, 8);
  const d = parsed.data;
  db.prepare(
    `INSERT INTO user_setup_items (id, user_id, kind, name, subtitle, icon, meta, visibility, sort_order, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 99, ?)`
  ).run(id, req.user!.id, d.kind, d.name, d.subtitle, d.icon, d.meta, d.visibility, new Date().toISOString());
  res.status(201).json({ id, ...d });
});

const patchSetupSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  subtitle: z.string().trim().max(120).optional(),
  icon: z.string().trim().max(32).optional(),
  meta: z.string().trim().max(32).optional(),
  visibility: visibilityEnum.optional(),
});

router.patch("/profile/setup/:id", requireAuth, (req, res) => {
  const parsed = patchSetupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid update" });
    return;
  }
  const db = getDb();
  const row = db.prepare("SELECT * FROM user_setup_items WHERE id = ?").get(req.params.id) as Record<string, string> | undefined;
  if (!row) {
    res.status(404).json({ error: "Item not found" });
    return;
  }
  if (row.user_id !== req.user!.id) {
    res.status(403).json({ error: "Not authorized to modify this item" });
    return;
  }
  const d = parsed.data;
  db.prepare(
    "UPDATE user_setup_items SET name = ?, subtitle = ?, icon = ?, meta = ?, visibility = ? WHERE id = ?"
  ).run(
    d.name ?? row.name,
    d.subtitle ?? row.subtitle,
    d.icon ?? row.icon,
    d.meta ?? row.meta,
    d.visibility ?? row.visibility,
    req.params.id
  );
  res.json({ ok: true });
});

router.delete("/profile/setup/:id", requireAuth, (req, res) => {
  const db = getDb();
  const row = db.prepare("SELECT user_id FROM user_setup_items WHERE id = ?").get(req.params.id) as { user_id: string } | undefined;
  if (!row) {
    res.status(404).json({ error: "Item not found" });
    return;
  }
  if (row.user_id !== req.user!.id) {
    res.status(403).json({ error: "Not authorized to delete this item" });
    return;
  }
  db.prepare("DELETE FROM user_setup_items WHERE id = ?").run(req.params.id);
  res.json({ ok: true });
});

const projectSchema = z.object({
  title: z.string().trim().min(1).max(100),
  description: z.string().trim().max(300).optional().default(""),
  progressPct: z.number().int().min(0).max(100).optional().default(0),
  tasksDone: z.number().int().min(0).optional().default(0),
  tasksTotal: z.number().int().min(0).optional().default(0),
  dueLabel: z.string().trim().max(30).optional().default(""),
  tags: z.array(z.string().trim().max(24)).max(6).optional().default([]),
  repoUrl: z.string().trim().max(200).optional().default(""),
  tileLabel: z.string().trim().max(24).optional().default(""),
  visibility: visibilityEnum.default("rooms"),
});

router.put("/profile/project", requireAuth, (req, res) => {
  const parsed = projectSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid project data" });
    return;
  }
  const db = getDb();
  const d = parsed.data;
  const now = new Date().toISOString();
  const existing = db.prepare("SELECT id FROM user_projects WHERE user_id = ?").get(req.user!.id) as { id: string } | undefined;
  if (existing) {
    db.prepare(
      `UPDATE user_projects
       SET title=?, description=?, progress_pct=?, tasks_done=?, tasks_total=?, due_label=?, tags_json=?, repo_url=?, tile_label=?, visibility=?, updated_at=?
       WHERE user_id=?`
    ).run(d.title, d.description, d.progressPct, d.tasksDone, d.tasksTotal, d.dueLabel, JSON.stringify(d.tags), d.repoUrl, d.tileLabel, d.visibility, now, req.user!.id);
  } else {
    db.prepare(
      `INSERT INTO user_projects (id, user_id, title, description, progress_pct, tasks_done, tasks_total, due_label, tags_json, repo_url, tile_label, visibility, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run("pr_" + crypto.randomUUID().slice(0, 8), req.user!.id, d.title, d.description, d.progressPct, d.tasksDone, d.tasksTotal, d.dueLabel, JSON.stringify(d.tags), d.repoUrl, d.tileLabel, d.visibility, now);
  }
  res.json({ ok: true, project: d });
});

const settingsSchema = z.object({
  theme: themeEnum.optional(),
  matchSystem: z.boolean().optional(),
  warmGlow: z.boolean().optional(),
  reduceMotion: z.boolean().optional(),
  joinCamOff: z.boolean().optional(),
  showTerminalWhenCamOff: z.boolean().optional(),
  notifyRoomSoon: z.boolean().optional(),
  notifyFollowLive: z.boolean().optional(),
  showSetupOnTile: z.boolean().optional(),
  leaderboardOptIn: z.boolean().optional(),
  dailyGoalMinutes: z.number().int().min(15).max(720).optional(),
});

router.patch("/settings", requireAuth, (req, res) => {
  const parsed = settingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid settings" });
    return;
  }
  const db = getDb();
  const u = req.user!;
  const d = parsed.data;
  const b = (val: boolean | undefined, fallback: number) => (val === undefined ? fallback : val ? 1 : 0);

  db.prepare(
    `UPDATE users SET
      theme = ?, match_system = ?, warm_glow = ?, reduce_motion = ?,
      join_cam_off = ?, show_terminal_when_cam_off = ?, notify_room_soon = ?,
      notify_follow_live = ?, show_setup_on_tile = ?, leaderboard_opt_in = ?,
      daily_goal_minutes = ?
     WHERE id = ?`
  ).run(
    d.theme ?? u.theme,
    b(d.matchSystem, u.match_system),
    b(d.warmGlow, u.warm_glow),
    b(d.reduceMotion, u.reduce_motion),
    b(d.joinCamOff, u.join_cam_off),
    b(d.showTerminalWhenCamOff, u.show_terminal_when_cam_off),
    b(d.notifyRoomSoon, u.notify_room_soon),
    b(d.notifyFollowLive, u.notify_follow_live),
    b(d.showSetupOnTile, u.show_setup_on_tile),
    b(d.leaderboardOptIn, u.leaderboard_opt_in),
    d.dailyGoalMinutes ?? u.daily_goal_minutes,
    u.id
  );
  const updated = toPlain<AuthUser>(db.prepare("SELECT * FROM users WHERE id = ?").get(u.id));
  res.json({ user: sanitizeUser(updated, true) });
});

router.post("/settings/regenerate-token", requireAuth, (req, res) => {
  const db = getDb();
  const newToken = generateApiToken();
  db.prepare("UPDATE users SET api_token = ? WHERE id = ?").run(newToken, req.user!.id);
  res.json({ apiToken: newToken });
});

export default router;
