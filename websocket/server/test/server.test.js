// websocket/server/test/server.test.js
// Tests mocha du serveur Socket.IO (auth, chiffrement, groupes, sessions, HTTP).
// Utilise server.js, crypto.js et le client socket.io-client.
const { expect } = require('chai');
const http = require('http');
const ioClient = require('../../client/node_modules/socket.io-client');
const { createWebSocketServer } = require('../server');
const {
  createKeyPair,
  deriveAesKey,
  encryptPayload,
  decryptPayload
} = require('../crypto');

const registeredUsers = new Set();

function connectSocket(port) {
  return new Promise((resolve, reject) => {
    const sock = ioClient.connect(`http://localhost:${port}`, { forceNew: true });
    const queue = [];
    const waiters = [];
    const rawMessages = [];
    const receivedMessages = [];
    const wireSent = [];
    let aesKey = null;
    let keyPair = null;
    let resolveReady;
    const ready = new Promise((r) => { resolveReady = r; });
    const originalEmit = sock.emit.bind(sock);
    sock.emitRaw = originalEmit;
    sock.emit = (event, payload, ...rest) => {
      if (event === 'send') {
        const request = { ...payload };
        if (request.action === 'client-hello') {
          request.password = `password-${request.sender}`;
          request.authMode = registeredUsers.has(request.sender) ? 'login' : 'create';
          registeredUsers.add(request.sender);
        }
        const wire = encryptPayload(aesKey, request);
        wireSent.push(wire);
        return originalEmit(event, wire, ...rest);
      }
      return originalEmit(event, payload, ...rest);
    };
    sock.on('message', async (wire) => {
      rawMessages.push(wire);
      let msg;
      try {
        msg = decryptPayload(aesKey, wire);
      } catch (error) {
        reject(error);
        return;
      }
      receivedMessages.push(msg);
      if (waiters.length > 0) waiters.shift()(msg);
      else queue.push(msg);
    });
    sock.on('key-exchange', ({ publicKey }) => {
      try {
        aesKey = deriveAesKey(keyPair.ecdh, publicKey);
        sock.aesKey = aesKey;
        sock.clientPublicKey = keyPair.publicKey;
        sock.rawMessages = rawMessages;
        sock.receivedMessages = receivedMessages;
        sock.wireSent = wireSent;
        resolveReady(sock);
      } catch (error) {
        reject(error);
      }
    });
    sock.nextWhere = async (pred, timeoutMs = 2000) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const idx = queue.findIndex(pred);
        if (idx !== -1) return queue.splice(idx, 1)[0];
        const msg = await Promise.race([
          new Promise((r) => waiters.push(r)),
          new Promise((_, rej) => setTimeout(() => rej(new Error('Timeout')), Math.max(10, deadline - Date.now())))
        ]);
        if (pred(msg)) return msg;
        queue.push(msg);
      }
      throw new Error('Condition not met');
    };
    sock.on('connect', () => {
      keyPair = createKeyPair();
      sock.emit('key-exchange', { publicKey: keyPair.publicKey });
    });
    ready.then(resolve, reject);
  });
}

