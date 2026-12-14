// websocket/server/db/schema.js
// Schéma SQLite : instructions CREATE TABLE appliquées à l'initialisation.
// Utilisé par db.js (ChatDB.init).
const SCHEMA_DDL = [
  `CREATE TABLE IF NOT EXISTS users (
    username TEXT PRIMARY KEY,
    password_hash TEXT,
    created_at TEXT NOT NULL,
    last_seen TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sender TEXT NOT NULL,
    recipient TEXT,
    group_name TEXT,
    kind TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS groups (
    name TEXT PRIMARY KEY,
    owner TEXT NOT NULL,
    is_private INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS group_members (
    group_name TEXT NOT NULL,
    username TEXT NOT NULL,
    joined_at TEXT NOT NULL,
    PRIMARY KEY (group_name, username)
  )`,
  `CREATE TABLE IF NOT EXISTS group_invitations (
    group_name TEXT NOT NULL,
    username TEXT NOT NULL,
    invited_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (group_name, username)
  )`,
  `CREATE TABLE IF NOT EXISTS group_banned (
    group_name TEXT NOT NULL,
    username TEXT NOT NULL,
    reason TEXT,
    banned_at TEXT NOT NULL,
    PRIMARY KEY (group_name, username)
  )`,
  `CREATE TABLE IF NOT EXISTS group_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    group_name TEXT NOT NULL,
    event TEXT NOT NULL,
    actor TEXT NOT NULL,
    target TEXT,
    reason TEXT,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    username TEXT PRIMARY KEY,
    snapshot_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`
];

module.exports = { SCHEMA_DDL };
