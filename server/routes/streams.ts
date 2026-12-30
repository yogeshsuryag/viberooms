import { Router } from "express";
import crypto from "node:crypto";
import { z } from "zod";
import { getDb, toPlain, toPlainList } from "../db/client.js";
import { requireAuth } from "../lib/auth.js";
import { getUserSetupForViewer } from "../lib/visibility.js";
import { hub } from "../ws/hub.js";

const router = Router();

router.get("/streams", requireAuth, (req, res) => {
  const db = getDb();
  const category = (req.query.category as string | undefined) || "";
  const tab = (req.query.tab as string | undefined) || "live";

  const rows = toPlainList<any>(
    db
      .prepare(
        `SELECT l.*, u.username, u.display_name, u.avatar
         FROM livestreams l
         JOIN users u ON u.id = l.host_user_id
         ORDER BY l.viewer_count DESC, l.started_at DESC`
      )
      .all()
  );

  const followingSet = new Set(
    (db.prepare("SELECT following_id FROM follows WHERE follower_id = ?").all(req.user!.id) as { following_id: string }[]).map(
      (r) => r.following_id
    )
  );
  const reminderSet = new Set(
    (
      db
        .prepare("SELECT target_id FROM room_reminders WHERE user_id = ? AND target_type = 'stream'")
        .all(req.user!.id) as { target_id: string }[]
    ).map((r) => r.target_id)
  );

  const followerCounts = new Map<string, number>();
  for (const r of db.prepare("SELECT following_id, COUNT(*) as c FROM follows GROUP BY following_id").all() as any[]) {
    followerCounts.set(r.following_id, Number(r.c));
  }

  const mapped = rows.map((s) => {
    const setup = getUserSetupForViewer(s.host_user_id, req.user!.id, "everyone");
    const livePeers = hub.getChannelPeers(`stream:${s.id}`).length;
    return {
      id: s.id,
      title: s.title,
      category: s.category,
      visibility: s.visibility,
      tags: JSON.parse(s.tags_json || "[]") as string[],
      status: s.status,
      viewerCount: s.status === "live" ? s.viewer_count + livePeers : 0,
      codePreview: s.code_preview,
      codeTab: s.code_tab,
      scheduledLabel: s.scheduled_label,
      startedAt: s.started_at,
      reminded: reminderSet.has(s.id),
      host: {
        id: s.host_user_id,
        username: s.username,
        displayName: s.display_name,
        avatar: s.avatar,
        followers: (followerCounts.get(s.host_user_id) || 0) + (s.host_user_id === "u_luca" ? 1200 : 120),
        isFollowing: followingSet.has(s.host_user_id),
        setup,
      },
    };
  });

  let live = mapped.filter((s) => s.status === "live");
  if (category) {
    live = live.filter((s) => s.category.toLowerCase() === category.toLowerCase());
  }
  if (tab === "following") {
    live = live.filter((s) => s.host.isFollowing);
  }
  const scheduled = mapped.filter((s) => s.status === "scheduled");
  const replays = mapped.filter((s) => s.status === "ended");

  res.json({ live, scheduled, replays, liveCount: mapped.filter((s) => s.status === "live").length });
});

const goLiveSchema = z.object({
  title: z.string().trim().min(2).max(120),
  category: z.string().trim().min(1).max(40).default("Coding"),
  visibility: z.enum(["public", "unlisted"]).default("public"),
  tags: z.array(z.string().trim().max(24)).max(6).optional().default([]),
  showSetup: z.boolean().optional().default(true),
  showProject: z.boolean().optional().default(true),
  showTimer: z.boolean().optional().default(false),
  allowWatchParties: z.boolean().optional().default(true),
});

