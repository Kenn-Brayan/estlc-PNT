// websocket/server/state.js
// État partagé des connexions : utilisateurs en ligne et diffusion de messages.
// Utilisé par server.js et les handlers (auth, messages, groupes, sessions).
function createState(io) {
  const users = new Map(); // username -> socket.id
  const socketKeys = new Map(); // socket.id -> clé AES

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

  function broadcastEncrypted(payload, excludedSocketId = null) {
    Object.values(io.sockets.connected).forEach((sock) => {
      if (sock.id !== excludedSocketId) sock.emit('message', payload);
    });
  }

  return { users, socketKeys, emitToUser, findUsernameBySocketId, broadcastEncrypted };
}

module.exports = { createState };
