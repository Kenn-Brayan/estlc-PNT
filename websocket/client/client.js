// websocket/client/client.js
const socketio = require('socket.io-client');
const readline = require('readline');
const {
  ENCRYPTION_ON,
  createKeyPair,
  deriveAesKey,
  encryptPayload,
  decryptPayload
} = require('../server/crypto');

const args = process.argv.slice(2);
function getArg(flag, fallback) {
  const idx = args.indexOf(flag);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : fallback;
}

const HOST = getArg('--host', process.env.HOST || 'localhost');
const PORT = getArg('--port', process.env.PORT || '3636');
const URL = `http://${HOST}:${PORT}`;

const socket = socketio.connect(URL);
const rl = readline.createInterface(process.stdin, process.stdout);
const originalEmit = socket.emit.bind(socket);

let nickname = '';
let password = '';
const authMode = args.includes('--register') ? 'create' : 'login';
let aesKey = null;
let clientKeyPair = null;
let keyReady = false;
let isConnected = false;

socket.emit = (eventName, payload, ...rest) => {
  if (eventName === 'send' && ENCRYPTION_ON()) {
    if (!aesKey) {
      console.error('Échange de clés non terminé.');
      return socket;
    }
    return originalEmit(eventName, encryptPayload(aesKey, payload), ...rest);
  }
  return originalEmit(eventName, payload, ...rest);
};

function printHelp() {
  console.log('\nCommandes disponibles (TD6 Socket.IO):');
  console.log('  b;message                  | s;dest;message           | ls; | q;');
  console.log('  cg;groupe;[public|private] | j;groupe                 | bg;groupe;message');
  console.log('  invite;groupe;dest         | members;groupe           | messages;groupe');
  console.log('  groups;                    | leave;groupe             | states;groupe');
  console.log('  kick;groupe;dest;raison    | ban;groupe;dest;raison   | unban;groupe;dest');
  console.log('  save;                      | download;                | delsession;\n');
}

function handleLine(line) {
  const input = line.trim();
  if (!input) return rl.prompt(true);

  if (!isConnected) {
    console.log('Non connecté au serveur.');
    return;
  }

  if (input === 'q;' || input === 'q') {
    isConnected = false;
    socket.emit('send', { sender: nickname, action: 'client-quit' });
    return;
  }
  if (input === 'ls;' || input === 'ls') {
    socket.emit('send', { sender: nickname, action: 'client-list-clients' });
  } else if (input === 'groups;' || input === 'groups') {
    socket.emit('send', { sender: nickname, action: 'groups' });
  } else if (input === 'save;') {
    socket.emit('send', { sender: nickname, action: 'session-save' });
  } else if (input === 'download;') {
    socket.emit('send', { sender: nickname, action: 'session-download' });
  } else if (input === 'delsession;') {
    rl.question('Supprimer la session, vos groupes créés et leurs messages ? (o/N) ', (answer) => {
      if (answer.trim().toLowerCase() === 'o' || answer.trim().toLowerCase() === 'oui') {
        socket.emit('send', { sender: nickname, action: 'session-delete' });
      } else {
        console.log('Suppression annulée.');
      }
      rl.prompt(true);
    });
  } else if (input.startsWith('b;')) {
    socket.emit('send', { sender: nickname, msg: input.slice(2), action: 'client-broadcast' });
  } else if (input.startsWith('s;')) {
    const parts = input.split(';');
    if (parts.length >= 3) {
      socket.emit('send', { sender: nickname, dest: parts[1].trim(), msg: parts.slice(2).join(';'), action: 'client-send' });
    }
  } else if (input.startsWith('cg;')) {
    const parts = input.split(';');
    const group = (parts[1] || '').trim();
    const isPrivate = (parts[2] || '').trim().toLowerCase() === 'private';
    socket.emit('send', { sender: nickname, group, isPrivate, action: 'cgroupe' });
  } else if (input.startsWith('j;')) {
    socket.emit('send', { sender: nickname, group: input.slice(2).trim(), action: 'join' });
  } else if (input.startsWith('bg;')) {
    const parts = input.split(';');
    socket.emit('send', { sender: nickname, group: (parts[1] || '').trim(), msg: parts.slice(2).join(';'), action: 'gbroadcast' });
  } else if (input.startsWith('invite;')) {
    const parts = input.split(';');
    socket.emit('send', { sender: nickname, group: (parts[1] || '').trim(), dest: (parts[2] || '').trim(), action: 'invite' });
  } else if (input.startsWith('members;')) {
    socket.emit('send', { sender: nickname, group: input.slice(8).trim(), action: 'members' });
  } else if (input.startsWith('messages;')) {
    socket.emit('send', { sender: nickname, group: input.slice(9).trim(), action: 'msgs' });
  } else if (input.startsWith('states;')) {
    socket.emit('send', { sender: nickname, group: input.slice(7).trim(), action: 'states' });
  } else if (input.startsWith('leave;')) {
    socket.emit('send', { sender: nickname, group: input.slice(6).trim(), action: 'leave' });
  } else if (input.startsWith('kick;')) {
    const p = input.split(';');
    socket.emit('send', { sender: nickname, group: p[1], dest: p[2], reason: p.slice(3).join(';'), action: 'kick' });
  } else if (input.startsWith('ban;')) {
    const p = input.split(';');
    socket.emit('send', { sender: nickname, group: p[1], dest: p[2], reason: p.slice(3).join(';'), action: 'ban' });
  } else if (input.startsWith('unban;')) {
    const p = input.split(';');
    socket.emit('send', { sender: nickname, group: p[1], dest: p[2], action: 'unban' });
  } else {
    socket.emit('send', { sender: nickname, msg: input, action: 'client-broadcast' });
  }

  rl.prompt(true);
}

