// websocket/server/server.js
const http = require('http');
const fs = require('fs');
const path = require('path');
const socketio = require('socket.io');
const ChatDB = require('./db');

const DEFAULT_PORT = Number(process.env.PORT) || 3636;
const WEB_DIR = path.join(__dirname, '../web');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml'
};

function serveStatic(req, res) {
  const urlPath = (req.url || '/').split('?')[0];
  const relPath = urlPath === '/' ? 'index-whatsapp.html' : urlPath.replace(/^\/+/, '');
  const fullPath = path.resolve(WEB_DIR, relPath);
  if (!fullPath.startsWith(WEB_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.readFile(fullPath, (err, content) => {
    if (err) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(fullPath);
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(content);
  });
}

async function createWebSocketServer({ dbPath } = {}) {
  const db = new ChatDB(dbPath);
  await db.init();

  const httpServer = http.createServer(serveStatic);
  const io = socketio(httpServer);
  const users = new Map(); // username -> socket.id

  function emitToUser(username, eventName, payload) {
    const sid = users.get(username);
    if (sid) {
      const sock = io.sockets.connected[sid];
      if (sock) sock.emit(eventName, payload);
    }
  }

  function findUsernameBySocketId(socketId) {
    for (const [uname, sid] of users.entries()) {
      if (sid === socketId) return uname;
    }
    return null;
  }

  io.on('connection', (socket) => {
    let currentUser = null;

    function sendError(msg, action = null) {
      socket.emit('message', {
        type: 'error',
        status: 'error',
        ...(action ? { action } : {}),
        sender: 'server',
        msg,
        message: msg,
        event: 'error',
        timestamp: new Date().toISOString()
      });
    }

    async function handleHello(data) {
      const username = (data.sender || data.username || '').trim();
      if (!username) return sendError('Nom utilisateur requis', 'client-hello');
      if (users.has(username) && users.get(username) !== socket.id) {
        socket.emit('message', {
          type: 'error',
          action: 'user.connectionFailed',
          event: 'user.connectionFailed',
          sender: 'server',
          msg: `Connexion refusée : le pseudo "${username}" est déjà connecté.`
        });
        return;
      }

      currentUser = username;
      users.set(username, socket.id);
      await db.upsertUser(username);
      const session = await db.getUserSessionData(username);
      const visibleGroups = await db.listVisibleGroups(username);
      const onlineUsers = Array.from(users.keys());

      socket.emit('message', {
        type: 'notification',
        action: 'server-hello',
        event: 'user.connected',
        sender: 'server',
        username,
        msg: `Hello ${username}`,
        users: onlineUsers,
        groups: visibleGroups,
        session,
        timestamp: new Date().toISOString()
      });

      socket.broadcast.emit('message', {
        type: 'notification',
        action: 'server-notify-join',
        event: 'user.new',
        sender: username,
        user: username,
        users: onlineUsers,
        msg: `${username} joined the chat`,
        timestamp: new Date().toISOString()
      });
    }

    async function handleDisconnect(explicitQuit = false) {
      const username = currentUser || findUsernameBySocketId(socket.id);
      if (!username) return;
      currentUser = null;
      users.delete(username);
      const onlineUsers = Array.from(users.keys());

      if (explicitQuit) {
        socket.emit('message', {
          type: 'notification',
          action: 'server-quit',
          event: 'user.quit.self',
          sender: 'server',
          msg: `Au revoir ${username}`,
          timestamp: new Date().toISOString()
        });
      }

      socket.broadcast.emit('message', {
        type: 'notification',
        action: 'server-notify-leave',
        event: 'user.quit',
        sender: username,
        user: username,
        users: onlineUsers,
        msg: `${username} left the chat`,
        timestamp: new Date().toISOString()
      });

      if (explicitQuit) socket.disconnect(true);
    }

    socket.on('send', async (data = {}) => {
      try {
        const action = data.action;
        if (action === 'connection' || action === 'client-hello') {
          await handleHello(data);
          return;
        }

        if (!currentUser) {
          sendError('Non connecté : envoyez client-hello d\'abord', action);
          return;
        }

        switch (action) {
          case 'broadcast':
          case 'client-broadcast': {
            const text = (data.msg ?? data.content ?? '').trim();
            if (!text) return sendError('Message vide', action);
            const saved = await db.saveMessage({ sender: currentUser, kind: 'broadcast', content: text });
            const payload = {
              type: 'message',
              action: 'server-broadcast',
              event: 'user.broadcast',
              sender: currentUser,
              msg: text,
              timestamp: saved.created_at
            };
            io.emit('message', payload);
            break;
          }

          case 'client-send': {
            const dest = (data.dest || data.recipient || '').trim();
            const text = (data.msg ?? data.content ?? '').trim();
            if (!dest || !text) return sendError('Destinataire et message requis', action);
            const saved = await db.saveMessage({ sender: currentUser, recipient: dest, kind: 'private', content: text });
            const payload = {
              type: 'private',
              action: 'server-send',
              event: 'user.private',
              sender: currentUser,
              dest,
              msg: text,
              timestamp: saved.created_at
            };
            emitToUser(dest, 'message', payload);
            if (dest !== currentUser) socket.emit('message', payload);
            break;
          }

          case 'list':
          case 'client-list':
          case 'client-list-clients': {
            const list = Array.from(users.keys());
            socket.emit('message', {
              type: 'user-list',
              action: 'server-list-response',
              event: 'user.list',
              sender: 'server',
              users: list,
              timestamp: new Date().toISOString()
            });
            break;
          }

          case 'quit':
          case 'client-quit':
            await handleDisconnect(true);
            break;

          // --- Groupes Publics & Privés (TD6 Part I) ---
          case 'cgroupe': {
            const groupName = (data.group || '').trim();
            const isPrivate = Boolean(data.isPrivate);
            if (!groupName) return sendError('Nom de groupe requis', action);
            const res = await db.createGroup(currentUser, groupName, isPrivate);
            if (res.error) return sendError(res.error, action);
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
              socket.broadcast.emit('message', {
                type: 'group',
                action: 'group-created',
                group: groupName,
                isPrivate: false,
                sender: currentUser,
                msg: `${currentUser} a créé le groupe public "${groupName}"`,
                timestamp: new Date().toISOString()
              });
            }
            break;
          }

          case 'invite': {
            const groupName = (data.group || '').trim();
            const dest = (data.dest || '').trim();
            const res = await db.inviteToGroup(currentUser, groupName, dest);
            if (res.error) return sendError(res.error, action);
            socket.emit('message', {
              type: 'group',
              action: 'invite',
              group: groupName,
              dest,
              msg: `Invitation envoyée à ${dest} pour "${groupName}"`,
              timestamp: new Date().toISOString()
            });
            emitToUser(dest, 'message', {
              type: 'group-invitation',
              action: 'group-invited',
              group: groupName,
              isPrivate: res.isPrivate,
              sender: currentUser,
              dest,
              invitation: true,
              msg: `${currentUser} vous a invité dans le groupe "${groupName}"`,
              timestamp: new Date().toISOString()
            });
            break;
          }

          case 'decline-invite': {
            const groupName = (data.group || '').trim();
            const res = await db.declineGroupInvitation(currentUser, groupName);
            if (res.error) return sendError(res.error, action);
            socket.emit('message', {
              type: 'group-invitation',
              action: 'invitation-declined',
              group: groupName,
              msg: `Invitation refusée pour "${groupName}"`,
              timestamp: new Date().toISOString()
            });
            emitToUser(res.invitedBy, 'message', {
              type: 'group-invitation',
              action: 'invitation-declined',
              group: groupName,
              sender: currentUser,
              msg: `${currentUser} a refusé l'invitation dans "${groupName}"`,
              timestamp: new Date().toISOString()
            });
            break;
          }

          case 'join': {
            const groupName = (data.group || '').trim();
            const res = await db.joinGroup(currentUser, groupName);
            if (res.error) return sendError(res.error, action);
            const groups = await db.listVisibleGroups(currentUser);
            const history = await db.getGroupMessages(groupName);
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
              emitToUser(m, 'message', {
                type: 'group',
                action: 'group-member-joined',
                group: groupName,
                sender: currentUser,
                msg: `${currentUser} a rejoint "${groupName}"`,
                timestamp: new Date().toISOString()
              });
            });
            break;
          }

          case 'gbroadcast': {
            const groupName = (data.group || '').trim();
            const text = (data.msg ?? data.content ?? '').trim();
            if (!groupName || !text) return sendError('Groupe et message requis', action);
            const members = await db.getGroupMembers(groupName);
            if (!members.includes(currentUser)) return sendError(`Vous n'êtes pas membre de "${groupName}"`, action);
            const saved = await db.saveMessage({ sender: currentUser, groupName, kind: 'group', content: text });
            const payload = {
              type: 'group',
              action: 'gbroadcast',
              group: groupName,
              sender: currentUser,
              msg: text,
              timestamp: saved.created_at
            };
            members.forEach((m) => emitToUser(m, 'message', payload));
            break;
          }

          case 'groups': {
            const groups = await db.listVisibleGroups(currentUser);
            socket.emit('message', {
              type: 'group',
              action: 'groups',
              groups,
              timestamp: new Date().toISOString()
            });
            break;
          }

          case 'members': {
            const groupName = (data.group || '').trim();
            const grp = await db.getGroupInfo(groupName);
            if (!grp) return sendError(`Groupe "${groupName}" inexistant`, action);
            if (!(await db.isGroupMember(currentUser, groupName))) return sendError(`Vous devez être membre de "${groupName}"`, action);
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
            break;
          }

          case 'msgs': {
            const groupName = (data.group || '').trim();
            const grp = await db.getGroupInfo(groupName);
            if (!grp) return sendError(`Groupe "${groupName}" inexistant`, action);
            if (!(await db.isGroupMember(currentUser, groupName))) return sendError(`Vous devez être membre de "${groupName}"`, action);
            const messages = await db.getGroupMessages(groupName);
            socket.emit('message', {
              type: 'group',
              action: 'msgs',
              group: groupName,
              messages,
              timestamp: new Date().toISOString()
            });
            break;
          }

          case 'states': {
            const groupName = (data.group || '').trim();
            const grp = await db.getGroupInfo(groupName);
            if (!grp) return sendError(`Groupe "${groupName}" inexistant`, action);
            if (!(await db.isGroupMember(currentUser, groupName))) return sendError(`Vous devez être membre de "${groupName}"`, action);
            const states = await db.getGroupEvents(groupName);
            socket.emit('message', {
              type: 'group',
              action: 'states',
              group: groupName,
              states,
              timestamp: new Date().toISOString()
            });
            break;
          }

          case 'leave': {
            const groupName = (data.group || '').trim();
            const res = await db.leaveGroup(currentUser, groupName);
            if (res.error) return sendError(res.error, action);
            socket.emit('message', {
              type: 'group',
              action: 'leave',
              group: groupName,
              msg: `Vous avez quitté "${groupName}"`,
              timestamp: new Date().toISOString()
            });
            res.members.forEach((m) => emitToUser(m, 'message', {
              type: 'group',
              action: 'group-member-left',
              group: groupName,
              sender: currentUser,
              msg: `${currentUser} a quitté "${groupName}"`
            }));
            break;
          }

          case 'kick': {
            const res = await db.kickUser(currentUser, (data.group || '').trim(), (data.dest || '').trim(), data.reason);
            if (res.error) return sendError(res.error, action);
            socket.emit('message', { type: 'group', action: 'kick', group: data.group, dest: data.dest, msg: `${data.dest} expulsé` });
            emitToUser(data.dest, 'message', { type: 'group', action: 'kicked', group: data.group, msg: `Vous avez été expulsé de "${data.group}" (${data.reason || ''})` });
            break;
          }

          case 'ban': {
            const res = await db.banUser(currentUser, (data.group || '').trim(), (data.dest || '').trim(), data.reason);
            if (res.error) return sendError(res.error, action);
            socket.emit('message', { type: 'group', action: 'ban', group: data.group, dest: data.dest, msg: `${data.dest} banni` });
            emitToUser(data.dest, 'message', { type: 'group', action: 'banned', group: data.group, msg: `Vous avez été banni de "${data.group}" (${data.reason || ''})` });
            break;
          }

          case 'unban': {
            const res = await db.unbanUser(currentUser, (data.group || '').trim(), (data.dest || '').trim());
            if (res.error) return sendError(res.error, action);
            socket.emit('message', { type: 'group', action: 'unban', group: data.group, dest: data.dest, msg: `${data.dest} débanni` });
            break;
          }

          // --- Gestion de session (TD6 Part I.4) ---
          case 'session-save': {
            const snapshot = await db.saveSession(currentUser);
            socket.emit('message', {
              type: 'session',
              action: 'session-save',
              snapshot,
              msg: `Session sauvegardée (${snapshot.messageCount} messages, ${snapshot.groups.length} groupes)`,
              timestamp: snapshot.savedAt
            });
            break;
          }

          case 'session-download': {
            const sessionData = await db.getUserSessionData(currentUser);
            socket.emit('message', {
              type: 'session',
              action: 'session-download',
              session: sessionData,
              msg: `Export de session prêt pour ${currentUser}`,
              timestamp: new Date().toISOString()
            });
            break;
          }

          case 'session-delete': {
            await db.deleteSession(currentUser);
            socket.emit('message', {
              type: 'session',
              action: 'session-delete',
              msg: `Session de ${currentUser} supprimée`,
              timestamp: new Date().toISOString()
            });
            break;
          }

          default:
            sendError(`Action non supportée: ${action}`, action);
        }
      } catch (err) {
        sendError(`Erreur serveur: ${err.message}`);
      }
    });

    socket.on('disconnect', () => {
      handleDisconnect(false).catch(() => {});
    });
  });

  return { httpServer, io, db, users };
}

if (require.main === module) {
  createWebSocketServer()
    .then(({ httpServer }) => {
      httpServer.listen(DEFAULT_PORT, () => {
        console.log(`Serveur TD6 (Socket.IO + Web UI + SQLite) sur http://localhost:${DEFAULT_PORT}`);
      });
    })
    .catch((err) => {
      console.error('Erreur démarrage serveur TD6:', err);
      process.exit(1);
    });
}

module.exports = { createWebSocketServer };
