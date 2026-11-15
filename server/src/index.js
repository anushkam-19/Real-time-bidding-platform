import 'dotenv/config';
import http from 'node:http';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { Server } from 'socket.io';
import { createApp } from './app.js';
import { closeExpired } from './auctions.js';
import { pool } from './db.js';
import { cleanupOrphanImages } from './images.js';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 24) throw new Error('JWT_SECRET must be at least 24 characters.');
if (process.env.NODE_ENV === 'production') {
  const origin = process.env.PUBLIC_ORIGIN;
  if (!origin || new URL(origin).protocol !== 'https:' || new URL(origin).origin !== origin) {
    throw new Error('PUBLIC_ORIGIN must be the public HTTPS origin in production.');
  }
  if (process.env.JWT_SECRET.length < 32 || process.env.JWT_SECRET.includes('replace-')) {
    throw new Error('Use a random JWT_SECRET of at least 32 characters in production.');
  }
  if (process.env.LEGAL_REVIEWED !== 'true') throw new Error('Set LEGAL_REVIEWED=true only after reviewing the legal pages for the deployment.');
  if (!process.env.UPLOAD_DIR || !path.isAbsolute(process.env.UPLOAD_DIR)) {
    throw new Error('UPLOAD_DIR must be an absolute path to durable image storage in production.');
  }
  if (!existsSync(path.resolve(import.meta.dirname, '../../client/dist/index.html'))) {
    throw new Error('Build the frontend with npm run build before starting in production.');
  }
}

let app;
const server = http.createServer((req, res) => app(req, res));
const io = new Server(server, { allowRequest: (request, callback) => {
  const allowed = process.env.NODE_ENV !== 'production' || request.headers.origin === process.env.PUBLIC_ORIGIN;
  callback(allowed ? null : 'Origin not allowed', allowed);
} });
app = createApp(io);
io.on('connection', socket => {
  socket.on('auction:join', (id, acknowledge) => {
    if (/^[1-9]\d*$/.test(String(id))) socket.join(`auction:${id}`);
    if (typeof acknowledge === 'function') acknowledge();
  });
  socket.on('auction:leave', id => socket.leave(`auction:${id}`));
});

const timer = setInterval(() => closeExpired(io).catch(console.error), 1000);
timer.unref();
const sessionCleanup = setInterval(() => pool.query('DELETE FROM sessions WHERE expires_at <= clock_timestamp()').catch(console.error), 60 * 60_000);
sessionCleanup.unref();
const imageCleanup = setInterval(() => cleanupOrphanImages().catch(console.error), 60 * 60_000);
imageCleanup.unref();
closeExpired(io).catch(console.error);
server.listen(Number(process.env.PORT || 3001), process.env.HOST || '127.0.0.1',
  () => console.log(`API listening on http://${process.env.HOST || '127.0.0.1'}:${process.env.PORT || 3001}`));
process.on('SIGTERM', async () => { clearInterval(timer); clearInterval(sessionCleanup); clearInterval(imageCleanup); io.close(); server.close(); await pool.end(); });