describe('TD6 WebSocket + SQLite + Web UI Server', () => {
  let srv;
  let port;

  beforeEach(async () => {
    registeredUsers.clear();
    process.env.ENCRYPTION = 'on';
    srv = await createWebSocketServer({ dbPath: ':memory:' });
    await new Promise((resolve) => srv.httpServer.listen(0, '127.0.0.1', () => {
      port = srv.httpServer.address().port;
      resolve();
    }));
  });

  afterEach(async () => {
    srv.io.close();
    await new Promise((resolve) => srv.httpServer.close(() => resolve()));
    await srv.db.close();
  });

  it('exchanges matching ECDH keys and sends message content encrypted on the wire', async function () {
    const alice = await connectSocket(port);
    alice.emit('send', { sender: 'CryptoAlice', action: 'client-hello' });
    await alice.nextWhere((message) => message.action === 'server-hello');
    expect(srv.socketKeys.get(srv.users.get('CryptoAlice')).equals(alice.aesKey)).to.equal(true);

    const bob = await connectSocket(port);
    bob.emit('send', { sender: 'CryptoBob', action: 'client-hello' });
    await bob.nextWhere((message) => message.action === 'server-hello');
    expect(srv.socketKeys.get(srv.users.get('CryptoBob')).equals(bob.aesKey)).to.equal(true);
    expect(alice.aesKey.equals(bob.aesKey)).to.equal(false);

    await alice.nextWhere((message) => message.action === 'server-notify-join');
    alice.emit('send', { sender: 'CryptoAlice', msg: 'WIRE_SECRET_482', action: 'client-broadcast' });
    await bob.nextWhere((message) => message.action === 'server-broadcast');
    await alice.nextWhere((message) => message.action === 'server-broadcast');
    const wire = alice.wireSent.find((message) => message.msg && typeof message.msg === 'object');
    expect(wire.msg).to.have.keys(['iv', 'data']);
    expect(JSON.stringify(wire)).to.not.include('WIRE_SECRET_482');
    expect(alice.receivedMessages.some((message) => message.msg === 'WIRE_SECRET_482')).to.equal(true);
    alice.close();
    bob.close();
  });

  it('rejects an incorrect password without disconnecting the socket', async function () {
    const creator = await connectSocket(port);
    creator.emit('send', { sender: 'PasswordUser', action: 'client-hello' });
    await creator.nextWhere((message) => message.action === 'server-hello');
    creator.close();

    const attempt = await connectSocket(port);
    attempt.emitRaw('send', encryptPayload(attempt.aesKey, {
      sender: 'PasswordUser',
      password: 'wrong-password',
      authMode: 'login',
      action: 'client-hello'
    }));
    const rejected = await attempt.nextWhere((message) => message.action === 'user.connectionFailed');
    expect(rejected.msg).to.equal('Mot de passe incorrect');
    expect(attempt.connected).to.equal(true);
    attempt.emitRaw('send', encryptPayload(attempt.aesKey, {
      sender: 'PasswordUser',
      password: 'another-password',
      authMode: 'create',
      action: 'client-hello'
    }));
    const duplicate = await attempt.nextWhere((message) => message.action === 'user.connectionFailed');
    expect(duplicate.msg).to.equal('Nom déjà pris');
    attempt.close();
  });

  it('rejects unencrypted sensitive content without dropping the connection', async function () {
    const client = await connectSocket(port);
    client.emit('send', { sender: 'RejectCleartext', action: 'client-hello' });
    await client.nextWhere((message) => message.action === 'server-hello');
    client.emitRaw('send', {
      sender: 'RejectCleartext',
      msg: 'not encrypted',
      action: 'client-broadcast'
    });
    const rejected = await client.nextWhere((message) => message.action === 'client-broadcast');
    expect(rejected.msg).to.equal('Contenu sensible non chiffré');
    expect(client.connected).to.equal(true);
    client.emitRaw('send', {
      sender: 'RejectCleartext',
      msg: { iv: Buffer.alloc(16).toString('base64'), data: Buffer.from('tampered').toString('base64') },
      action: 'client-broadcast'
    });
    const tampered = await client.nextWhere((message) => message.action === 'client-broadcast');
    expect(tampered.msg).to.equal('Déchiffrement échoué');
    expect(client.connected).to.equal(true);
    client.close();
  });

  it('never writes a plaintext password to DEBUG logs', async function () {
    process.env.DEBUG = 'true';
    const logs = [];
    const originalLog = console.log;
    console.log = (...parts) => logs.push(parts.join(' '));
    try {
      const client = await connectSocket(port);
      client.emit('send', { sender: 'LogCheck', action: 'client-hello' });
      await client.nextWhere((message) => message.action === 'server-hello');
      expect(logs.join('\n')).to.not.include('password-LogCheck');
      client.close();
    } finally {
      console.log = originalLog;
      delete process.env.DEBUG;
    }
  });

  it('supports plaintext mode when ENCRYPTION=off', async function () {
    process.env.ENCRYPTION = 'off';
    const client = await connectSocket(port);
    client.emit('send', { sender: 'PlaintextUser', action: 'client-hello' });
    await client.nextWhere((message) => message.action === 'server-hello');
    client.emit('send', { sender: 'PlaintextUser', msg: 'VISIBLE_IN_OFF_MODE', action: 'client-broadcast' });
    await client.nextWhere((message) => message.action === 'server-broadcast');
    const wire = client.wireSent.find((message) => message.msg === 'VISIBLE_IN_OFF_MODE');
    expect(wire).to.exist;
    client.close();
  });

  it('never stores a plaintext password in SQLite', async function () {
    const username = 'PlaintextStorageCheck';
    const plaintextPassword = `password-${username}`;
    const client = await connectSocket(port);
    client.emit('send', { sender: username, action: 'client-hello' });
    await client.nextWhere((message) => message.action === 'server-hello');

    const userRow = await srv.db.get('SELECT * FROM users WHERE username = ?', [username]);
    expect(userRow.password_hash).to.match(/^\$2b\$/);
    expect(Object.values(userRow)).to.not.include(plaintextPassword);
    expect(await srv.db.get('SELECT username FROM users WHERE password_hash = ?', [plaintextPassword])).to.equal(null);
    client.close();
  });

  it('stores password hashes only and deletes groups with their messages on session removal', async function () {
    const user = await connectSocket(port);
    user.emit('send', { sender: 'DeleteUser', action: 'client-hello' });
    await user.nextWhere((message) => message.action === 'server-hello');
    const account = await srv.db.getAuthUser('DeleteUser');
    expect(account.password_hash).to.match(/^\$2b\$/);
    expect(account.password_hash).to.not.equal('password-DeleteUser');

    await srv.db.createGroup('DeleteUser', 'delete-owned-group', true);
    await srv.db.saveMessage({
      sender: 'DeleteUser',
      groupName: 'delete-owned-group',
      kind: 'group',
      content: 'Delete this group message'
    });
    await srv.db.deleteSession('DeleteUser');
    expect(await srv.db.get('SELECT name FROM groups WHERE name = ?', ['delete-owned-group'])).to.equal(null);
    expect(await srv.db.get('SELECT id FROM messages WHERE group_name = ?', ['delete-owned-group'])).to.equal(null);
    user.close();
  });

  it('serves the Web UI HTML on HTTP GET /', async () => {
    const html = await new Promise((resolve, reject) => {
      http.get(`http://127.0.0.1:${port}/`, (res) => {
        expect(res.statusCode).to.equal(200);
        let data = '';
        res.on('data', (c) => { data += c; });
        res.on('end', () => resolve(data));
      }).on('error', reject);
    });
    expect(html).to.include('OSI Tchat Web');
    expect(html).to.include('PNT Chat');
    expect(html).to.include('broadcast-mode');
    expect(html).to.include('group-create-modal');
    expect(html).to.include('logger.js');
  });

  it('enforces private group invitations, persists messages across reconnect, and manages sessions', async function () {
    this.timeout(10000);
    const alice = await connectSocket(port);
    alice.emit('send', { sender: 'Alice', action: 'client-hello' });
    await alice.nextWhere((m) => m.action === 'server-hello');

    const bob = await connectSocket(port);
    bob.emit('send', { sender: 'Bob', action: 'client-hello' });
    await bob.nextWhere((m) => m.action === 'server-hello');

    const charlie = await connectSocket(port);
    charlie.emit('send', { sender: 'Charlie', action: 'client-hello' });
    await charlie.nextWhere((m) => m.action === 'server-hello');

    // Private messages are delivered only to sender and recipient, never to a third user.
    alice.emit('send', { sender: 'Alice', dest: 'Bob', msg: 'Private only', action: 'client-send' });
    const privateForBob = await bob.nextWhere((m) => m.action === 'server-send' && m.msg === 'Private only');
    const privateForAlice = await alice.nextWhere((m) => m.action === 'server-send' && m.msg === 'Private only');
    expect(privateForBob.dest).to.equal('Bob');
    expect(privateForAlice.dest).to.equal('Bob');
    const leakedToCharlie = await new Promise((resolve) => {
      const listener = (message) => {
        if (message.action === 'server-send' && message.msg === 'Private only') {
          clearTimeout(timer);
          charlie.off('message', listener);
          resolve(true);
        }
      };
      const timer = setTimeout(() => {
        charlie.off('message', listener);
        resolve(false);
      }, 250);
      charlie.on('message', listener);
    });
    expect(leakedToCharlie).to.equal(false);

    // Private group: Bob cannot join without invitation
    alice.emit('send', { sender: 'Alice', group: 'secret-team', isPrivate: true, action: 'cgroupe' });
    await alice.nextWhere((m) => m.action === 'cgroupe');

    charlie.emit('send', { sender: 'Charlie', action: 'groups' });
    const charlieGroups = await charlie.nextWhere((m) => m.action === 'groups');
    expect(charlieGroups.groups.map((g) => g.name)).to.not.include('secret-team');

    bob.emit('send', { sender: 'Bob', group: 'secret-team', action: 'join' });
    const denied = await bob.nextWhere((m) => m.type === 'error');
    expect(denied.msg).to.include('privé');

    // Alice invites Bob -> Bob can now join and receive group message
    alice.emit('send', { sender: 'Alice', group: 'secret-team', dest: 'Bob', action: 'invite' });
    const invitation = await bob.nextWhere((m) => m.action === 'group-invited');
    expect(invitation.type).to.equal('private');
    expect(invitation.invitation).to.equal(true);
    expect(invitation.group).to.equal('secret-team');
    const invitationLeaked = await new Promise((resolve) => {
      const timer = setTimeout(() => {
        charlie.off('message', listener);
        resolve(false);
      }, 150);
      const listener = (message) => {
        if (message.action === 'group-invited' && message.group === 'secret-team') {
          clearTimeout(timer);
          charlie.off('message', listener);
          resolve(true);
        }
      };
      charlie.on('message', listener);
    });
    expect(invitationLeaked).to.equal(false);

    bob.emit('send', { sender: 'Bob', group: 'secret-team', msg: 'not yet accepted', action: 'gbroadcast' });
    const preAcceptanceMessage = await bob.nextWhere((m) => m.type === 'error');
    expect(preAcceptanceMessage.msg).to.include('membre');

    bob.emit('send', { sender: 'Bob', group: 'secret-team', action: 'join' });
    await bob.nextWhere((m) => m.action === 'join');

    alice.emit('send', { sender: 'Alice', group: 'secret-team', msg: 'Hello privé!', action: 'gbroadcast' });
    const gmsg = await bob.nextWhere((m) => m.action === 'gbroadcast');
    expect(gmsg.msg).to.equal('Hello privé!');

    // Invitation refusal removes the pending invitation and does not add Charlie
    alice.emit('send', { sender: 'Alice', group: 'secret-team', dest: 'Charlie', action: 'invite' });
    await charlie.nextWhere((m) => m.action === 'group-invited');
    charlie.emit('send', { sender: 'Charlie', group: 'secret-team', action: 'decline-invite' });
    await charlie.nextWhere((m) => m.action === 'invitation-declined');
    await alice.nextWhere((m) => m.action === 'invitation-declined');
    charlie.emit('send', { sender: 'Charlie', group: 'secret-team', action: 'join' });
    const declinedJoin = await charlie.nextWhere((m) => m.type === 'error');
    expect(declinedJoin.msg).to.include('privé');
    charlie.emit('send', { sender: 'Charlie', group: 'secret-team', action: 'msgs' });
    const hiddenHistory = await charlie.nextWhere((m) => m.type === 'error');
    expect(hiddenHistory.msg).to.include('membre');

    // Save & download session
    bob.emit('send', { sender: 'Bob', action: 'session-save' });
    const saved = await bob.nextWhere((m) => m.action === 'session-save');
    expect(saved.snapshot.messageCount).to.be.at.least(1);

    bob.emit('send', { sender: 'Bob', action: 'session-download' });
    const dl = await bob.nextWhere((m) => m.action === 'session-download');
    expect(dl.session.groups.map((g) => g.name)).to.include('secret-team');

    // Bob quits and reconnects -> session restored from SQLite
    bob.emit('send', { sender: 'Bob', action: 'client-quit' });
    await bob.nextWhere((m) => m.action === 'server-quit');
    bob.close();

    const bob2 = await connectSocket(port);
    bob2.emit('send', { sender: 'Bob', action: 'client-hello' });
    const restored = await bob2.nextWhere((m) => m.action === 'server-hello');
    expect(restored.session.messages.map((m) => m.content)).to.include('Hello privé!');
    expect(restored.session.groups.map((g) => g.name)).to.include('secret-team');

    // Delete session
    bob2.emit('send', { sender: 'Bob', action: 'session-delete' });
    const del = await bob2.nextWhere((m) => m.action === 'session-delete');
    expect(del.msg).to.include('supprimée');

    alice.close();
    bob2.close();
    charlie.close();
  });

  it('supports public groups and owner moderation rules', async function () {
    this.timeout(10000);
    const owner = await connectSocket(port);
    owner.emit('send', { sender: 'Owner', action: 'client-hello' });
    await owner.nextWhere((m) => m.action === 'server-hello');

    const member = await connectSocket(port);
    member.emit('send', { sender: 'Member', action: 'client-hello' });
    await member.nextWhere((m) => m.action === 'server-hello');

    owner.emit('send', { sender: 'Owner', group: 'public-team', isPrivate: false, action: 'cgroupe' });
    await owner.nextWhere((m) => m.action === 'cgroupe');

    member.emit('send', { sender: 'Member', action: 'groups' });
    const visible = await member.nextWhere((m) => m.action === 'groups');
    expect(visible.groups.map((g) => g.name)).to.include('public-team');

    member.emit('send', { sender: 'Member', group: 'public-team', action: 'join' });
    await member.nextWhere((m) => m.action === 'join');

    owner.emit('send', { sender: 'Owner', group: 'public-team', dest: 'Member', reason: 'test kick', action: 'kick' });
    await owner.nextWhere((m) => m.action === 'kick');
    await member.nextWhere((m) => m.action === 'kicked');

    member.emit('send', { sender: 'Member', group: 'public-team', msg: 'must fail', action: 'gbroadcast' });
    const notMember = await member.nextWhere((m) => m.type === 'error');
    expect(notMember.msg).to.include('membre');

    owner.emit('send', { sender: 'Owner', group: 'public-team', dest: 'Member', reason: 'test ban', action: 'ban' });
    await owner.nextWhere((m) => m.action === 'ban');
    await member.nextWhere((m) => m.action === 'banned');

    member.emit('send', { sender: 'Member', group: 'public-team', action: 'join' });
    const banned = await member.nextWhere((m) => m.type === 'error');
    expect(banned.msg).to.include('banni');

    owner.emit('send', { sender: 'Owner', group: 'public-team', dest: 'Member', action: 'unban' });
    await owner.nextWhere((m) => m.action === 'unban');
    member.emit('send', { sender: 'Member', group: 'public-team', action: 'join' });
    await member.nextWhere((m) => m.action === 'join');

    owner.close();
    member.close();
  });

  it('hides broadcast history sent before account creation but keeps later ones', async function () {
    const alice = await connectSocket(port);
    alice.emit('send', { sender: 'HistAlice', action: 'client-hello' });
    await alice.nextWhere((m) => m.action === 'server-hello');

    alice.emit('send', { sender: 'HistAlice', msg: 'OLD_BROADCAST', action: 'client-broadcast' });
    await alice.nextWhere((m) => m.action === 'server-broadcast');
    await srv.db.run("UPDATE messages SET created_at = '2000-01-01T00:00:00.000Z' WHERE content = 'OLD_BROADCAST'");

    // Bob's account is created after OLD_BROADCAST was sent: he must not see it.
    const bob = await connectSocket(port);
    bob.emit('send', { sender: 'HistBob', action: 'client-hello' });
    const restored = await bob.nextWhere((m) => m.action === 'server-hello');
    expect(restored.session.messages.map((m) => m.content)).to.not.include('OLD_BROADCAST');

    // A broadcast sent after Bob's account exists is part of his restored history.
    alice.emit('send', { sender: 'HistAlice', msg: 'NEW_BROADCAST', action: 'client-broadcast' });
    await alice.nextWhere((m) => m.action === 'server-broadcast');
    await bob.nextWhere((m) => m.action === 'server-broadcast');
    bob.close();

    const bob2 = await connectSocket(port);
    bob2.emit('send', { sender: 'HistBob', action: 'client-hello' });
    const restored2 = await bob2.nextWhere((m) => m.action === 'server-hello');
    const contents = restored2.session.messages.map((m) => m.content);
    expect(contents).to.include('NEW_BROADCAST');
    expect(contents).to.not.include('OLD_BROADCAST');

    alice.close();
    bob2.close();
  });

  it('restores broadcasts sent while a user was offline', async function () {
    const alice = await connectSocket(port);
    alice.emit('send', { sender: 'OffAlice', action: 'client-hello' });
    await alice.nextWhere((m) => m.action === 'server-hello');

    const bob = await connectSocket(port);
    bob.emit('send', { sender: 'OffBob', action: 'client-hello' });
    await bob.nextWhere((m) => m.action === 'server-hello');

    bob.emit('send', { sender: 'OffBob', action: 'client-quit' });
    await bob.nextWhere((m) => m.action === 'server-quit');
    bob.close();

    alice.emit('send', { sender: 'OffAlice', msg: 'WHILE_OFFLINE', action: 'client-broadcast' });
    await alice.nextWhere((m) => m.action === 'server-broadcast');

    const bob2 = await connectSocket(port);
    bob2.emit('send', { sender: 'OffBob', action: 'client-hello' });
    const restored = await bob2.nextWhere((m) => m.action === 'server-hello');
    expect(restored.session.messages.map((m) => m.content)).to.include('WHILE_OFFLINE');

    alice.close();
    bob2.close();
  });

  it('restores only group messages sent after joining, including while offline', async function () {
    const owner = await connectSocket(port);
    owner.emit('send', { sender: 'GOwner', action: 'client-hello' });
    await owner.nextWhere((m) => m.action === 'server-hello');

    owner.emit('send', { sender: 'GOwner', group: 'hist-group', isPrivate: false, action: 'cgroupe' });
    await owner.nextWhere((m) => m.action === 'cgroupe');
    owner.emit('send', { sender: 'GOwner', group: 'hist-group', msg: 'BEFORE_MEMBER_JOIN', action: 'gbroadcast' });
    await owner.nextWhere((m) => m.action === 'gbroadcast');

    const member = await connectSocket(port);
    member.emit('send', { sender: 'GMember', action: 'client-hello' });
    await member.nextWhere((m) => m.action === 'server-hello');
    member.emit('send', { sender: 'GMember', group: 'hist-group', action: 'join' });
    const joined = await member.nextWhere((m) => m.action === 'join');
    expect(joined.messages.map((m) => m.msg)).to.not.include('BEFORE_MEMBER_JOIN');

    // Member goes offline; the owner keeps posting to the group.
    member.emit('send', { sender: 'GMember', action: 'client-quit' });
    await member.nextWhere((m) => m.action === 'server-quit');
    member.close();

    owner.emit('send', { sender: 'GOwner', group: 'hist-group', msg: 'WHILE_MEMBER_OFFLINE', action: 'gbroadcast' });
    await owner.nextWhere((m) => m.action === 'gbroadcast');

    const member2 = await connectSocket(port);
    member2.emit('send', { sender: 'GMember', action: 'client-hello' });
    const restored = await member2.nextWhere((m) => m.action === 'server-hello');
    const contents = restored.session.messages.map((m) => m.content);
    expect(contents).to.include('WHILE_MEMBER_OFFLINE');
    expect(contents).to.not.include('BEFORE_MEMBER_JOIN');

    owner.close();
    member2.close();
  });

  it('stops delivering group messages after a member is kicked', async function () {
    const owner = await connectSocket(port);
    owner.emit('send', { sender: 'KickOwner', action: 'client-hello' });
    await owner.nextWhere((m) => m.action === 'server-hello');

    const member = await connectSocket(port);
    member.emit('send', { sender: 'KickMember', action: 'client-hello' });
    await member.nextWhere((m) => m.action === 'server-hello');

    owner.emit('send', { sender: 'KickOwner', group: 'kick-group', isPrivate: false, action: 'cgroupe' });
    await owner.nextWhere((m) => m.action === 'cgroupe');
    member.emit('send', { sender: 'KickMember', group: 'kick-group', action: 'join' });
    await member.nextWhere((m) => m.action === 'join');

    owner.emit('send', { sender: 'KickOwner', group: 'kick-group', dest: 'KickMember', reason: 'test', action: 'kick' });
    await owner.nextWhere((m) => m.action === 'kick');
    await member.nextWhere((m) => m.action === 'kicked');

    owner.emit('send', { sender: 'KickOwner', group: 'kick-group', msg: 'AFTER_KICK', action: 'gbroadcast' });
    await owner.nextWhere((m) => m.action === 'gbroadcast');
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(member.receivedMessages.some((m) => m.action === 'gbroadcast' && m.msg === 'AFTER_KICK')).to.equal(false);

    member.close();
    const member2 = await connectSocket(port);
    member2.emit('send', { sender: 'KickMember', action: 'client-hello' });
    const restored = await member2.nextWhere((m) => m.action === 'server-hello');
    expect(restored.session.messages.map((m) => m.content)).to.not.include('AFTER_KICK');

    owner.close();
    member2.close();
  });
});
