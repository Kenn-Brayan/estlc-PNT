// websocket/server/handlers/auth.js
// Gère l'authentification (création/connexion), la notification de présence et la déconnexion.
// Utilise ctx.db, ctx.state (users/broadcast), bcrypt ; appelé par server.js.
const bcrypt = require('bcrypt');

async function handleHello(ctx, data) {
  const { socket, db, state } = ctx;
  const username = (data.sender || data.username || '').trim();
  if (!username) return ctx.sendError('Nom utilisateur requis', 'client-hello');
  const password = typeof data.password === 'string' ? data.password : '';
  const authMode = data.authMode === 'create' ? 'create' : 'login';

  if (!password) return ctx.sendError('Mot de passe requis', 'client-hello');

  if (authMode === 'create') {
    const passwordHash = await bcrypt.hash(password, 12);
    const registered = await db.registerUser(username, passwordHash);
    if (registered.error) {
      ctx.sendError(registered.error, 'user.connectionFailed');
      return;
    }
  } else {
    const verified = await db.verifyAndTouchUser(username, password);
    if (verified.error) {
      ctx.sendError(verified.error, 'user.connectionFailed');
      return;
    }
  }

  if (state.users.has(username) && state.users.get(username) !== socket.id) {
    socket.emit('message', {
      type: 'error',
      action: 'user.connectionFailed',
      event: 'user.connectionFailed',
      sender: 'server',
      msg: `Connexion refusée : le pseudo "${username}" est déjà connecté.`
    });
    return;
  }

  ctx.setUser(username);
  state.users.set(username, socket.id);
  await db.upsertUser(username);
  const session = await db.getUserSessionData(username);
  const visibleGroups = await db.listVisibleGroups(username);
  const onlineUsers = Array.from(state.users.keys());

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

  state.broadcastEncrypted({
    type: 'notification',
    action: 'server-notify-join',
    event: 'user.new',
    sender: username,
    user: username,
    users: onlineUsers,
    msg: `${username} joined the chat`,
    timestamp: new Date().toISOString()
  }, socket.id);
}

async function handleDisconnect(ctx, explicitQuit = false) {
  const { socket, state } = ctx;
  const username = ctx.getUser() || state.findUsernameBySocketId(socket.id);
  if (!username) return;
  ctx.setUser(null);
  state.users.delete(username);
  const onlineUsers = Array.from(state.users.keys());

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

  state.broadcastEncrypted({
    type: 'notification',
    action: 'server-notify-leave',
    event: 'user.quit',
    sender: username,
    user: username,
    users: onlineUsers,
    msg: `${username} left the chat`,
    timestamp: new Date().toISOString()
  }, socket.id);

  if (explicitQuit) socket.disconnect(true);
}

async function handle(ctx, action, data) {
  if (action === 'connection' || action === 'client-hello') {
    await handleHello(ctx, data);
    return true;
  }
  if (action === 'quit' || action === 'client-quit') {
    await handleDisconnect(ctx, true);
    return true;
  }
  return false;
}

function onDisconnect(ctx) {
  return handleDisconnect(ctx, false);
}

module.exports = { handle, onDisconnect };
