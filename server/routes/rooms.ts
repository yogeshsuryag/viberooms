import { Router } from "express";
import crypto from "node:crypto";
import { z } from "zod";
import { getDb, toPlain, toPlainList } from "../db/client.js";
import { requireAuth } from "../lib/auth.js";
import { getTileBadgeForRoom } from "../lib/visibility.js";
import { hub } from "../ws/hub.js";

const router = Router();

export interface RoomRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  mode_label: string;
  focus_minutes: number;
  break_minutes: number;
  is_one_on_one: number;
  max_participants: number;
  tags_json: string;
  scheduled_for: string | null;
  camera_optional: number;
  invite_code: string;
  created_by: string | null;
  timer_status: "running" | "paused";
  timer_phase: "focus" | "break";
  timer_round: number;
  timer_total_rounds: number;
  timer_remaining_sec: number;
  timer_updated_at: string;
}

export function computeTimer(room: RoomRow) {
  let rem = room.timer_remaining_sec;
  let phase = room.timer_phase;
  let round = room.timer_round;
  const focusSec = Math.max(60, room.focus_minutes * 60);
  const breakSec = Math.max(60, room.break_minutes * 60);
  if (room.timer_status === "running") {
    const elapsed = Math.max(0, Math.floor((Date.now() - new Date(room.timer_updated_at).getTime()) / 1000));
    rem -= elapsed;
    // Roll over into the next phase (focus -> break -> next focus round) instead of
    // looping inside the same phase.
    let guard = 0;
    while (rem <= 0 && guard++ < 10000) {
      if (phase === "focus") {
        phase = "break";
        rem += breakSec;
      } else {
        phase = "focus";
        round = round >= room.timer_total_rounds ? 1 : round + 1;
        rem += focusSec;
      }
    }
  }
  return {
    status: room.timer_status,
    phase,
    round,
    totalRounds: room.timer_total_rounds,
    remainingSec: rem,
    focusMinutes: room.focus_minutes,
    breakMinutes: room.break_minutes,
    updatedAt: room.timer_updated_at,
  };
}

router.get("/rooms", requireAuth, (req, res) => {
  const db = getDb();
  const category = (req.query.category as string | undefined) || "all";
  const q = ((req.query.q as string | undefined) || "").trim().toLowerCase();

  let rooms = toPlainList<RoomRow>(db.prepare("SELECT * FROM rooms ORDER BY created_at ASC").all());
  if (category && category !== "all") {
    rooms = rooms.filter((r) => {
      if (category === "one_on_one") return Boolean(r.is_one_on_one);
      return r.category === category;
    });
  }
  if (q) {
    rooms = rooms.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        r.tags_json.toLowerCase().includes(q)
    );
  }

  const reminders = new Set(
    (
      db
        .prepare("SELECT target_id FROM room_reminders WHERE user_id = ? AND target_type = 'room'")
        .all(req.user!.id) as { target_id: string }[]
    ).map((r) => r.target_id)
  );

  const enriched = rooms.map((r) => {
    const demoRows = db
      .prepare(
        `SELECT rp.is_terminal, rp.terminal_html, u.avatar, u.display_name
         FROM room_demo_participants rp
         JOIN users u ON u.id = rp.user_id
         WHERE rp.room_id = ?
         ORDER BY rp.sort_order ASC`
      )
      .all(r.id) as { user_id: string; is_terminal: number; terminal_html: string; avatar: string; display_name: string }[];
    // Count the same people the room page shows: demo participants + live peers who are
    // not already demo participants + the viewer (who always appears as a tile once inside).
    const demoIds = new Set(demoRows.map((p) => p.user_id));
    const liveIds = new Set(hub.getChannelPeers(`room:${r.slug}`).map((p) => p.userId));
    const viewerId = req.user!.id;
    let focusingCount = demoRows.filter((p) => p.user_id !== viewerId).length;
    for (const uid of liveIds) if (uid !== viewerId && !demoIds.has(uid)) focusingCount++;
    if (!r.scheduled_for || demoIds.has(viewerId) || liveIds.has(viewerId)) focusingCount++;
    return {
      id: r.id,
      slug: r.slug,
      name: r.name,
      description: r.description,
      category: r.category,
      modeLabel: r.mode_label,
      focusMinutes: r.focus_minutes,
      breakMinutes: r.break_minutes,
      isOneOnOne: Boolean(r.is_one_on_one),
      maxParticipants: r.max_participants,
      tags: JSON.parse(r.tags_json || "[]") as string[],
      scheduledFor: r.scheduled_for,
      cameraOptional: Boolean(r.camera_optional),
      inviteCode: r.invite_code,
      focusingCount,
      reminded: reminders.has(r.id),
      previews: demoRows.slice(0, 6).map((p) => ({
        avatar: p.avatar,
        displayName: p.display_name,
        isTerminal: Boolean(p.is_terminal),
        terminalHtml: p.terminal_html,
      })),
    };
  });

  const totalFocusing = enriched.reduce((sum, r) => sum + (r.scheduledFor ? 0 : r.focusingCount), 0);
  res.json({ rooms: enriched, totalFocusing, openCount: enriched.length });
});

const createRoomSchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(200).optional().default(""),
  category: z.enum(["quiet", "pomodoro", "build_in_public", "late_night", "one_on_one"]).default("pomodoro"),
  focusMinutes: z.number().int().min(5).max(120).default(25),
  breakMinutes: z.number().int().min(1).max(30).default(5),
  isOneOnOne: z.boolean().optional().default(false),
  tags: z.array(z.string().trim().max(24)).max(5).optional().default([]),
  cameraOptional: z.boolean().optional().default(false),
});

router.post("/rooms", requireAuth, (req, res) => {
  const parsed = createRoomSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid room details" });
    return;
  }
  const d = parsed.data;
  const db = getDb();
  const baseSlug = d.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32) || "room";
  const slug = `${baseSlug}-${crypto.randomBytes(2).toString("hex")}`;
  const id = "r_" + crypto.randomUUID().slice(0, 8);
  const inviteCode = crypto.randomBytes(4).toString("hex");
  const isOneOnOne = d.isOneOnOne || d.category === "one_on_one";
  const modeLabel = isOneOnOne ? `1:1 · ${d.focusMinutes}/${d.breakMinutes}` : `${d.focusMinutes}/${d.breakMinutes}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO rooms (
      id, slug, name, description, category, mode_label, focus_minutes, break_minutes,
      is_one_on_one, max_participants, tags_json, scheduled_for, camera_optional, invite_code,
      created_by, timer_status, timer_phase, timer_round, timer_total_rounds, timer_remaining_sec,
      timer_updated_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, 'running', 'focus', 1, 4, ?, ?, ?)`
  ).run(
    id, slug, d.name, d.description, isOneOnOne ? "one_on_one" : d.category, modeLabel,
    d.focusMinutes, d.breakMinutes, isOneOnOne ? 1 : 0, isOneOnOne ? 2 : 64,
    JSON.stringify(d.tags.length ? d.tags : [d.category.replace(/_/g, " ")]),
    d.cameraOptional ? 1 : 0, inviteCode, req.user!.id, d.focusMinutes * 60, now, now
  );

  res.status(201).json({ id, slug, inviteCode });
});

