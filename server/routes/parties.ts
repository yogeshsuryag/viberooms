import { Router } from "express";
import crypto from "node:crypto";
import { z } from "zod";
import { getDb, toPlain, toPlainList } from "../db/client.js";
import { requireAuth } from "../lib/auth.js";
import { hub } from "../ws/hub.js";

const router = Router();

function detectVideoSource(url: string): "youtube" | "video" | "demo" {
  if (!url.trim()) return "demo";
  if (/youtube\.com|youtu\.be/i.test(url)) return "youtube";
  return "video";
}

function computePosition(p: any): number {
  let pos = Number(p.position_sec || 0);
  if (p.playback_state === "playing") {
    const elapsed = (Date.now() - new Date(p.position_updated_at).getTime()) / 1000;
    pos = Math.min(Number(p.duration_sec || 2890), pos + Math.max(0, elapsed));
  }
  return Math.round(pos * 10) / 10;
}

router.get("/parties", requireAuth, (_req, res) => {
  const db = getDb();
  const rows = toPlainList<any>(
    db
      .prepare(
        `SELECT wp.*, u.display_name as host_name, u.avatar as host_avatar
         FROM watch_parties wp JOIN users u ON u.id = wp.host_user_id
         ORDER BY wp.created_at DESC`
      )
      .all()
  );
  res.json({
    parties: rows.map((p) => ({
      id: p.id,
      slug: p.slug,
      title: p.title,
      subtitle: p.subtitle,
      videoTitle: p.video_title,
      videoSource: p.video_source,
      hostName: p.host_name,
      hostAvatar: p.host_avatar,
      watchingCount: 6 + hub.getChannelPeers(`party:${p.slug}`).length,
    })),
  });
});

const createPartySchema = z.object({
  title: z.string().trim().min(2).max(100),
  videoUrl: z.string().trim().max(500).optional().default(""),
  videoTitle: z.string().trim().max(120).optional().default("Watch party stream"),
});

router.post("/parties", requireAuth, (req, res) => {
  const parsed = createPartySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid watch party" });
    return;
  }
  const d = parsed.data;
  const db = getDb();
  const id = "wp_" + crypto.randomUUID().slice(0, 8);
  const slug =
    (d.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 28) || "party") +
    "-" +
    crypto.randomBytes(2).toString("hex");
  const now = new Date().toISOString();
  const source = detectVideoSource(d.videoUrl);

  db.prepare(
    `INSERT INTO watch_parties (
      id, slug, title, subtitle, host_user_id, video_url, video_title, video_source,
      duration_sec, playback_state, position_sec, position_updated_at, autoplay_next, chapters_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1800, 'paused', 0, ?, 1, '[]', ?)`
  ).run(id, slug, d.title, `hosted by ${req.user!.display_name}`, req.user!.id, d.videoUrl, d.videoTitle, source, now, now);

  res.status(201).json({ id, slug });
});

