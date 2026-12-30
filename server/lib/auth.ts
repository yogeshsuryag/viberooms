import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { getDb, toPlain } from "../db/client.js";

export const SESSION_COOKIE = "viberooms_session";
const SESSION_DAYS = 14;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(":");
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function generateApiToken(): string {
  return "viberooms_tok_" + crypto.randomBytes(24).toString("hex");
}

export function createSession(userId: string): { id: string; expiresAt: string } {
  const db = getDb();
  const id = crypto.randomBytes(32).toString("hex");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * 86400_000).toISOString();
  db.prepare("INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)").run(
    id,
    userId,
    expiresAt,
    now.toISOString()
  );
  return { id, expiresAt };
}

export function deleteSession(sessionId: string): void {
  const db = getDb();
  db.prepare("DELETE FROM sessions WHERE id = ?").run(sessionId);
}

export interface AuthUser {
  id: string;
  username: string;
  email: string;
  password_hash: string;
  display_name: string;
  avatar: string;
  bio: string;
  joined_label: string;
  tag_label: string;
  theme: string;
  match_system: number;
  warm_glow: number;
  reduce_motion: number;
  join_cam_off: number;
  show_terminal_when_cam_off: number;
  notify_room_soon: number;
  notify_follow_live: number;
  show_setup_on_tile: number;
  leaderboard_opt_in: number;
  daily_goal_minutes: number;
  api_token: string;
  is_demo: number;
  created_at: string;
}

export function getUserBySessionId(sessionId: string | undefined): AuthUser | null {
  if (!sessionId) return null;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.* FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.id = ? AND s.expires_at > ?`
    )
    .get(sessionId, new Date().toISOString());
  return row ? toPlain<AuthUser>(row) : null;
}

export function getUserByApiToken(token: string | undefined): AuthUser | null {
  if (!token) return null;
  const db = getDb();
  const row = db.prepare("SELECT * FROM users WHERE api_token = ?").get(token);
  return row ? toPlain<AuthUser>(row) : null;
}

export function sanitizeUser(u: AuthUser, includePrivate = false) {
  const base = {
    id: u.id,
    username: u.username,
    displayName: u.display_name,
    avatar: u.avatar,
    bio: u.bio,
    joinedLabel: u.joined_label,
    tagLabel: u.tag_label,
    theme: u.theme,
    leaderboardOptIn: Boolean(u.leaderboard_opt_in),
    showSetupOnTile: Boolean(u.show_setup_on_tile),
  };
  if (!includePrivate) return base;
  return {
    ...base,
    email: u.email,
    matchSystem: Boolean(u.match_system),
    warmGlow: Boolean(u.warm_glow),
    reduceMotion: Boolean(u.reduce_motion),
    joinCamOff: Boolean(u.join_cam_off),
    showTerminalWhenCamOff: Boolean(u.show_terminal_when_cam_off),
    notifyRoomSoon: Boolean(u.notify_room_soon),
    notifyFollowLive: Boolean(u.notify_follow_live),
    dailyGoalMinutes: u.daily_goal_minutes,
    apiToken: u.api_token,
  };
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser | null;
      sessionId?: string;
    }
  }
}

export function attachAuth(req: Request, _res: Response, next: NextFunction): void {
  const sid = req.cookies?.[SESSION_COOKIE] as string | undefined;
  req.sessionId = sid;
  req.user = getUserBySessionId(sid);
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  next();
}

export function setSessionCookie(res: Response, sessionId: string): void {
  res.cookie(SESSION_COOKIE, sessionId, {
    httpOnly: true,
    sameSite: "lax",
    secure: false, // local HTTP support
    maxAge: SESSION_DAYS * 86400_000,
    path: "/",
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, { path: "/" });
}
