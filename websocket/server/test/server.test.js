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
    expect(html).to.include('logger.js');
  });

  it('enforces private group invitations, persists messages across reconnect, and manages sessions', async () => {
    const alice = await connectSocket(port);
    alice.emit('send', { sender: 'Alice', action: 'client-hello' });
    await alice.nextWhere((m) => m.action === 'server-hello');

    const bob = await connectSocket(port);
    bob.emit('send', { sender: 'Bob', action: 'client-hello' });
    await bob.nextWhere((m) => m.action === 'server-hello');

    // Private group: Bob cannot join without invitation
    alice.emit('send', { sender: 'Alice', group: 'secret-team', isPrivate: true, action: 'cgroupe' });
    await alice.nextWhere((m) => m.action === 'cgroupe');

    bob.emit('send', { sender: 'Bob', group: 'secret-team', action: 'join' });
    const denied = await bob.nextWhere((m) => m.type === 'error');
    expect(denied.msg).to.include('privé');

    // Alice invites Bob -> Bob can now join and receive group message
    alice.emit('send', { sender: 'Alice', group: 'secret-team', dest: 'Bob', action: 'invite' });
    await bob.nextWhere((m) => m.action === 'group-invited');

    bob.emit('send', { sender: 'Bob', group: 'secret-team', action: 'join' });
    await bob.nextWhere((m) => m.action === 'join');

    alice.emit('send', { sender: 'Alice', group: 'secret-team', msg: 'Hello privé!', action: 'gbroadcast' });
    const gmsg = await bob.nextWhere((m) => m.action === 'gbroadcast');
    expect(gmsg.msg).to.equal('Hello privé!');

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
  });
});
