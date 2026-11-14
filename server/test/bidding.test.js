import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import { Server } from 'socket.io';
import { io as clientIo } from 'socket.io-client';

const database = process.env.TEST_DATABASE_URL;
const safeTestDb = database && /(?:^|[\/_-])test(?:$|[\/_?=-])/i.test(new URL(database).pathname);
let pool, server, io, base, auctionId, sellerCookie, benCookie, caraCookie, sellerId;

async function request(path, method = 'GET', body, cookie) {
  const response = await fetch(`${base}/api${path}`, { method,
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  const data = response.status === 204 ? null : await response.json();
  return { status: response.status, data, cookie: response.headers.get('set-cookie')?.split(';')[0] };
}

async function createAuction(seconds = 3600) {
  const response = await request('/auctions', 'POST', {
    title: 'Test camera', description: 'Test item', imageUrl: 'https://example.com/camera.jpg',
    startingPrice: '10.00', minimumIncrement: '1.00', endsAt: new Date(Date.now() + seconds * 1000).toISOString()
  }, sellerCookie);
  assert.equal(response.status, 201);
  return response.data.id;
}

const bid = (id, amount, cookie, requestId = crypto.randomUUID()) => request(`/auctions/${id}/bids`, 'POST', { amount, requestId }, cookie);

before(async () => {
  if (!safeTestDb) return;
  process.env.DATABASE_URL = database;
  process.env.JWT_SECRET = 'integration-test-secret-at-least-24-characters';
  ({ pool } = await import('../src/db.js'));
  await pool.query(await readFile(new URL('../schema.sql', import.meta.url), 'utf8'));
  await pool.query('TRUNCATE bids, auctions, users RESTART IDENTITY CASCADE');
  const { createApp } = await import('../src/app.js');
  let app;
  server = http.createServer((req, res) => app(req, res)); io = new Server(server);
  app = createApp(io);
  io.on('connection', socket => socket.on('auction:join', (id, ack) => { socket.join(`auction:${id}`); ack?.(); }));
  await new Promise(resolve => server.listen(0, resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  const accounts = [
    ['Seller', 'seller@test.example'], ['Ben', 'ben@test.example'], ['Cara', 'cara@test.example']
  ];
  const cookies = [];
  for (const [name, email] of accounts) {
    const response = await request('/auth/register', 'POST', { name, email, password: 'Password123!' });
    assert.equal(response.status, 201);
    cookies.push(response.cookie);
    if (name === 'Seller') sellerId = response.data.user.id;
  }
  [sellerCookie, benCookie, caraCookie] = cookies;
  auctionId = await createAuction();
});

after(async () => {
  if (!safeTestDb) return;
  await new Promise(resolve => io.close(resolve));
  await new Promise(resolve => server.close(resolve));
  await pool.end();
});

test('requires a dedicated TEST_DATABASE_URL containing test in the database name', { skip: !!safeTestDb }, () => {
  assert.ok(true, 'Set TEST_DATABASE_URL to run PostgreSQL integration tests.');
});

test('first bid, minimum amount, seller restriction, duplicate request, and persistent history', { skip: !safeTestDb }, async () => {
  assert.equal((await bid(auctionId, '9.99', benCookie)).status, 409);
  assert.equal((await bid(auctionId, '10.00', sellerCookie)).status, 403);
  const requestId = crypto.randomUUID();
  assert.equal((await bid(auctionId, '10.00', benCookie, requestId)).status, 201);
  assert.equal((await bid(auctionId, '10.00', benCookie, requestId)).status, 409);
  assert.equal((await bid(auctionId, '10.50', caraCookie)).status, 409);
  const detail = await request(`/auctions/${auctionId}`);
  assert.equal(detail.data.auction.currentHighestBidCents, 1000);
  assert.equal(detail.data.auction.minimumNextBidCents, 1100);
  assert.equal(detail.data.bids.length, 1);
});

test('near-simultaneous bids serialize against the auction row', { skip: !safeTestDb }, async () => {
  const id = await createAuction();
  const [one, two] = await Promise.all([bid(id, '10.00', benCookie), bid(id, '10.00', caraCookie)]);
  assert.deepEqual([one.status, two.status].sort(), [201, 409]);
  const detail = await request(`/auctions/${id}`);
  assert.equal(detail.data.bids.length, 1);
  assert.equal(detail.data.auction.currentHighestBidCents, 1000);
  assert.equal((await bid(id, '11.00', caraCookie)).status, 201);
  const next = await request(`/auctions/${id}`);
  assert.deepEqual(next.data.bids.map(b => b.amountCents), [1100, 1000]);
});

test('late bid closes auction and preserves the highest bidder as winner', { skip: !safeTestDb }, async () => {
  const id = await createAuction();
  assert.equal((await bid(id, '10.00', benCookie)).status, 201);
  await pool.query("UPDATE auctions SET ends_at=clock_timestamp() - interval '1 second' WHERE id=$1", [id]);
  assert.equal((await bid(id, '11.00', caraCookie)).status, 410);
  const detail = await request(`/auctions/${id}`);
  assert.equal(detail.data.auction.status, 'closed');
  assert.equal(detail.data.auction.winnerName, 'Ben');
  assert.equal(detail.data.bids.length, 1);
  const empty = await createAuction();
  await pool.query("UPDATE auctions SET ends_at=clock_timestamp() - interval '1 second' WHERE id=$1", [empty]);
  const ended = await request(`/auctions/${empty}`);
  assert.equal(ended.data.auction.status, 'closed');
  assert.equal(ended.data.auction.winnerName, null);
});

test('two connected viewers receive a bid and reconnecting viewer reads saved state', { skip: !safeTestDb }, async () => {
  const id = await createAuction();
  const socketA = clientIo(base, { transports: ['websocket'] });
  const socketB = clientIo(base, { transports: ['websocket'] });
  const connected = socket => new Promise((resolve, reject) => {
    socket.once('connect', resolve); socket.once('connect_error', reject);
  });
  try {
    await Promise.all([connected(socketA), connected(socketB)]);
    await Promise.all([socketA, socketB].map(socket => new Promise(resolve => socket.emit('auction:join', id, resolve))));
    const events = [socketA, socketB].map(socket => new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Socket event timed out')), 3000);
      socket.once('bid:accepted', event => { clearTimeout(timeout); resolve(event); });
    }));
    assert.equal((await bid(id, '10.00', benCookie)).status, 201);
    const received = await Promise.all(events);
    assert.ok(received.every(event => event.currentHighestBidCents === 1000));
    socketB.disconnect();
    assert.equal((await bid(id, '11.00', caraCookie)).status, 201);
    socketB.connect();
    await connected(socketB);
    const latest = await request(`/auctions/${id}`);
    assert.equal(latest.data.auction.currentHighestBidCents, 1100);
    assert.equal(latest.data.bids.length, 2);
  } finally { socketA.disconnect(); socketB.disconnect(); }
});