router.get("/parties/:slug", requireAuth, (req, res) => {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT wp.*, u.username as host_username, u.display_name as host_name, u.avatar as host_avatar
       FROM watch_parties wp JOIN users u ON u.id = wp.host_user_id
       WHERE wp.slug = ?`
    )
    .get(req.params.slug);
  if (!row) {
    res.status(404).json({ error: "Watch party not found" });
    return;
  }
  const p = toPlain<any>(row);

  const queueRows = toPlainList<any>(
    db
      .prepare(
        `SELECT q.*, COUNT(v.user_id) as votes,
                MAX(CASE WHEN v.user_id = ? THEN 1 ELSE 0 END) as user_voted
         FROM party_queue q
         LEFT JOIN party_queue_votes v ON v.queue_item_id = q.id
         WHERE q.party_id = ? AND q.played = 0
         GROUP BY q.id
         ORDER BY votes DESC, q.created_at ASC`
      )
      .all(req.user!.id, p.id)
  );

  const messages = toPlainList<any>(
    db
      .prepare(
        `SELECT m.id, m.body, m.is_system, m.created_at, u.id as user_id, u.username, u.display_name, u.avatar
         FROM party_messages m JOIN users u ON u.id = m.user_id
         WHERE m.party_id = ? ORDER BY m.created_at ASC LIMIT 100`
      )
      .all(p.id)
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

  res.json({
    party: {
      id: p.id,
      slug: p.slug,
      title: p.title,
      subtitle: p.subtitle,
      hostUserId: p.host_user_id,
      hostName: p.host_name,
      hostAvatar: p.host_avatar,
      isHost: p.host_user_id === req.user!.id,
      videoUrl: p.video_url,
      videoTitle: p.video_title,
      videoSource: p.video_source,
      durationSec: p.duration_sec,
      playbackState: p.playback_state,
      positionSec: computePosition(p),
      positionUpdatedAt: p.position_updated_at,
      autoplayNext: Boolean(p.autoplay_next),
      chapters: JSON.parse(p.chapters_json || "[]"),
    },
    queue: queueRows.map((q) => ({
      id: q.id,
      title: q.title,
      authorLabel: q.author_label,
      durationLabel: q.duration_label,
      videoUrl: q.video_url,
      videoSource: q.video_source,
      thumbAvatar: q.thumb_avatar,
      thumbTerm: q.thumb_term,
      votes: Number(q.votes),
      userVoted: Boolean(q.user_voted),
    })),
    messages,
    livePeers: hub.getChannelPeers(`party:${p.slug}`),
  });
});

const playbackSchema = z.object({
  playbackState: z.enum(["playing", "paused"]).optional(),
  positionSec: z.number().min(0).max(86400).optional(),
  videoUrl: z.string().max(500).optional(),
  videoTitle: z.string().max(120).optional(),
  autoplayNext: z.boolean().optional(),
});

router.post("/parties/:slug/playback", requireAuth, (req, res) => {
  const parsed = playbackSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid playback command" });
    return;
  }
  const db = getDb();
  const row = db.prepare("SELECT * FROM watch_parties WHERE slug = ?").get(req.params.slug);
  if (!row) {
    res.status(404).json({ error: "Watch party not found" });
    return;
  }
  const p = toPlain<any>(row);
  if (p.host_user_id !== req.user!.id) {
    res.status(403).json({ error: "Only the host controls playback" });
    return;
  }
  const d = parsed.data;
  const now = new Date().toISOString();
  const nextState = d.playbackState ?? p.playback_state;
  const nextPos = d.positionSec ?? computePosition(p);
  const nextUrl = d.videoUrl !== undefined ? d.videoUrl : p.video_url;
  const nextTitle = d.videoTitle !== undefined ? d.videoTitle : p.video_title;
  const nextSource = d.videoUrl !== undefined ? detectVideoSource(d.videoUrl) : p.video_source;
  const nextAutoplay = d.autoplayNext !== undefined ? (d.autoplayNext ? 1 : 0) : p.autoplay_next;

  db.prepare(
    `UPDATE watch_parties
     SET playback_state = ?, position_sec = ?, position_updated_at = ?, video_url = ?, video_title = ?, video_source = ?, autoplay_next = ?
     WHERE id = ?`
  ).run(nextState, nextPos, now, nextUrl, nextTitle, nextSource, nextAutoplay, p.id);

  const playback = {
    playbackState: nextState,
    positionSec: nextPos,
    positionUpdatedAt: now,
    videoUrl: nextUrl,
    videoTitle: nextTitle,
    videoSource: nextSource,
    autoplayNext: Boolean(nextAutoplay),
  };

  hub.broadcast(`party:${p.slug}`, { type: "party:playback", playback });
  res.json({ playback });
});

const suggestSchema = z.object({
  title: z.string().trim().min(1).max(100),
  videoUrl: z.string().trim().min(1).max(500),
  durationLabel: z.string().trim().max(24).optional().default("15 min"),
});

router.post("/parties/:slug/queue", requireAuth, (req, res) => {
  const parsed = suggestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Title and video URL are required" });
    return;
  }
  const db = getDb();
  const party = db.prepare("SELECT id, slug FROM watch_parties WHERE slug = ?").get(req.params.slug) as { id: string; slug: string } | undefined;
  if (!party) {
    res.status(404).json({ error: "Watch party not found" });
    return;
  }
  const d = parsed.data;
  const id = "pq_" + crypto.randomUUID().slice(0, 8);
  const now = new Date().toISOString();
  const source = detectVideoSource(d.videoUrl);
  db.prepare(
    `INSERT INTO party_queue (id, party_id, title, author_label, duration_label, video_url, video_source, thumb_avatar, thumb_term, suggested_by, played, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', ?, 0, ?)`
  ).run(id, party.id, d.title, `${req.user!.display_name} · ${d.durationLabel}`, d.durationLabel, d.videoUrl, source, req.user!.avatar, req.user!.id, now);

  // Auto-vote by suggester
  db.prepare("INSERT OR IGNORE INTO party_queue_votes (queue_item_id, user_id, created_at) VALUES (?, ?, ?)").run(id, req.user!.id, now);
  hub.broadcast(`party:${party.slug}`, { type: "party:queue_changed" });
  res.status(201).json({ id });
});

