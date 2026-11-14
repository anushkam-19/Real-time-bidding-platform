import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { Server } from 'socket.io';
import { io as clientIo } from 'socket.io-client';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';

test('HTTP health and Socket.IO room connection work together', async () => {
  let app;
  const server = http.createServer((req, res) => app(req, res));
  const io = new Server(server);
  app = createApp(io);
  io.on('connection', socket => socket.on('auction:join', (id, acknowledge) => {
    socket.join(`auction:${id}`);
    acknowledge?.();
  }));
  await new Promise(resolve => server.listen(0, resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const socket = clientIo(base, { transports: ['websocket'] });
  try {
    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { ok: true });
    await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('connect_error', reject); });
    await new Promise(resolve => socket.emit('auction:join', '123', resolve));
    assert.equal(io.sockets.adapter.rooms.get('auction:123')?.size, 1);
  } finally {
    socket.disconnect();
    await new Promise(resolve => io.close(resolve));
    await new Promise(resolve => server.close(resolve));
    await pool.end();
  }
});