router.get("/rooms/:slug", requireAuth, (req, res) => {
  const db = getDb();
  const row = db.prepare("SELECT * FROM rooms WHERE slug = ?").get(req.params.slug);
  if (!row) {
    res.status(404).json({ error: "Room not found" });
    return;
  }
  const room = toPlain<RoomRow>(row);
  const viewerId = req.user!.id;

  const demoRows = db
    .prepare(
      `SELECT rp.*, u.username, u.display_name, u.avatar, u.show_setup_on_tile
       FROM room_demo_participants rp
       JOIN users u ON u.id = rp.user_id
       WHERE rp.room_id = ?
       ORDER BY rp.sort_order ASC`
    )
    .all(room.id) as Array<{
    id: string;
    user_id: string;
    username: string;
    display_name: string;
    avatar: string;
    show_setup_on_tile: number;
    is_terminal: number;
    terminal_file: string;
    terminal_html: string;
    is_muted: number;
    is_talking: number;
  }>;

  const demoParticipants = demoRows.map((p) => {
    const badge = getTileBadgeForRoom(p.user_id, viewerId, Boolean(p.show_setup_on_tile));
    return {
      tileId: p.id,
      userId: p.user_id,
      username: p.username,
      displayName: p.display_name,
      avatar: p.avatar,
      isTerminal: Boolean(p.is_terminal),
      terminalFile: p.terminal_file,
      terminalHtml: p.terminal_html,
      muted: Boolean(p.is_muted),
      talking: Boolean(p.is_talking),
      agentIcon: badge.agentIcon,
      projectLabel: badge.projectLabel,
      isDemo: true,
    };
  });

  const livePeers = hub.getChannelPeers(`room:${room.slug}`);

  const messages = db
    .prepare(
      `SELECT m.id, m.body, m.created_at, u.id as user_id, u.username, u.display_name, u.avatar
       FROM room_messages m
       JOIN users u ON u.id = m.user_id
       WHERE m.room_id = ?
       ORDER BY m.created_at ASC LIMIT 80`
    )
    .all(room.id)
    .map((m: any) => ({
      id: m.id,
      userId: m.user_id,
      username: m.username,
      displayName: m.display_name,
      avatar: m.avatar,
      body: m.body,
      createdAt: m.created_at,
    }));

  res.json({
    room: {
      id: room.id,
      slug: room.slug,
      name: room.name,
      description: room.description,
      category: room.category,
      modeLabel: room.mode_label,
      isOneOnOne: Boolean(room.is_one_on_one),
      maxParticipants: room.max_participants,
      tags: JSON.parse(room.tags_json || "[]") as string[],
      inviteCode: room.invite_code,
      timer: computeTimer(room),
    },
    demoParticipants,
    livePeers,
    messages,
  });
});

const timerActionSchema = z.object({
  action: z.enum(["start", "pause", "skip", "reset"]),
});

router.post("/rooms/:slug/timer", requireAuth, (req, res) => {
  const parsed = timerActionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid timer action" });
    return;
  }
  const db = getDb();
  const row = db.prepare("SELECT * FROM rooms WHERE slug = ?").get(req.params.slug);
  if (!row) {
    res.status(404).json({ error: "Room not found" });
    return;
  }
  const room = toPlain<RoomRow>(row);
  const current = computeTimer(room);
  const now = new Date().toISOString();

  let status = current.status;
  let phase = current.phase;
  let round = current.round;
  let remainingSec = current.remainingSec;

  if (parsed.data.action === "pause") {
    status = "paused";
  } else if (parsed.data.action === "start") {
    status = "running";
    if (remainingSec <= 0) {
      remainingSec = (phase === "focus" ? room.focus_minutes : room.break_minutes) * 60;
    }
  } else if (parsed.data.action === "skip") {
    if (phase === "focus") {
      phase = "break";
      remainingSec = room.break_minutes * 60;
    } else {
      phase = "focus";
      round = round >= room.timer_total_rounds ? 1 : round + 1;
      remainingSec = room.focus_minutes * 60;
    }
    status = "running";
  } else if (parsed.data.action === "reset") {
    remainingSec = (phase === "focus" ? room.focus_minutes : room.break_minutes) * 60;
    status = "paused";
  }

  db.prepare(
    `UPDATE rooms
     SET timer_status = ?, timer_phase = ?, timer_round = ?, timer_remaining_sec = ?, timer_updated_at = ?
     WHERE id = ?`
  ).run(status, phase, round, remainingSec, now, room.id);

  const timer = {
    status,
    phase,
    round,
    totalRounds: room.timer_total_rounds,
    remainingSec,
    focusMinutes: room.focus_minutes,
    breakMinutes: room.break_minutes,
    updatedAt: now,
  };

  hub.broadcast(`room:${room.slug}`, { type: "timer:sync", timer });
  res.json({ timer });
});

