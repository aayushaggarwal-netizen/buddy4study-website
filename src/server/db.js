import 'server-only';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * Local SQLite database (a single file, data/b4s.db by default).
 * Uses Node's built-in SQLite, so there is nothing extra to install.
 * Set DATABASE_PATH to keep the file somewhere else.
 */
const MIGRATIONS = [
  `CREATE TABLE users (
     id          INTEGER PRIMARY KEY AUTOINCREMENT,
     mobile      TEXT UNIQUE,
     email       TEXT UNIQUE,
     name        TEXT,
     stage       TEXT,
     onboarded   INTEGER NOT NULL DEFAULT 0,
     prefs       TEXT,
     created_at  TEXT NOT NULL DEFAULT (datetime('now')),
     updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE TABLE otps (
     identifier    TEXT PRIMARY KEY,
     code_hash     TEXT NOT NULL,
     expires_at    INTEGER NOT NULL,
     attempts      INTEGER NOT NULL DEFAULT 0,
     last_sent_at  INTEGER NOT NULL,
     sends_in_hour INTEGER NOT NULL DEFAULT 1,
     hour_started  INTEGER NOT NULL
   );
   CREATE TABLE sessions (
     token_hash  TEXT PRIMARY KEY,
     user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     expires_at  INTEGER NOT NULL,
     created_at  INTEGER NOT NULL
   );
   CREATE INDEX sessions_user ON sessions(user_id);`,
];

function open() {
  const file = process.env.DATABASE_PATH || path.join(process.cwd(), 'data', 'b4s.db');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  // IMMEDIATE takes the write lock first, so two processes never migrate at once.
  db.exec('BEGIN IMMEDIATE');
  try {
    const version = db.prepare('PRAGMA user_version').get().user_version;
    for (let v = version; v < MIGRATIONS.length; v++) db.exec(MIGRATIONS[v]);
    db.exec(`PRAGMA user_version = ${MIGRATIONS.length}`);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return db;
}

// One connection per server process, opened on first use (kept across hot
// reloads in development).
export function getDb() {
  const g = globalThis;
  return g.__b4sDb ?? (g.__b4sDb = open());
}
