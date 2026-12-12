// websocket/server/test/server.test.js
const { expect } = require('chai');
const http = require('http');
const ioClient = require('../../client/node_modules/socket.io-client');
const { createWebSocketServer } = require('../server');

function connectSocket(port) {
  return new Promise((resolve) => {
    const sock = ioClient.connect(`http://localhost:${port}`, { forceNew: true });
    const queue = [];
    const waiters = [];
    sock.on('message', (msg) => {
      if (waiters.length > 0) waiters.shift()(msg);
      else queue.push(msg);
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
    sock.on('connect', () => resolve(sock));
  });
}

describe('TD6 WebSocket + SQLite + Web UI Server', () => {
  let srv;
  let port;

  beforeEach(async () => {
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
    expect(invitation.type).to.equal('group-invitation');
    expect(invitation.invitation).to.equal(true);
    expect(invitation.group).to.equal('secret-team');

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
});
