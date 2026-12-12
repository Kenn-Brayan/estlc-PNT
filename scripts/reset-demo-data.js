// Réinitialise la base locale pour une démonstration propre de PNT Chat.
const ChatDB = require('../websocket/server/db');

async function main() {
  const db = new ChatDB();
  await db.init();

  for (const table of ['messages', 'groups', 'group_members', 'group_invitations', 'group_banned', 'group_events', 'sessions', 'users']) {
    await db.run(`DELETE FROM ${table}`);
  }

  for (const username of ['Alice', 'Brian', 'Michel']) {
    await db.upsertUser(username);
  }

  await db.close();
  console.log('Base réinitialisée. Utilisateurs de démonstration : Alice, Brian, Michel.');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
