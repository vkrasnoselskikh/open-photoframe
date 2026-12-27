import type { DatabaseSync } from 'node:sqlite';

export type Db = DatabaseSync;

/** Фото здесь нет: только что скачать и куда, и маленькие превью, если рамка их показывает. */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, sub TEXT NOT NULL UNIQUE, name TEXT NOT NULL, google TEXT);
CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS frames (id TEXT PRIMARY KEY, hash TEXT NOT NULL UNIQUE, user_id TEXT REFERENCES users ON DELETE CASCADE, name TEXT NOT NULL, code TEXT, code_expires INTEGER, seen INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS picks (id TEXT PRIMARY KEY, frame_id TEXT NOT NULL REFERENCES frames ON DELETE CASCADE, session TEXT NOT NULL, state TEXT NOT NULL, total INTEGER NOT NULL DEFAULT 0, left INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, pick_id TEXT NOT NULL REFERENCES picks ON DELETE CASCADE, google_id TEXT NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL, taken TEXT, position INTEGER NOT NULL, UNIQUE (pick_id, google_id));
CREATE TABLE IF NOT EXISTS pick_albums (pick_id TEXT PRIMARY KEY REFERENCES picks ON DELETE CASCADE, album_id TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS shelves (frame_id TEXT PRIMARY KEY REFERENCES frames ON DELETE CASCADE, rev INTEGER NOT NULL, shared INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS library (frame_id TEXT NOT NULL REFERENCES frames ON DELETE CASCADE, id TEXT NOT NULL, v TEXT NOT NULL, kind TEXT NOT NULL, taken TEXT, place TEXT, country TEXT, folder TEXT, topics TEXT NOT NULL, preview BLOB, PRIMARY KEY (frame_id, id));
CREATE TABLE IF NOT EXISTS albums (frame_id TEXT NOT NULL REFERENCES frames ON DELETE CASCADE, id TEXT NOT NULL, data TEXT, at INTEGER NOT NULL, rev INTEGER NOT NULL, PRIMARY KEY (frame_id, id));
CREATE TABLE IF NOT EXISTS board (frame_id TEXT NOT NULL REFERENCES frames ON DELETE CASCADE, item TEXT NOT NULL, x INTEGER NOT NULL, y INTEGER NOT NULL, PRIMARY KEY (frame_id, item));
CREATE INDEX IF NOT EXISTS picks_frame ON picks (frame_id);
`;

export function openDb(path: string): Db {
  // Не import: сборщик тестов рамки не умеет подключать node:sqlite.
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON; PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  return db;
}
