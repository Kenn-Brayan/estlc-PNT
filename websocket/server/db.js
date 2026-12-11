// websocket/server/db.js
const path = require('path');
const fs = require('fs');
const sqlite3 = require('sqlite3');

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

    const ddl = [
      `CREATE TABLE IF NOT EXISTS users (
        username TEXT PRIMARY KEY,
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

    for (const stmt of ddl) {
      await this.run(stmt);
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

  async saveMessage({ sender, recipient = null, groupName = null, kind, content }) {
    const now = new Date().toISOString();
    const res = await this.run(
      'INSERT INTO messages (sender, recipient, group_name, kind, content, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [sender, recipient, groupName, kind, content, now]
    );
    return { id: res.lastID, sender, recipient, group_name: groupName, kind, content, created_at: now };
  }

  async createGroup(owner, name, isPrivate = false) {
    const existing = await this.get('SELECT name FROM groups WHERE name = ?', [name]);
    if (existing) return { error: `Le groupe "${name}" existe déjà` };

    const now = new Date().toISOString();
    await this.run('INSERT INTO groups (name, owner, is_private, created_at) VALUES (?, ?, ?, ?)', [
      name,
      owner,
      isPrivate ? 1 : 0,
      now
    ]);
    await this.run('INSERT INTO group_members (group_name, username, joined_at) VALUES (?, ?, ?)', [name, owner, now]);
    await this.addGroupEvent(name, 'created', owner, null, null, `${owner} a créé le groupe ${isPrivate ? 'privé' : 'public'} ${name}`);
    return { ok: true, group: { name, owner, is_private: isPrivate ? 1 : 0, created_at: now } };
  }

  async addGroupEvent(groupName, event, actor, target, reason, message) {
    const now = new Date().toISOString();
    await this.run(
      'INSERT INTO group_events (group_name, event, actor, target, reason, message, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [groupName, event, actor, target, reason, message, now]
    );
  }

  async inviteToGroup(sender, groupName, dest) {
    const grp = await this.get('SELECT * FROM groups WHERE name = ?', [groupName]);
    if (!grp) return { error: `Le groupe "${groupName}" n'existe pas` };
    const isMember = await this.get('SELECT 1 FROM group_members WHERE group_name = ? AND username = ?', [groupName, sender]);
    if (!isMember) return { error: `Vous devez être membre de "${groupName}" pour inviter` };
    const isBanned = await this.get('SELECT 1 FROM group_banned WHERE group_name = ? AND username = ?', [groupName, dest]);
    if (isBanned) return { error: `${dest} est banni du groupe "${groupName}"` };

    const now = new Date().toISOString();
    await this.run(
      'INSERT OR REPLACE INTO group_invitations (group_name, username, invited_by, created_at) VALUES (?, ?, ?, ?)',
      [groupName, dest, sender, now]
    );
    await this.addGroupEvent(groupName, 'invite', sender, dest, null, `${sender} a invité ${dest} dans ${groupName}`);
    return { ok: true, isPrivate: Boolean(grp.is_private) };
  }

  async declineGroupInvitation(username, groupName) {
    const invitation = await this.get(
      'SELECT group_name, invited_by FROM group_invitations WHERE group_name = ? AND username = ?',
      [groupName, username]
    );
    if (!invitation) return { error: `Aucune invitation en attente pour "${groupName}"` };
    await this.run('DELETE FROM group_invitations WHERE group_name = ? AND username = ?', [groupName, username]);
    await this.addGroupEvent(groupName, 'decline-invite', username, null, null, `${username} a refusé l'invitation dans ${groupName}`);
    return { ok: true, group: groupName, invitedBy: invitation.invited_by };
  }

  async joinGroup(username, groupName) {
    const grp = await this.get('SELECT * FROM groups WHERE name = ?', [groupName]);
    if (!grp) return { error: `Le groupe "${groupName}" n'existe pas` };
    const banned = await this.get('SELECT 1 FROM group_banned WHERE group_name = ? AND username = ?', [groupName, username]);
    if (banned) return { error: `Vous êtes banni du groupe "${groupName}"` };
    const already = await this.get('SELECT 1 FROM group_members WHERE group_name = ? AND username = ?', [groupName, username]);
    if (already) return { error: `Vous êtes déjà membre du groupe "${groupName}"` };

    if (grp.is_private) {
      const invited = await this.get('SELECT 1 FROM group_invitations WHERE group_name = ? AND username = ?', [groupName, username]);
      if (!invited) {
        return { error: `Le groupe "${groupName}" est privé : une invitation est requise pour le rejoindre` };
      }
    }

    const now = new Date().toISOString();
    await this.run('INSERT INTO group_members (group_name, username, joined_at) VALUES (?, ?, ?)', [groupName, username, now]);
    await this.run('DELETE FROM group_invitations WHERE group_name = ? AND username = ?', [groupName, username]);
    await this.addGroupEvent(groupName, 'join', username, null, null, `${username} a rejoint le groupe ${groupName}`);
    const members = await this.getGroupMembers(groupName);
    return { ok: true, members };
  }

  async leaveGroup(username, groupName) {
    const grp = await this.get('SELECT * FROM groups WHERE name = ?', [groupName]);
    if (!grp) return { error: `Le groupe "${groupName}" n'existe pas` };
    const isMember = await this.get('SELECT 1 FROM group_members WHERE group_name = ? AND username = ?', [groupName, username]);
    if (!isMember) return { error: `Vous n'êtes pas membre du groupe "${groupName}"` };

    await this.run('DELETE FROM group_members WHERE group_name = ? AND username = ?', [groupName, username]);
    await this.addGroupEvent(groupName, 'leave', username, null, null, `${username} a quitté le groupe ${groupName}`);
    const members = await this.getGroupMembers(groupName);
    return { ok: true, members };
  }

  async kickUser(sender, groupName, dest, reason = 'Aucune raison') {
    const grp = await this.get('SELECT * FROM groups WHERE name = ?', [groupName]);
    if (!grp) return { error: `Le groupe "${groupName}" n'existe pas` };
    if (grp.owner !== sender) return { error: `Seul le propriétaire (${grp.owner}) peut expulser` };
    if (dest === grp.owner) return { error: 'Impossible d\'expulser le propriétaire' };
    const isMember = await this.get('SELECT 1 FROM group_members WHERE group_name = ? AND username = ?', [groupName, dest]);
    if (!isMember) return { error: `${dest} n'est pas membre de "${groupName}"` };

    await this.run('DELETE FROM group_members WHERE group_name = ? AND username = ?', [groupName, dest]);
    await this.addGroupEvent(groupName, 'kick', sender, dest, reason, `${dest} expulsé de ${groupName} (${reason})`);
    const members = await this.getGroupMembers(groupName);
    return { ok: true, members };
  }

  async banUser(sender, groupName, dest, reason = 'Aucune raison') {
    const grp = await this.get('SELECT * FROM groups WHERE name = ?', [groupName]);
    if (!grp) return { error: `Le groupe "${groupName}" n'existe pas` };
    if (grp.owner !== sender) return { error: `Seul le propriétaire (${grp.owner}) peut bannir` };
    if (dest === grp.owner) return { error: 'Impossible de bannir le propriétaire' };

    const now = new Date().toISOString();
    await this.run('DELETE FROM group_members WHERE group_name = ? AND username = ?', [groupName, dest]);
    await this.run('DELETE FROM group_invitations WHERE group_name = ? AND username = ?', [groupName, dest]);
    await this.run('INSERT OR REPLACE INTO group_banned (group_name, username, reason, banned_at) VALUES (?, ?, ?, ?)', [
      groupName,
      dest,
      reason,
      now
    ]);
    await this.addGroupEvent(groupName, 'ban', sender, dest, reason, `${dest} banni de ${groupName} (${reason})`);
    const members = await this.getGroupMembers(groupName);
    return { ok: true, members };
  }

  async unbanUser(sender, groupName, dest) {
    const grp = await this.get('SELECT * FROM groups WHERE name = ?', [groupName]);
    if (!grp) return { error: `Le groupe "${groupName}" n'existe pas` };
    if (grp.owner !== sender) return { error: `Seul le propriétaire (${grp.owner}) peut débannir` };
    const isBanned = await this.get('SELECT 1 FROM group_banned WHERE group_name = ? AND username = ?', [groupName, dest]);
    if (!isBanned) return { error: `${dest} n'est pas banni de "${groupName}"` };

    await this.run('DELETE FROM group_banned WHERE group_name = ? AND username = ?', [groupName, dest]);
    await this.addGroupEvent(groupName, 'unban', sender, dest, null, `${dest} débanni de ${groupName}`);
    const members = await this.getGroupMembers(groupName);
    return { ok: true, members };
  }

  async getGroupMembers(groupName) {
    const rows = await this.all('SELECT username FROM group_members WHERE group_name = ? ORDER BY joined_at ASC', [groupName]);
    return rows.map((r) => r.username);
  }

  async isGroupMember(username, groupName) {
    return Boolean(await this.get('SELECT 1 FROM group_members WHERE group_name = ? AND username = ?', [groupName, username]));
  }

  async getGroupInfo(groupName) {
    return this.get('SELECT * FROM groups WHERE name = ?', [groupName]);
  }

  async listVisibleGroups(username) {
    return this.all(
      `SELECT DISTINCT g.name, g.owner, g.is_private,
        (SELECT COUNT(*) FROM group_members gm WHERE gm.group_name = g.name) AS memberCount,
        EXISTS(SELECT 1 FROM group_members gm2 WHERE gm2.group_name = g.name AND gm2.username = ?) AS isMember,
        EXISTS(SELECT 1 FROM group_invitations gi WHERE gi.group_name = g.name AND gi.username = ?) AS isInvited
       FROM groups g
       WHERE g.is_private = 0
         OR EXISTS(SELECT 1 FROM group_members gm3 WHERE gm3.group_name = g.name AND gm3.username = ?)
         OR EXISTS(SELECT 1 FROM group_invitations gi2 WHERE gi2.group_name = g.name AND gi2.username = ?)
       ORDER BY g.created_at ASC`,
      [username, username, username, username]
    );
  }

  async getGroupMessages(groupName) {
    return this.all(
      'SELECT sender, content AS msg, created_at AS timestamp FROM messages WHERE group_name = ? AND kind = ? ORDER BY id ASC',
      [groupName, 'group']
    );
  }

  async getGroupEvents(groupName) {
    return this.all(
      'SELECT event, actor, target, reason, message, created_at AS timestamp FROM group_events WHERE group_name = ? ORDER BY id ASC',
      [groupName]
    );
  }

  async getUserSessionData(username) {
    const user = await this.get('SELECT username, created_at, last_seen FROM users WHERE username = ?', [username]);
    const groups = await this.all(
      `SELECT g.name, g.owner, g.is_private
       FROM groups g
       JOIN group_members gm ON gm.group_name = g.name
       WHERE gm.username = ?`,
      [username]
    );
    const invitations = await this.all(
      'SELECT group_name, invited_by, created_at FROM group_invitations WHERE username = ?',
      [username]
    );
    const messages = await this.all(
      `SELECT id, sender, recipient, group_name, kind, content, created_at
       FROM messages
       WHERE kind = 'broadcast'
          OR sender = ?
          OR recipient = ?
          OR (kind = 'group' AND group_name IN (SELECT group_name FROM group_members WHERE username = ?))
       ORDER BY id ASC`,
      [username, username, username]
    );
    const saved = await this.get('SELECT snapshot_json, updated_at FROM sessions WHERE username = ?', [username]);

    return {
      user,
      groups,
      invitations,
      messages,
      savedSnapshot: saved ? JSON.parse(saved.snapshot_json) : null,
      savedAt: saved ? saved.updated_at : null
    };
  }

  async saveSession(username) {
    const data = await this.getUserSessionData(username);
    const now = new Date().toISOString();
    const snapshot = {
      username,
      groups: data.groups,
      invitations: data.invitations,
      messageCount: data.messages.length,
      messages: data.messages,
      savedAt: now
    };
    await this.run('INSERT OR REPLACE INTO sessions (username, snapshot_json, updated_at) VALUES (?, ?, ?)', [
      username,
      JSON.stringify(snapshot),
      now
    ]);
    return snapshot;
  }

  async deleteSession(username) {
    await this.run('DELETE FROM sessions WHERE username = ?', [username]);
    await this.run("DELETE FROM messages WHERE (sender = ? OR recipient = ?) AND kind != 'group'", [username, username]);
    return { ok: true };
  }

  close() {
    return new Promise((resolve, reject) => {
      if (!this.db) return resolve();
      this.db.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

module.exports = ChatDB;