router.post("/streams", requireAuth, (req, res) => {
  const parsed = goLiveSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid stream settings" });
    return;
  }
  const d = parsed.data;
  const db = getDb();
  const id = "ls_" + crypto.randomUUID().slice(0, 8);
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO livestreams (
      id, host_user_id, title, category, visibility, tags_json, status, viewer_count,
      show_setup, show_project, show_timer, allow_watch_parties, code_preview, code_tab, scheduled_label, started_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'live', 1, ?, ?, ?, ?, '', 'live', '', ?)`
  ).run(
    id, req.user!.id, d.title, d.category, d.visibility, JSON.stringify(d.tags),
    d.showSetup ? 1 : 0, d.showProject ? 1 : 0, d.showTimer ? 1 : 0, d.allowWatchParties ? 1 : 0, now
  );

  res.status(201).json({ id, status: "live" });
});

router.get("/streams/:id", requireAuth, (req, res) => {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT l.*, u.username, u.display_name, u.avatar
       FROM livestreams l JOIN users u ON u.id = l.host_user_id
       WHERE l.id = ?`
    )
    .get(req.params.id);
  if (!row) {
    res.status(404).json({ error: "Stream not found" });
    return;
  }
  const s = toPlain<any>(row);
  const isFollowing = Boolean(
    db.prepare("SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?").get(req.user!.id, s.host_user_id)
  );
  const followerCount =
    ((db.prepare("SELECT COUNT(*) as c FROM follows WHERE following_id = ?").get(s.host_user_id) as { c: number })?.c || 0) +
    (s.host_user_id === "u_luca" ? 1200 : 120);

  const setup = getUserSetupForViewer(s.host_user_id, req.user!.id, "everyone");
  const messages = toPlainList<any>(
    db
      .prepare(
        `SELECT m.id, m.body, m.is_system, m.created_at, u.id as user_id, u.username, u.display_name, u.avatar
         FROM stream_messages m JOIN users u ON u.id = m.user_id
         WHERE m.stream_id = ? ORDER BY m.created_at ASC LIMIT 100`
      )
      .all(s.id)
  ).map((m) => ({
    id: m.id,
    userId: m.user_id,
    username: m.username,
    displayName: m.display_name,
    avatar: m.avatar,
    body: m.body,
    isSystem: Boolean(m.is_system),
    createdAt: m.created_at,
  }));

  const moreLive = toPlainList<any>(
    db
      .prepare(
        `SELECT l.id, l.title, l.category, l.viewer_count, u.display_name, u.avatar
         FROM livestreams l JOIN users u ON u.id = l.host_user_id
         WHERE l.status = 'live' AND l.id != ? ORDER BY l.viewer_count DESC`
      )
      .all(s.id)
  ).map((m) => ({
    id: m.id,
    title: m.title,
    category: m.category,
    viewerCount: m.viewer_count,
    hostName: m.display_name,
    hostAvatar: m.avatar,
  }));

  const livePeers = hub.getChannelPeers(`stream:${s.id}`);

  res.json({
    stream: {
      id: s.id,
      title: s.title,
      category: s.category,
      tags: JSON.parse(s.tags_json || "[]") as string[],
      status: s.status,
      viewerCount: s.viewer_count + livePeers.length,
      codePreview: s.code_preview,
      codeTab: s.code_tab,
      startedAt: s.started_at,
      isHost: s.host_user_id === req.user!.id,
      hasLiveBroadcaster: livePeers.some((p) => p.isHost),
      host: {
        id: s.host_user_id,
        username: s.username,
        displayName: s.display_name,
        avatar: s.avatar,
        followers: followerCount,
        isFollowing,
        setup,
      },
    },
    messages,
    moreLive,
  });
});

router.post("/streams/:id/end", requireAuth, (req, res) => {
  const db = getDb();
  const row = db.prepare("SELECT host_user_id FROM livestreams WHERE id = ?").get(req.params.id) as { host_user_id: string } | undefined;
  if (!row) {
    res.status(404).json({ error: "Stream not found" });
    return;
  }
  if (row.host_user_id !== req.user!.id) {
    res.status(403).json({ error: "Only the host can end this stream" });
    return;
  }
  db.prepare("UPDATE livestreams SET status = 'ended', ended_at = ? WHERE id = ?").run(new Date().toISOString(), req.params.id);
  hub.broadcast(`stream:${req.params.id}`, { type: "stream:ended" });
  res.json({ ok: true });
});

router.post("/streams/:id/follow", requireAuth, (req, res) => {
  const db = getDb();
  const row = db.prepare("SELECT host_user_id FROM livestreams WHERE id = ?").get(req.params.id) as { host_user_id: string } | undefined;
  if (!row) {
    res.status(404).json({ error: "Stream not found" });
    return;
  }
  const existing = db
    .prepare("SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?")
    .get(req.user!.id, row.host_user_id);
  if (existing) {
    db.prepare("DELETE FROM follows WHERE follower_id = ? AND following_id = ?").run(req.user!.id, row.host_user_id);
    res.json({ isFollowing: false });
  } else {
    db.prepare("INSERT INTO follows (follower_id, following_id, created_at) VALUES (?, ?, ?)").run(
      req.user!.id, row.host_user_id, new Date().toISOString()
    );
    res.json({ isFollowing: true });
  }
});

router.post("/streams/:id/messages", requireAuth, (req, res) => {
  const body = String(req.body?.body || "").trim().slice(0, 600);
  if (!body) {
    res.status(400).json({ error: "Message cannot be empty" });
    return;
  }
  const db = getDb();
  const id = "sm_" + crypto.randomUUID().slice(0, 8);
  const now = new Date().toISOString();
  db.prepare("INSERT INTO stream_messages (id, stream_id, user_id, body, is_system, created_at) VALUES (?, ?, ?, ?, 0, ?)").run(
    id, req.params.id, req.user!.id, body, now
  );
  const message = {
    id,
    userId: req.user!.id,
    username: req.user!.username,
    displayName: req.user!.display_name,
    avatar: req.user!.avatar,
    body,
    isSystem: false,
    createdAt: now,
  };
  hub.broadcast(`stream:${req.params.id}`, { type: "chat:message", message });
  res.status(201).json({ message });
});

export default router;
