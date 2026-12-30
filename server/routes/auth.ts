import { Router } from "express";
import crypto from "node:crypto";
import { z } from "zod";
import { getDb, toPlain } from "../db/client.js";
import {
  AuthUser,
  clearSessionCookie,
  createSession,
  deleteSession,
  generateApiToken,
  hashPassword,
  sanitizeUser,
  setSessionCookie,
  verifyPassword,
} from "../lib/auth.js";

const router = Router();

const signupSchema = z.object({
  username: z.string().trim().min(2).max(24).regex(/^[a-zA-Z0-9_-]+$/, "Letters, numbers, _ and - only"),
  email: z.string().trim().email().max(120),
  password: z.string().min(6).max(100),
  displayName: z.string().trim().min(1).max(40),
});

const loginSchema = z.object({
  identifier: z.string().trim().min(1).max(120),
  password: z.string().min(1).max(100),
});

router.post("/signup", (req, res) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid input" });
    return;
  }
  const { username, email, password, displayName } = parsed.data;
  const db = getDb();
  const lowerUser = username.toLowerCase();
  const lowerEmail = email.toLowerCase();

  const exists = db
    .prepare("SELECT id FROM users WHERE LOWER(username) = ? OR LOWER(email) = ?")
    .get(lowerUser, lowerEmail);
  if (exists) {
    res.status(409).json({ error: "Username or email is already taken" });
    return;
  }

  const userId = "u_" + crypto.randomUUID().slice(0, 8);
  const avatarNum = String((crypto.randomInt(1, 17))).padStart(2, "0");
  const now = new Date();
  const joinedLabel = now.toLocaleDateString("en-US", { month: "short", year: "numeric" }).toLowerCase();
  const apiToken = generateApiToken();

  db.prepare(
    `INSERT INTO users (
      id, username, email, password_hash, display_name, avatar, bio, joined_label, tag_label,
      theme, api_token, is_demo, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, '', ?, 'builder', 'dark', ?, 0, ?)`
  ).run(userId, lowerUser, lowerEmail, hashPassword(password), displayName, `p${avatarNum}`, joinedLabel, apiToken, now.toISOString());

  const user = toPlain<AuthUser>(db.prepare("SELECT * FROM users WHERE id = ?").get(userId));
  const session = createSession(user.id);
  setSessionCookie(res, session.id);

  res.status(201).json({ user: sanitizeUser(user, true) });
});

router.post("/login", (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Email/username and password are required" });
    return;
  }
  const { identifier, password } = parsed.data;
  const db = getDb();
  const lower = identifier.toLowerCase();
  const row = db
    .prepare("SELECT * FROM users WHERE LOWER(email) = ? OR LOWER(username) = ?")
    .get(lower, lower);
  if (!row) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }
  const user = toPlain<AuthUser>(row);
  if (!verifyPassword(password, user.password_hash)) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }

  const session = createSession(user.id);
  setSessionCookie(res, session.id);
  res.json({ user: sanitizeUser(user, true) });
});

router.post("/logout", (req, res) => {
  if (req.sessionId) {
    deleteSession(req.sessionId);
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

router.get("/me", (req, res) => {
  if (!req.user) {
    res.json({ user: null });
    return;
  }
  const db = getDb();
  const rows = db
    .prepare("SELECT DISTINCT substr(ended_at, 1, 10) as day FROM focus_sessions WHERE user_id = ? ORDER BY day DESC")
    .all(req.user.id) as { day: string }[];
  let streak = 0;
  const today = new Date();
  for (let i = 0; i < 365; i++) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    if (rows.some((r) => r.day === key)) {
      streak++;
    } else if (i > 0) {
      break;
    }
  }
  res.json({
    user: {
      ...sanitizeUser(req.user, true),
      streakDays: streak,
    },
  });
});

export default router;
