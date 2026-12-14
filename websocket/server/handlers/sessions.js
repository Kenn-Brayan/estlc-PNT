// websocket/server/handlers/sessions.js
// Gère la sauvegarde, l'export et la suppression des sessions utilisateur (TD6 I.4).
// Utilise ctx.db ; appelé par server.js.
async function handle(ctx, action, data) {
  const { socket, db } = ctx;
  const currentUser = ctx.getUser();

  switch (action) {
    case 'session-save': {
      const snapshot = await db.saveSession(currentUser);
      socket.emit('message', {
        type: 'session',
        action: 'session-save',
        snapshot,
        msg: `Session sauvegardée (${snapshot.messageCount} messages, ${snapshot.groups.length} groupes)`,
        timestamp: snapshot.savedAt
      });
      return true;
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
      return true;
    }

    case 'session-delete': {
      await db.deleteSession(currentUser);
      socket.emit('message', {
        type: 'session',
        action: 'session-delete',
        msg: `Session de ${currentUser} supprimée`,
        timestamp: new Date().toISOString()
      });
      return true;
    }

    default:
      return false;
  }
}

module.exports = { handle };
