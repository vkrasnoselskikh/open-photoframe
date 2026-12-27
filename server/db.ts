import type { DatabaseSync } from 'node:sqlite';

export type Db = DatabaseSync;

/** Самих фото здесь нет: только что скачать и куда. */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, sub TEXT NOT NULL UNIQUE, name TEXT NOT NULL, google TEXT);
CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS frames (id TEXT PRIMARY KEY, hash TEXT NOT NULL UNIQUE, user_id TEXT REFERENCES users ON DELETE CASCADE, name TEXT NOT NULL, code TEXT, code_expires INTEGER, seen INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS picks (id TEXT PRIMARY KEY, frame_id TEXT NOT NULL REFERENCES frames ON DELETE CASCADE, session TEXT NOT NULL, state TEXT NOT NULL, total INTEGER NOT NULL DEFAULT 0, left INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, pick_id TEXT NOT NULL REFERENCES picks ON DELETE CASCADE, google_id TEXT NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL, taken TEXT, position INTEGER NOT NULL, UNIQUE (pick_id, google_id));
CREATE INDEX IF NOT EXISTS picks_frame ON picks (frame_id);
`;

export function openDb(path: string): Db {
  // Не import: сборщик тестов рамки не умеет подключать node:sqlite.
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  return db;
}
