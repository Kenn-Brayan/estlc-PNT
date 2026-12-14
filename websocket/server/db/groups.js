// websocket/server/db/groups.js
// Méthodes ChatDB liées aux groupes : création, invitations, membres, modération.
// Injectées sur ChatDB.prototype par db.js ; utilisent this.run/get/all.
module.exports = {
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
  },

  async addGroupEvent(groupName, event, actor, target, reason, message) {
    const now = new Date().toISOString();
    await this.run(
      'INSERT INTO group_events (group_name, event, actor, target, reason, message, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [groupName, event, actor, target, reason, message, now]
    );
  },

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
  },

  async declineGroupInvitation(username, groupName) {
    const invitation = await this.get(
      'SELECT group_name, invited_by FROM group_invitations WHERE group_name = ? AND username = ?',
      [groupName, username]
    );
    if (!invitation) return { error: `Aucune invitation en attente pour "${groupName}"` };
    await this.run('DELETE FROM group_invitations WHERE group_name = ? AND username = ?', [groupName, username]);
    await this.addGroupEvent(groupName, 'decline-invite', username, null, null, `${username} a refusé l'invitation dans ${groupName}`);
    return { ok: true, group: groupName, invitedBy: invitation.invited_by };
  },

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
    return { ok: true, members, joinedAt: now };
  },

  async leaveGroup(username, groupName) {
    const grp = await this.get('SELECT * FROM groups WHERE name = ?', [groupName]);
    if (!grp) return { error: `Le groupe "${groupName}" n'existe pas` };
    const isMember = await this.get('SELECT 1 FROM group_members WHERE group_name = ? AND username = ?', [groupName, username]);
    if (!isMember) return { error: `Vous n'êtes pas membre du groupe "${groupName}"` };

    await this.run('DELETE FROM group_members WHERE group_name = ? AND username = ?', [groupName, username]);
    await this.addGroupEvent(groupName, 'leave', username, null, null, `${username} a quitté le groupe ${groupName}`);
    const members = await this.getGroupMembers(groupName);
    return { ok: true, members };
  },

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
  },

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
  },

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
  },

  async getGroupMembers(groupName) {
    const rows = await this.all('SELECT username FROM group_members WHERE group_name = ? ORDER BY joined_at ASC', [groupName]);
    return rows.map((r) => r.username);
  },

  async isGroupMember(username, groupName) {
    return Boolean(await this.get('SELECT 1 FROM group_members WHERE group_name = ? AND username = ?', [groupName, username]));
  },

  async getGroupInfo(groupName) {
    return this.get('SELECT * FROM groups WHERE name = ?', [groupName]);
  },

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
  },

  async getGroupMemberJoinedAt(username, groupName) {
    const row = await this.get('SELECT joined_at FROM group_members WHERE group_name = ? AND username = ?', [groupName, username]);
    return row ? row.joined_at : null;
  },

  async getGroupMessages(groupName, since = null) {
    const sql = 'SELECT sender, content AS msg, created_at AS timestamp FROM messages WHERE group_name = ? AND kind = ?'
      + (since ? ' AND created_at >= ?' : '')
      + ' ORDER BY id ASC';
    return this.all(sql, since ? [groupName, 'group', since] : [groupName, 'group']);
  },

  async getGroupEvents(groupName) {
    return this.all(
      'SELECT event, actor, target, reason, message, created_at AS timestamp FROM group_events WHERE group_name = ? ORDER BY id ASC',
      [groupName]
    );
  }
};