router.post("/rooms/:slug/messages", requireAuth, (req, res) => {
  const body = String(req.body?.body || "").trim().slice(0, 600);
  if (!body) {
    res.status(400).json({ error: "Message cannot be empty" });
    return;
  }
  const db = getDb();
  const room = db.prepare("SELECT id, slug FROM rooms WHERE slug = ?").get(req.params.slug) as { id: string; slug: string } | undefined;
  if (!room) {
    res.status(404).json({ error: "Room not found" });
    return;
  }
  const id = "m_" + crypto.randomUUID().slice(0, 8);
  const now = new Date().toISOString();
  db.prepare("INSERT INTO room_messages (id, room_id, user_id, body, created_at) VALUES (?, ?, ?, ?, ?)").run(
    id, room.id, req.user!.id, body, now
  );
  const message = {
    id,
    userId: req.user!.id,
    username: req.user!.username,
    displayName: req.user!.display_name,
    avatar: req.user!.avatar,
    body,
    createdAt: now,
  };
  hub.broadcast(`room:${room.slug}`, { type: "chat:message", message });
  res.status(201).json({ message });
});

router.post("/reminders/toggle", requireAuth, (req, res) => {
  const schema = z.object({
    targetType: z.enum(["room", "stream"]),
    targetId: z.string().min(1).max(64),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid reminder" });
    return;
  }
  const db = getDb();
  const exists = db
    .prepare("SELECT 1 FROM room_reminders WHERE user_id = ? AND target_type = ? AND target_id = ?")
    .get(req.user!.id, parsed.data.targetType, parsed.data.targetId);
  if (exists) {
    db.prepare("DELETE FROM room_reminders WHERE user_id = ? AND target_type = ? AND target_id = ?").run(
      req.user!.id, parsed.data.targetType, parsed.data.targetId
    );
    res.json({ reminded: false });
  } else {
    db.prepare("INSERT INTO room_reminders (user_id, target_type, target_id, created_at) VALUES (?, ?, ?, ?)").run(
      req.user!.id, parsed.data.targetType, parsed.data.targetId, new Date().toISOString()
    );
    res.json({ reminded: true });
  }
});

router.get("/search", requireAuth, (req, res) => {
  const q = String(req.query.q || "").trim().toLowerCase();
  const db = getDb();
  const like = `%${q}%`;
  const rooms = db
    .prepare("SELECT slug, name, mode_label FROM rooms WHERE LOWER(name) LIKE ? OR LOWER(tags_json) LIKE ? LIMIT 6")
    .all(like, like);
  const streams = db
    .prepare(
      `SELECT l.id, l.title, l.status, u.display_name
       FROM livestreams l JOIN users u ON u.id = l.host_user_id
       WHERE LOWER(l.title) LIKE ? OR LOWER(u.display_name) LIKE ? LIMIT 5`
    )
    .all(like, like);
  const parties = db
    .prepare("SELECT slug, title, subtitle FROM watch_parties WHERE LOWER(title) LIKE ? OR LOWER(subtitle) LIKE ? LIMIT 4")
    .all(like, like);
  const users = db
    .prepare("SELECT username, display_name, avatar FROM users WHERE LOWER(display_name) LIKE ? OR LOWER(username) LIKE ? LIMIT 5")
    .all(like, like);
  res.json({
    rooms: toPlainList(rooms),
    streams: toPlainList(streams),
    parties: toPlainList(parties),
    users: toPlainList(users),
  });
});

export default router;
