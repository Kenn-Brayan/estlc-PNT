// websocket/server/handlers/messages.js
// Gère les messages privés, le broadcast et la liste des utilisateurs connectés.
// Utilise ctx.db, ctx.state (users/emitToUser/broadcast) ; appelé par server.js.
async function handleBroadcast(ctx, data) {
  const { socket, db, state } = ctx;
  const text = (data.msg ?? data.content ?? '').trim();
  if (!text) return ctx.sendError('Message vide', data.action);
  const saved = await db.saveMessage({ sender: ctx.getUser(), kind: 'broadcast', content: text });
  const payload = {
    type: 'message',
    action: 'server-broadcast',
    event: 'user.broadcast',
    sender: ctx.getUser(),
    msg: text,
    timestamp: saved.created_at
  };
  state.broadcastEncrypted(payload);
}

async function handleClientSend(ctx, data) {
  const { db, state } = ctx;
  const dest = (data.dest || data.recipient || '').trim();
  const text = (data.msg ?? data.content ?? '').trim();
  if (!dest || !text) return ctx.sendError('Destinataire et message requis', data.action);
  const saved = await db.saveMessage({ sender: ctx.getUser(), recipient: dest, kind: 'private', content: text });
  const payload = {
    type: 'private',
    action: 'server-send',
    event: 'user.private',
    sender: ctx.getUser(),
    dest,
    msg: text,
    timestamp: saved.created_at
  };
  state.emitToUser(dest, 'message', payload);
  if (dest !== ctx.getUser()) ctx.socket.emit('message', payload);
}

async function handleList(ctx, data) {
  const list = Array.from(ctx.state.users.keys());
  ctx.socket.emit('message', {
    type: 'user-list',
    action: 'server-list-response',
    event: 'user.list',
    sender: 'server',
    users: list,
    timestamp: new Date().toISOString()
  });
}

async function handle(ctx, action, data) {
  switch (action) {
    case 'broadcast':
    case 'client-broadcast':
      await handleBroadcast(ctx, data);
      return true;
    case 'client-send':
      await handleClientSend(ctx, data);
      return true;
    case 'list':
    case 'client-list':
    case 'client-list-clients':
      await handleList(ctx, data);
      return true;
    default:
      return false;
  }
}

module.exports = { handle };
