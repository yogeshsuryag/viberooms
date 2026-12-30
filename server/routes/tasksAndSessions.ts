import { Router } from "express";
import crypto from "node:crypto";
import { z } from "zod";
import { getDb, toPlainList } from "../db/client.js";
import { requireAuth } from "../lib/auth.js";

const router = Router();

// --- Tasks ---
router.get("/tasks", requireAuth, (req, res) => {
  const db = getDb();
  const rows = toPlainList(
    db.prepare("SELECT * FROM tasks WHERE user_id = ? ORDER BY created_at ASC").all(req.user!.id)
  );
  res.json({
    tasks: rows.map((r: any) => ({
      id: r.id,
      title: r.title,
      done: Boolean(r.done),
      minutesSpent: r.minutes_spent,
      isActive: Boolean(r.is_active),
    })),
  });
});

router.post("/tasks", requireAuth, (req, res) => {
  const title = String(req.body?.title || "").trim().slice(0, 120);
  if (!title) {
    res.status(400).json({ error: "Task title is required" });
    return;
  }
  const db = getDb();
  const id = "t_" + crypto.randomUUID().slice(0, 8);
  db.prepare("INSERT INTO tasks (id, user_id, title, done, minutes_spent, is_active, created_at) VALUES (?, ?, ?, 0, 0, 0, ?)").run(
    id, req.user!.id, title, new Date().toISOString()
  );
  res.status(201).json({ id, title, done: false, minutesSpent: 0, isActive: false });
});

router.patch("/tasks/:id", requireAuth, (req, res) => {
  const db = getDb();
  const row = db.prepare("SELECT * FROM tasks WHERE id = ?").get(req.params.id) as any;
  if (!row) {
    res.status(404).json({ error: "Task not found" });
    return;
  }
  if (row.user_id !== req.user!.id) {
    res.status(403).json({ error: "Not authorized" });
    return;
  }
  const done = typeof req.body?.done === "boolean" ? (req.body.done ? 1 : 0) : row.done;
  const title = typeof req.body?.title === "string" ? req.body.title.trim().slice(0, 120) : row.title;
  const minutesSpent = typeof req.body?.minutesSpent === "number" ? Math.max(0, Math.round(req.body.minutesSpent)) : row.minutes_spent;
  const isActive = typeof req.body?.isActive === "boolean" ? (req.body.isActive ? 1 : 0) : row.is_active;

  if (isActive === 1) {
    db.prepare("UPDATE tasks SET is_active = 0 WHERE user_id = ?").run(req.user!.id);
  }
  db.prepare("UPDATE tasks SET title = ?, done = ?, minutes_spent = ?, is_active = ? WHERE id = ?").run(
    title, done, minutesSpent, isActive, req.params.id
  );
  res.json({ ok: true });
});

router.delete("/tasks/:id", requireAuth, (req, res) => {
  const db = getDb();
  const row = db.prepare("SELECT user_id FROM tasks WHERE id = ?").get(req.params.id) as { user_id: string } | undefined;
  if (!row) {
    res.status(404).json({ error: "Task not found" });
    return;
  }
  if (row.user_id !== req.user!.id) {
    res.status(403).json({ error: "Not authorized" });
    return;
  }
  db.prepare("DELETE FROM tasks WHERE id = ?").run(req.params.id);
  res.json({ ok: true });
});

