// websocket/server/db.js
// Couche SQLite : connexion, schéma, utilisateurs et messages.
// Les méthodes groupes et sessions sont injectées depuis db/groups.js et db/sessions.js.
// Utilisée par server.js et les handlers (auth, messages, groupes, sessions).
const path = require('path');
const fs = require('fs');
const sqlite3 = require('sqlite3');
const bcrypt = require('bcrypt');
const { SCHEMA_DDL } = require('./db/schema');
const groupMethods = require('./db/groups');
const sessionMethods = require('./db/sessions');

class ChatDB {
  constructor(dbPath = path.join(__dirname, '../../data/td6_chat.sqlite')) {
    this.dbPath = dbPath;
    this.db = null;
  }

  run(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.db.run(sql, params, function (err) {
        if (err) reject(err);
        else resolve({ lastID: this.lastID, changes: this.changes });
      });
    });
  }

  get(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row || null)));
    });
  }

  all(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows || [])));
    });
  }

  async init() {
    if (this.dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
    }
    await new Promise((resolve, reject) => {
      this.db = new sqlite3.Database(this.dbPath, (err) => (err ? reject(err) : resolve()));
    });

    for (const stmt of SCHEMA_DDL) {
      await this.run(stmt);
    }

    const userColumns = await this.all('PRAGMA table_info(users)');
    if (!userColumns.some((column) => column.name === 'password_hash')) {
      await this.run('ALTER TABLE users ADD COLUMN password_hash TEXT');
    }
    if (!userColumns.some((column) => column.name === 'created_at')) {
      await this.run(`ALTER TABLE users ADD COLUMN created_at TEXT NOT NULL DEFAULT '1970-01-01T00:00:00.000Z'`);
    }
  }

  async upsertUser(username) {
    const now = new Date().toISOString();
    const existing = await this.get('SELECT username FROM users WHERE username = ?', [username]);
    if (existing) {
      await this.run('UPDATE users SET last_seen = ? WHERE username = ?', [now, username]);
    } else {
      await this.run('INSERT INTO users (username, created_at, last_seen) VALUES (?, ?, ?)', [username, now, now]);
    }
  }

  async getAuthUser(username) {
    return this.get(
      'SELECT username, password_hash, created_at, last_seen FROM users WHERE username = ?',
      [username]
    );
  }

  async registerUser(username, passwordHash) {
    const existing = await this.getAuthUser(username);
    if (existing?.password_hash) return { error: 'Nom déjà pris' };
    const now = new Date().toISOString();
    if (existing) {
      await this.run('UPDATE users SET password_hash = ?, last_seen = ? WHERE username = ?', [passwordHash, now, username]);
    } else {
      await this.run(
        'INSERT INTO users (username, password_hash, created_at, last_seen) VALUES (?, ?, ?, ?)',
        [username, passwordHash, now, now]
      );
    }
    return { ok: true, user: await this.getAuthUser(username) };
  }

  async verifyAndTouchUser(username, password) {
    const existing = await this.getAuthUser(username);
    if (!existing) return { error: 'Utilisateur inconnu' };
    if (!existing.password_hash) return { error: 'Ce compte n’a pas de mot de passe' };
    const valid = await bcrypt.compare(password, existing.password_hash);
    if (!valid) return { error: 'Mot de passe incorrect' };
    await this.run('UPDATE users SET last_seen = ? WHERE username = ?', [new Date().toISOString(), username]);
    return { ok: true, user: existing };
  }

  async saveMessage({ sender, recipient = null, groupName = null, kind, content }) {
    const now = new Date().toISOString();
    const res = await this.run(
      'INSERT INTO messages (sender, recipient, group_name, kind, content, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [sender, recipient, groupName, kind, content, now]
    );
    return { id: res.lastID, sender, recipient, group_name: groupName, kind, content, created_at: now };
  }

  close() {
    return new Promise((resolve, reject) => {
      if (!this.db) return resolve();
      this.db.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

Object.assign(ChatDB.prototype, groupMethods, sessionMethods);

module.exports = ChatDB;
