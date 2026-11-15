import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, mkdir, rm } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { Server } from 'socket.io';
import { io as clientIo } from 'socket.io-client';
import sharp from 'sharp';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { LEGAL_VERSION } from '../src/legal.js';

const database = process.env.TEST_DATABASE_URL;
const safeTestDb = database && /(?:^|[\/_-])test(?:$|[\/_?=-])/i.test(new URL(database).pathname);
let pool, server, io, base, auctionId, sellerCookie, benCookie, caraCookie, sellerId, uploadDir;

async function request(path, method = 'GET', body, cookie) {
  const response = await fetch(`${base}/api${path}`, { method,
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  const data = response.status === 204 ? null : await response.json();
  return { status: response.status, data, cookie: response.headers.get('set-cookie')?.split(';')[0] };
}

async function createAuction(seconds = 3600) {
  const response = await request('/auctions', 'POST', {
    title: 'Test camera', description: 'Test item', imageUrl: '/demo-camera.svg',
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
  const localRoot = path.resolve(import.meta.dirname, '../../.local-postgres');
  await mkdir(localRoot, { recursive: true });
  uploadDir = await mkdtemp(path.join(localRoot, 'test-uploads-'));
  process.env.UPLOAD_DIR = uploadDir;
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
  const missingAgreement = await request('/auth/register', 'POST', { name: 'No agreement', email: 'no-agreement@test.example', password: 'Password123!' });
  assert.equal(missingAgreement.status, 400);
  const cookies = [];
  for (const [name, email] of accounts) {
    const response = await request('/auth/register', 'POST', { name, email, password: 'Password123!',
      acceptedLegalVersion: LEGAL_VERSION, ageConfirmed: true });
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
  if (!uploadDir.startsWith(path.resolve(import.meta.dirname, '../../.local-postgres') + path.sep)) throw new Error('Unsafe test upload path.');
  await rm(uploadDir, { recursive: true, force: true });
});

if (!safeTestDb) test('requires a dedicated TEST_DATABASE_URL containing test in the database name', () => {
  assert.ok(true, 'Set TEST_DATABASE_URL to run PostgreSQL integration tests.');
});

test('first bid, minimum amount, seller restriction, duplicate request, and persistent history', { skip: !safeTestDb }, async () => {
  assert.equal((await request('/ready')).status, 200);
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

test('image uploads validate file bytes and are served from this origin', { skip: !safeTestDb }, async () => {
  const png = await sharp({ create: { width: 2, height: 2, channels: 3, background: '#3b5a42' } }).png().toBuffer();
  const response = await fetch(`${base}/api/images`, { method: 'POST', headers: { cookie: sellerCookie, 'content-type': 'image/png' }, body: png });
  assert.equal(response.status, 201);
  const { imageUrl } = await response.json();
  const copied = await request('/auctions', 'POST', {
    title: 'Copied image', description: 'Test item', imageUrl,
    startingPrice: '10.00', minimumIncrement: '1.00', endsAt: new Date(Date.now() + 3600_000).toISOString()
  }, benCookie);
  assert.equal(copied.status, 400);
  const created = await request('/auctions', 'POST', {
    title: 'Uploaded image auction', description: 'Test item', imageUrl,
    startingPrice: '10.00', minimumIncrement: '1.00', endsAt: new Date(Date.now() + 3600_000).toISOString()
  }, sellerCookie);
  assert.equal(created.status, 201);
  const image = await fetch(`${base}${imageUrl}`);
  assert.equal(image.status, 200);
  assert.equal(image.headers.get('content-type'), 'image/webp');
  const rejected = await fetch(`${base}/api/images`, { method: 'POST', headers: { cookie: sellerCookie, 'content-type': 'image/png' }, body: 'not an image' });
  assert.equal(rejected.status, 400);
});

test('operator account overview is private and tracks successful sign-ins', { skip: !safeTestDb }, async () => {
  assert.equal((await request('/operator/users')).status, 401);
  assert.equal((await request('/operator/users', 'GET', undefined, sellerCookie)).status, 403);
  process.env.OPERATOR_USER_ID = String(sellerId);
  try {
    assert.equal((await request('/operator/users', 'GET', undefined, benCookie)).status, 403);
    const overview = await request('/operator/users', 'GET', undefined, sellerCookie);
    assert.equal(overview.status, 200);
    assert.equal(overview.data.total, 3);
    const seller = overview.data.users.find(user => String(user.id) === String(sellerId));
    assert.equal(seller.email, 'seller@test.example');
    assert.ok(seller.lastLoginAt);
    assert.equal(seller.validSessionCount, 1);
    const again = await request('/auth/login', 'POST', { email: 'seller@test.example', password: 'Password123!' });
    assert.equal(again.status, 200);
    assert.equal(again.data.user.isOperator, true);
    const updated = await request('/operator/users', 'GET', undefined, sellerCookie);
    const updatedSeller = updated.data.users.find(user => String(user.id) === String(sellerId));
    assert.equal(updatedSeller.validSessionCount, 2);
    assert.ok(new Date(updatedSeller.lastLoginAt) >= new Date(seller.lastLoginAt));
    assert.equal((await request('/operator/users?page=bad', 'GET', undefined, sellerCookie)).status, 400);
    assert.equal((await request('/auth/logout', 'POST', undefined, again.cookie)).status, 204);
  } finally { delete process.env.OPERATOR_USER_ID; }
});

test('fictional catalog seeds exactly twenty listings and cannot log in', { skip: !safeTestDb }, async () => {
  const script = path.resolve(import.meta.dirname, '../src/seed-catalog.js');
  const runSeed = () => promisify(execFile)(process.execPath, [script], {
    env: { ...process.env, DATABASE_URL: database, NODE_ENV: 'test' }
  });
  await runSeed();
  await runSeed();
  const { rows } = await pool.query('SELECT COUNT(*)::integer AS total FROM auctions WHERE demo_key IS NOT NULL');
  assert.equal(rows[0].total, 20);
  const listing = await request('/auctions?scope=active');
  assert.equal(listing.status, 200);
  assert.equal(listing.data.auctions.filter(auction => auction.isDemo).length, 20);
  assert.ok(listing.data.auctions.some(auction => auction.title === 'Brass Starwheel Compass'
    && auction.imageUrl === '/demo-items/starwheel-compass.svg'));
  assert.equal((await request('/auth/login', 'POST', { email: 'catalog@demo.invalid', password: 'DemoPass123!' })).status, 401);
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

test('an existing account must accept current terms before bidding', { skip: !safeTestDb }, async () => {
  const id = await createAuction();
  await pool.query('UPDATE users SET accepted_legal_version=NULL WHERE email=$1', ['ben@test.example']);
  assert.equal((await bid(id, '10.00', benCookie)).status, 403);
  const accepted = await request('/auth/accept-legal', 'POST', { acceptedLegalVersion: LEGAL_VERSION, ageConfirmed: true }, benCookie);
  assert.equal(accepted.status, 200);
  assert.equal((await bid(id, '10.00', benCookie)).status, 201);
});

test('data export and account deletion remove personal details and revoke sessions', { skip: !safeTestDb }, async () => {
  const created = await request('/auctions', 'POST', {
    title: 'Private listing', description: 'Personal content', imageUrl: '/demo-camera.svg',
    startingPrice: '10.00', minimumIncrement: '1.00', endsAt: new Date(Date.now() + 3600_000).toISOString()
  }, caraCookie);
  assert.equal(created.status, 201);
  const id = created.data.id;
  assert.equal((await bid(id, '10.00', benCookie)).status, 201);
  const exported = await request('/account/export', 'GET', undefined, caraCookie);
  assert.equal(exported.status, 200);
  assert.equal(exported.data.account.email, 'cara@test.example');
  assert.ok(exported.data.auctions.some(auction => auction.id === id));
  assert.equal((await request('/account/delete', 'POST', { password: 'wrong', confirm: 'DELETE' }, caraCookie)).status, 403);
  assert.equal((await request('/account/delete', 'POST', { password: 'Password123!', confirm: 'DELETE' }, caraCookie)).status, 204);
  assert.equal((await request('/auth/me', 'GET', undefined, caraCookie)).data.user, null);
  const detail = await request(`/auctions/${id}`);
  assert.equal(detail.data.auction.status, 'closed');
  assert.equal(detail.data.auction.sellerName, 'Deleted user');
  assert.equal(detail.data.auction.title, 'Removed listing');
  assert.equal((await request('/auth/login', 'POST', { email: 'cara@test.example', password: 'Password123!' })).status, 401);
});

test('cross-site requests are rejected and logout revokes the server session', { skip: !safeTestDb }, async () => {
  const rejected = await fetch(`${base}/api/auth/logout`, { method: 'POST',
    headers: { cookie: benCookie, origin: 'https://attacker.example', 'sec-fetch-site': 'cross-site' } });
  assert.equal(rejected.status, 403);
  assert.equal((await request('/auth/me', 'GET', undefined, benCookie)).data.user.name, 'Ben');
  assert.equal((await request('/auth/logout', 'POST', undefined, benCookie)).status, 204);
  assert.equal((await request('/auth/me', 'GET', undefined, benCookie)).data.user, null);
});