// --- Focus Sessions & Stats ---
router.get("/sessions", requireAuth, (req, res) => {
  const db = getDb();
  const userId = req.user!.id;
  const allSessions = toPlainList<any>(
    db.prepare("SELECT * FROM focus_sessions WHERE user_id = ? ORDER BY ended_at DESC").all(userId)
  );

  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const startOfWeek = new Date(now);
  startOfWeek.setDate(now.getDate() - 6);
  startOfWeek.setHours(0, 0, 0, 0);
  const startOfPrevWeek = new Date(startOfWeek);
  startOfPrevWeek.setDate(startOfWeek.getDate() - 7);

  let todayMinutes = 0;
  let thisWeekMinutes = 0;
  let prevWeekMinutes = 0;
  const byDay = new Map<string, number>();
  const byRoom = new Map<string, number>();

  for (const s of allSessions) {
    const dayKey = String(s.ended_at).slice(0, 10);
    byDay.set(dayKey, (byDay.get(dayKey) || 0) + s.duration_minutes);
    byRoom.set(s.room_name, (byRoom.get(s.room_name) || 0) + 1);
    if (dayKey === todayStr) todayMinutes += s.duration_minutes;
    const d = new Date(s.ended_at);
    if (d >= startOfWeek) thisWeekMinutes += s.duration_minutes;
    else if (d >= startOfPrevWeek) prevWeekMinutes += s.duration_minutes;
  }

  // Current streak & best streak
  const sortedDays = Array.from(byDay.keys()).sort();
  let currentStreak = 0;
  for (let i = 0; i < 365; i++) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    if (byDay.has(key)) currentStreak++;
    else if (i > 0) break;
  }
  let bestStreak = currentStreak;
  let run = 0;
  let prevDate: Date | null = null;
  for (const dayStr of sortedDays) {
    const dt = new Date(dayStr + "T00:00:00Z");
    if (prevDate && Math.round((dt.getTime() - prevDate.getTime()) / 86400_000) === 1) {
      run++;
    } else {
      run = 1;
    }
    if (run > bestStreak) bestStreak = run;
    prevDate = dt;
  }

  // Favourite room
  let favouriteRoom = { name: "Slow evenings", count: 0 };
  for (const [name, count] of byRoom.entries()) {
    if (count > favouriteRoom.count) favouriteRoom = { name, count };
  }

  // 7-day bars (oldest to today)
  const weekBars = [];
  const dayNames = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    weekBars.push({
      date: key,
      label: dayNames[d.getDay()],
      short: dayNames[d.getDay()][0].toUpperCase(),
      minutes: byDay.get(key) || 0,
    });
  }

  // 18-week heatmap (18 * 7 = 126 cells, column-major weeks)
  const heatmap: Array<{ date: string; minutes: number; level: number }> = [];
  for (let i = 125; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const mins = byDay.get(key) || 0;
    const level = mins === 0 ? 0 : mins < 45 ? 1 : mins < 90 ? 2 : mins < 130 ? 3 : 4;
    heatmap.push({ date: key, minutes: mins, level });
  }

  const upcoming = toPlainList(
    db.prepare("SELECT * FROM scheduled_sessions WHERE user_id = ? ORDER BY created_at ASC").all(userId)
  ).map((u: any) => ({
    id: u.id,
    title: u.title,
    roomSlug: u.room_slug,
    subtitle: u.subtitle,
    scheduledTime: u.scheduled_time,
  }));

  const avgMinutes = allSessions.length
    ? Math.round(allSessions.reduce((s, r) => s + r.duration_minutes, 0) / allSessions.length)
    : 0;

  res.json({
    todayMinutes,
    dailyGoalMinutes: req.user!.daily_goal_minutes,
    thisWeekMinutes,
    weekDeltaMinutes: thisWeekMinutes - prevWeekMinutes,
    currentStreak,
    bestStreak,
    totalSessions: allSessions.length,
    avgMinutes,
    favouriteRoom,
    weekBars,
    heatmap,
    recentSessions: allSessions.slice(0, 15).map((s) => ({
      id: s.id,
      roomName: s.room_name,
      taskTitle: s.task_title,
      durationMinutes: s.duration_minutes,
      rounds: s.rounds,
      endedAt: s.ended_at,
    })),
    upcoming,
  });
});

const logSessionSchema = z.object({
  roomId: z.string().optional(),
  roomName: z.string().trim().min(1).max(80).default("Solo focus"),
  taskTitle: z.string().trim().min(1).max(120).default("Focus block"),
  durationMinutes: z.number().int().min(1).max(480),
  rounds: z.number().int().min(1).max(20).default(1),
});

router.post("/sessions", requireAuth, (req, res) => {
  const parsed = logSessionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid session" });
    return;
  }
  const d = parsed.data;
  const db = getDb();
  const id = "fs_" + crypto.randomUUID().slice(0, 8);
  const endedAt = new Date();
  const startedAt = new Date(endedAt.getTime() - d.durationMinutes * 60_000);
  db.prepare(
    `INSERT INTO focus_sessions (id, user_id, room_id, room_name, task_title, duration_minutes, rounds, started_at, ended_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, req.user!.id, d.roomId || null, d.roomName, d.taskTitle, d.durationMinutes, d.rounds, startedAt.toISOString(), endedAt.toISOString());
  res.status(201).json({ id, ...d, endedAt: endedAt.toISOString() });
});

const scheduleSchema = z.object({
  title: z.string().trim().min(1).max(80),
  roomSlug: z.string().trim().max(64).optional().default(""),
  subtitle: z.string().trim().max(120).optional().default("scheduled block"),
  scheduledTime: z.string().trim().min(1).max(20),
});

router.post("/sessions/schedule", requireAuth, (req, res) => {
  const parsed = scheduleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid schedule input" });
    return;
  }
  const d = parsed.data;
  const db = getDb();
  const id = "ss_" + crypto.randomUUID().slice(0, 8);
  db.prepare(
    "INSERT INTO scheduled_sessions (id, user_id, title, room_slug, subtitle, scheduled_time, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).run(id, req.user!.id, d.title, d.roomSlug, d.subtitle, d.scheduledTime, new Date().toISOString());
  res.status(201).json({ id, ...d });
});

router.get("/sessions/export", requireAuth, (req, res) => {
  const db = getDb();
  const rows = toPlainList<any>(
    db.prepare("SELECT ended_at, task_title, room_name, duration_minutes, rounds FROM focus_sessions WHERE user_id = ? ORDER BY ended_at DESC").all(req.user!.id)
  );
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = [
    "ended_at,task_title,room_name,duration_minutes,rounds",
    ...rows.map((r) => [r.ended_at, r.task_title, r.room_name, r.duration_minutes, r.rounds].map(esc).join(",")),
  ].join("\n");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="viberooms-sessions.csv"');
  res.send(csv);
});

export default router;