rl.on('line', handleLine);

socket.on('message', (data) => {
  if (ENCRYPTION_ON()) {
    try {
      data = decryptPayload(aesKey, data);
    } catch (error) {
      console.error('Message reçu illisible : échec du déchiffrement.');
      return;
    }
  }
  if (data.event === 'user.connected' || data.action === 'server-hello') {
    isConnected = true;
    console.log(data.msg);
    if (data.session && data.session.messages && data.session.messages.length > 0) {
      console.log(`[Session restaurée : ${data.session.messages.length} messages, ${data.session.groups.length} groupes]`);
    }
    printHelp();
  } else if (data.event === 'user.connectionFailed') {
    isConnected = false;
    console.log(data.msg);
  } else if (data.action === 'server-notify-join' || data.event === 'user.new') {
    console.log(`${data.user || data.sender} is connected.`);
  } else if (data.action === 'server-notify-leave' || data.event === 'user.quit') {
    console.log(`${data.user || data.sender} left the chat.`);
  } else if (data.action === 'server-list-response' || data.event === 'user.list') {
    (data.users || []).forEach((u) => console.log(u));
  } else if (data.action === 'server-broadcast' || data.event === 'user.broadcast') {
    console.log(`${data.sender}>${data.msg}`);
  } else if (data.action === 'server-send') {
    console.log(`[PRIVÉ] ${data.sender} -> ${data.dest}: ${data.msg}`);
  } else if (data.action === 'gbroadcast') {
    console.log(`[#${data.group}] ${data.sender}> ${data.msg}`);
  } else if (data.action === 'groups' && data.groups) {
    data.groups.forEach((g) => console.log(`- ${g.name} (${g.is_private ? 'privé' : 'public'}, ${g.memberCount} membres)`));
  } else if (data.action === 'members' && data.members) {
    console.log(`Membres #${data.group}: ${data.members.join(', ')}`);
  } else if (data.action === 'msgs' && data.messages) {
    data.messages.forEach((m) => console.log(`[${m.timestamp}] ${m.sender}: ${m.msg}`));
  } else if (data.action === 'states' && data.states) {
    data.states.forEach((s) => console.log(`[${s.timestamp}] ${s.event}: ${s.message}`));
  } else if (data.action === 'session-download' && data.session) {
    console.log(JSON.stringify(data.session, null, 2));
  } else if (data.action === 'server-quit') {
    console.log(data.msg);
    process.exit(0);
  } else {
    console.log(data.msg || data.message || JSON.stringify(data));
  }
  rl.prompt(true);
});

function main() {
  const cliName = getArg('--name', '');
  if (cliName) {
    nickname = cliName;
    askPasswordAndLogin();
  } else {
    rl.question('Nom d’utilisateur : ', (nameInput) => {
      nickname = nameInput.trim();
      askPasswordAndLogin();
    });
  }
}

function askPasswordAndLogin() {
  rl.question('Mot de passe : ', (input) => {
    password = input;
    if (keyReady) sendLogin();
    else console.log('Échange de clés en cours…');
  });
}

function sendLogin() {
  socket.emit('send', {
    sender: nickname,
    password,
    authMode,
    action: 'client-hello'
  });
  password = '';
}

socket.on('connect', () => {
  try {
    clientKeyPair = createKeyPair();
    socket.emit('key-exchange', { publicKey: clientKeyPair.publicKey });
  } catch (error) {
    console.error('Échec de l’échange de clés ECDH.');
  }
});

socket.on('key-exchange', ({ publicKey }) => {
  try {
    aesKey = ENCRYPTION_ON() ? deriveAesKey(clientKeyPair.ecdh, publicKey) : null;
    keyReady = true;
    if (nickname && password && !isConnected) sendLogin();
  } catch (error) {
    console.error('Échec de l’échange de clés ECDH.');
  }
});

socket.on('key-exchange-error', ({ msg }) => {
  keyReady = false;
  console.error(msg || 'Échange de clés refusé.');
});

main();
