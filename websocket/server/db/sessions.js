// websocket/server/db/sessions.js
// Méthodes ChatDB liées aux sessions : export, sauvegarde et suppression.
// Injectées sur ChatDB.prototype par db.js ; utilisent this.run/get/all.
module.exports = {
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
    const accountCreatedAt = user?.created_at || '1970-01-01T00:00:00.000Z';
    const messages = await this.all(
      `SELECT id, sender, recipient, group_name, kind, content, created_at
       FROM messages
       WHERE (kind = 'broadcast' AND created_at >= ?)
          OR sender = ?
          OR recipient = ?
          OR (kind = 'group' AND EXISTS (
            SELECT 1 FROM group_members gm
            WHERE gm.group_name = messages.group_name
              AND gm.username = ?
              AND messages.created_at >= gm.joined_at
          ))
       ORDER BY id ASC`,
      [accountCreatedAt, username, username, username]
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
  },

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
  },

  async deleteSession(username) {
    await this.run('DELETE FROM sessions WHERE username = ?', [username]);
    await this.run("DELETE FROM messages WHERE (sender = ? OR recipient = ?) AND kind != 'group'", [username, username]);
    const ownedGroups = await this.all('SELECT name FROM groups WHERE owner = ?', [username]);
    for (const group of ownedGroups) {
      await this.run('DELETE FROM group_events WHERE group_name = ?', [group.name]);
      await this.run('DELETE FROM group_invitations WHERE group_name = ?', [group.name]);
      await this.run('DELETE FROM group_banned WHERE group_name = ?', [group.name]);
      await this.run('DELETE FROM group_members WHERE group_name = ?', [group.name]);
      await this.run('DELETE FROM messages WHERE group_name = ?', [group.name]);
      await this.run('DELETE FROM groups WHERE name = ?', [group.name]);
    }
    await this.run('DELETE FROM group_invitations WHERE username = ?', [username]);
    await this.run('DELETE FROM group_members WHERE username = ?', [username]);
    await this.run("DELETE FROM messages WHERE kind = 'group' AND sender = ?", [username]);
    return { ok: true };
  }
};