router.post("/parties/:slug/queue/:itemId/vote", requireAuth, (req, res) => {
  const db = getDb();
  const party = db.prepare("SELECT id, slug FROM watch_parties WHERE slug = ?").get(req.params.slug) as { id: string; slug: string } | undefined;
  if (!party) {
    res.status(404).json({ error: "Watch party not found" });
    return;
  }
  const item = db.prepare("SELECT id FROM party_queue WHERE id = ? AND party_id = ?").get(req.params.itemId, party.id);
  if (!item) {
    res.status(404).json({ error: "Queue item not found" });
    return;
  }
  const exists = db
    .prepare("SELECT 1 FROM party_queue_votes WHERE queue_item_id = ? AND user_id = ?")
    .get(req.params.itemId, req.user!.id);
  if (exists) {
    db.prepare("DELETE FROM party_queue_votes WHERE queue_item_id = ? AND user_id = ?").run(req.params.itemId, req.user!.id);
  } else {
    db.prepare("INSERT INTO party_queue_votes (queue_item_id, user_id, created_at) VALUES (?, ?, ?)").run(
      req.params.itemId, req.user!.id, new Date().toISOString()
    );
  }
  const count = (db.prepare("SELECT COUNT(*) as c FROM party_queue_votes WHERE queue_item_id = ?").get(req.params.itemId) as { c: number }).c;
  hub.broadcast(`party:${party.slug}`, { type: "party:queue_changed" });
  res.json({ voted: !exists, votes: count });
});

router.post("/parties/:slug/messages", requireAuth, (req, res) => {
  const body = String(req.body?.body || "").trim().slice(0, 600);
  if (!body) {
    res.status(400).json({ error: "Message cannot be empty" });
    return;
  }
  const db = getDb();
  const party = db.prepare("SELECT id, slug FROM watch_parties WHERE slug = ?").get(req.params.slug) as { id: string; slug: string } | undefined;
  if (!party) {
    res.status(404).json({ error: "Watch party not found" });
    return;
  }
  const id = "pm_" + crypto.randomUUID().slice(0, 8);
  const now = new Date().toISOString();
  db.prepare("INSERT INTO party_messages (id, party_id, user_id, body, is_system, created_at) VALUES (?, ?, ?, ?, 0, ?)").run(
    id, party.id, req.user!.id, body, now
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
  hub.broadcast(`party:${party.slug}`, { type: "chat:message", message });
  res.status(201).json({ message });
});

export default router;
