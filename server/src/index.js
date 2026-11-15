import 'dotenv/config';
import http from 'node:http';
import { Server } from 'socket.io';
import { createApp } from './app.js';
import { closeExpired } from './auctions.js';
import { pool } from './db.js';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 24) throw new Error('JWT_SECRET must be at least 24 characters.');

let app;
const server = http.createServer((req, res) => app(req, res));
const io = new Server(server);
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
closeExpired(io).catch(console.error);
server.listen(Number(process.env.PORT || 3001), process.env.HOST || '127.0.0.1',
  () => console.log(`API listening on http://${process.env.HOST || '127.0.0.1'}:${process.env.PORT || 3001}`));
process.on('SIGTERM', async () => { clearInterval(timer); io.close(); server.close(); await pool.end(); });
