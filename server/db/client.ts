import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

let _db: DatabaseSync | null = null;
let _dbPath: string | null = null;

export function getDbPath(): string {
  return process.env.VIBEROOMS_DB_PATH || path.resolve(process.cwd(), "data", "viberooms.db");
}

export function getDb(): DatabaseSync {
  const target = getDbPath();
  if (_db && _dbPath === target) return _db;
  if (_db) {
    try { _db.close(); } catch {}
  }
  if (target !== ":memory:") {
    fs.mkdirSync(path.dirname(target), { recursive: true });
  }
  _db = new DatabaseSync(target);
  _dbPath = target;
  _db.exec("PRAGMA journal_mode = WAL;");
  _db.exec("PRAGMA foreign_keys = ON;");
  return _db;
}

export function closeDb(): void {
  if (_db) {
    try { _db.close(); } catch {}
    _db = null;
    _dbPath = null;
  }
}

export function toPlain<T = Record<string, unknown>>(row: unknown): T {
  if (!row || typeof row !== "object") return row as T;
  return { ...(row as Record<string, unknown>) } as T;
}

export function toPlainList<T = Record<string, unknown>>(rows: unknown[]): T[] {
  return rows.map((r) => toPlain<T>(r));
}
