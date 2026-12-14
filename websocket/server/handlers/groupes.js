// websocket/server/handlers/groupes.js
// Gère les groupes publics/privés : création, invitations, adhésion, modération et messages.
// Utilise ctx.db, ctx.state (emitToUser/broadcast) ; appelé par server.js.
async function handle(ctx, action, data) {
  const { socket, db, state } = ctx;
  const currentUser = ctx.getUser();

  switch (action) {
    // --- Groupes Publics & Privés (TD6 Part I) ---
    case 'cgroupe': {
      const groupName = (data.group || '').trim();
      const isPrivate = Boolean(data.isPrivate);
      if (!groupName) return ctx.sendError('Nom de groupe requis', action), true;
      const res = await db.createGroup(currentUser, groupName, isPrivate);
      if (res.error) return ctx.sendError(res.error, action), true;
      const groups = await db.listVisibleGroups(currentUser);
      socket.emit('message', {
        type: 'group',
        action: 'cgroupe',
        group: groupName,
        isPrivate,
        groups,
        msg: `Groupe ${isPrivate ? 'privé' : 'public'} "${groupName}" créé`,
        timestamp: new Date().toISOString()
      });
      if (!isPrivate) {
        state.broadcastEncrypted({
          type: 'group',
          action: 'group-created',
          group: groupName,
          isPrivate: false,
          sender: currentUser,
          msg: `${currentUser} a créé le groupe public "${groupName}"`,
          timestamp: new Date().toISOString()
        }, socket.id);
      }
      return true;
    }

    case 'invite': {
      const groupName = (data.group || '').trim();
      const dest = (data.dest || '').trim();
      const res = await db.inviteToGroup(currentUser, groupName, dest);
      if (res.error) return ctx.sendError(res.error, action), true;
      socket.emit('message', {
        type: 'group',
        action: 'invite',
        group: groupName,
        dest,
        msg: `Invitation envoyée à ${dest} pour "${groupName}"`,
        timestamp: new Date().toISOString()
      });
      state.emitToUser(dest, 'message', {
        type: 'private',
        action: 'group-invited',
        group: groupName,
        isPrivate: res.isPrivate,
        sender: currentUser,
        dest,
        invitation: true,
        msg: `${currentUser} vous a invité dans le groupe "${groupName}"`,
        timestamp: new Date().toISOString()
      });
      return true;
    }

    case 'decline-invite': {
      const groupName = (data.group || '').trim();
      const res = await db.declineGroupInvitation(currentUser, groupName);
      if (res.error) return ctx.sendError(res.error, action), true;
      socket.emit('message', {
        type: 'group-invitation',
        action: 'invitation-declined',
        group: groupName,
        msg: `Invitation refusée pour "${groupName}"`,
        timestamp: new Date().toISOString()
      });
      state.emitToUser(res.invitedBy, 'message', {
        type: 'group-invitation',
        action: 'invitation-declined',
        group: groupName,
        sender: currentUser,
        msg: `${currentUser} a refusé l'invitation dans "${groupName}"`,
        timestamp: new Date().toISOString()
      });
      return true;
    }

    case 'join': {
      const groupName = (data.group || '').trim();
      const res = await db.joinGroup(currentUser, groupName);
      if (res.error) return ctx.sendError(res.error, action), true;
      const groups = await db.listVisibleGroups(currentUser);
      const history = await db.getGroupMessages(groupName, res.joinedAt);
      socket.emit('message', {
        type: 'group',
        action: 'join',
        group: groupName,
        members: res.members,
        groups,
        messages: history,
        msg: `Vous avez rejoint "${groupName}"`,
        timestamp: new Date().toISOString()
      });
      res.members.filter((m) => m !== currentUser).forEach((m) => {
        state.emitToUser(m, 'message', {
          type: 'group',
          action: 'group-member-joined',
          group: groupName,
          sender: currentUser,
          msg: `${currentUser} a rejoint "${groupName}"`,
          timestamp: new Date().toISOString()
        });
      });
      return true;
    }

    case 'gbroadcast': {
      const groupName = (data.group || '').trim();
      const text = (data.msg ?? data.content ?? '').trim();
      if (!groupName || !text) return ctx.sendError('Groupe et message requis', action), true;
      const members = await db.getGroupMembers(groupName);
      if (!members.includes(currentUser)) return ctx.sendError(`Vous n'êtes pas membre de "${groupName}"`, action), true;
      const saved = await db.saveMessage({ sender: currentUser, groupName, kind: 'group', content: text });
      const payload = {
        type: 'group',
        action: 'gbroadcast',
        group: groupName,
        sender: currentUser,
        msg: text,
        timestamp: saved.created_at
      };
      members.forEach((m) => state.emitToUser(m, 'message', payload));
      return true;
    }

    case 'groups': {
      const groups = await db.listVisibleGroups(currentUser);
      socket.emit('message', {
        type: 'group',
        action: 'groups',
        groups,
        timestamp: new Date().toISOString()
      });
      return true;
    }

    case 'members': {
      const groupName = (data.group || '').trim();
      const grp = await db.getGroupInfo(groupName);
      if (!grp) return ctx.sendError(`Groupe "${groupName}" inexistant`, action), true;
      if (!(await db.isGroupMember(currentUser, groupName))) return ctx.sendError(`Vous devez être membre de "${groupName}"`, action), true;
      const members = await db.getGroupMembers(groupName);
      socket.emit('message', {
        type: 'group',
        action: 'members',
        group: groupName,
        owner: grp.owner,
        isPrivate: Boolean(grp.is_private),
        members,
        timestamp: new Date().toISOString()
      });
      return true;
    }

    case 'msgs': {
      const groupName = (data.group || '').trim();
      const grp = await db.getGroupInfo(groupName);
      if (!grp) return ctx.sendError(`Groupe "${groupName}" inexistant`, action), true;
      if (!(await db.isGroupMember(currentUser, groupName))) return ctx.sendError(`Vous devez être membre de "${groupName}"`, action), true;
      const joinedAt = await db.getGroupMemberJoinedAt(currentUser, groupName);
      const messages = await db.getGroupMessages(groupName, joinedAt);
      socket.emit('message', {
        type: 'group',
        action: 'msgs',
        group: groupName,
        messages,
        timestamp: new Date().toISOString()
      });
      return true;
    }

    case 'states': {
      const groupName = (data.group || '').trim();
      const grp = await db.getGroupInfo(groupName);
      if (!grp) return ctx.sendError(`Groupe "${groupName}" inexistant`, action), true;
      if (!(await db.isGroupMember(currentUser, groupName))) return ctx.sendError(`Vous devez être membre de "${groupName}"`, action), true;
      const states = await db.getGroupEvents(groupName);
      socket.emit('message', {
        type: 'group',
        action: 'states',
        group: groupName,
        states,
        timestamp: new Date().toISOString()
      });
      return true;
    }

    case 'leave': {
      const groupName = (data.group || '').trim();
      const res = await db.leaveGroup(currentUser, groupName);
      if (res.error) return ctx.sendError(res.error, action), true;
      socket.emit('message', {
        type: 'group',
        action: 'leave',
        group: groupName,
        msg: `Vous avez quitté "${groupName}"`,
        timestamp: new Date().toISOString()
      });
      res.members.forEach((m) => state.emitToUser(m, 'message', {
        type: 'group',
        action: 'group-member-left',
        group: groupName,
        sender: currentUser,
        msg: `${currentUser} a quitté "${groupName}"`
      }));
      return true;
    }

    case 'kick': {
      const res = await db.kickUser(currentUser, (data.group || '').trim(), (data.dest || '').trim(), data.reason);
      if (res.error) return ctx.sendError(res.error, action), true;
      socket.emit('message', { type: 'group', action: 'kick', group: data.group, dest: data.dest, msg: `${data.dest} expulsé` });
      state.emitToUser(data.dest, 'message', { type: 'group', action: 'kicked', group: data.group, msg: `Vous avez été expulsé de "${data.group}" (${data.reason || ''})` });
      return true;
    }

    case 'ban': {
      const res = await db.banUser(currentUser, (data.group || '').trim(), (data.dest || '').trim(), data.reason);
      if (res.error) return ctx.sendError(res.error, action), true;
      socket.emit('message', { type: 'group', action: 'ban', group: data.group, dest: data.dest, msg: `${data.dest} banni` });
      state.emitToUser(data.dest, 'message', { type: 'group', action: 'banned', group: data.group, msg: `Vous avez été banni de "${data.group}" (${data.reason || ''})` });
      return true;
    }

    case 'unban': {
      const res = await db.unbanUser(currentUser, (data.group || '').trim(), (data.dest || '').trim());
      if (res.error) return ctx.sendError(res.error, action), true;
      socket.emit('message', { type: 'group', action: 'unban', group: data.group, dest: data.dest, msg: `${data.dest} débanni` });
      return true;
    }

    default:
      return false;
  }
}

module.exports = { handle };
