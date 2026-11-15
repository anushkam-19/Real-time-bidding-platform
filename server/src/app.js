import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { pool } from './db.js';
import { accountRoutes } from './account.js';
import { imageRoutes } from './images.js';
import { operatorRoutes } from './operator.js';
import path from 'node:path';
import { currentUser, requireUser, requireLegal, authRoutes } from './auth.js';
import { auctionRoutes } from './auctions.js';
import { HttpError } from './validation.js';

export function createApp(io) {
  const app = express();
  app.disable('x-powered-by');
  const proxyHops = Number(process.env.TRUST_PROXY_HOPS || 0);
  if (!Number.isInteger(proxyHops) || proxyHops < 0 || proxyHops > 5) throw new Error('TRUST_PROXY_HOPS must be 0–5.');
  if (proxyHops) app.set('trust proxy', proxyHops);
  app.use(helmet({
    contentSecurityPolicy: { directives: {
      defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:'], fontSrc: ["'self'"],
      connectSrc: process.env.NODE_ENV === 'production' ? ["'self'", 'wss:'] : ["'self'", 'ws:', 'wss:'],
      objectSrc: ["'none'"], frameAncestors: ["'none'"],
      upgradeInsecureRequests: process.env.NODE_ENV === 'production' ? [] : null
    } },
    hsts: process.env.NODE_ENV === 'production',
    referrerPolicy: { policy: 'no-referrer' }
  }));
  app.use((req, _res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || !req.path.startsWith('/api/')) return next();
    const origin = req.get('origin');
    const expected = process.env.PUBLIC_ORIGIN;
    if (req.get('sec-fetch-site') === 'cross-site' || (expected && origin !== expected) ||
      (process.env.NODE_ENV === 'production' && !origin)) {
      return next(new HttpError(403, 'Request origin is not allowed.'));
    }
    next();
  });
  app.use(express.json({ limit: '20kb' }));
  app.use(cookieParser());
  app.use(currentUser);
  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.get('/api/ready', async (_req, res) => {
    try {
      const { rows } = await pool.query(`SELECT to_regclass('users') IS NOT NULL
        AND to_regclass('auctions') IS NOT NULL
        AND to_regclass('sessions') IS NOT NULL
        AND to_regclass('image_uploads') IS NOT NULL AS ready`);
      if (!rows[0].ready) throw new Error('Database schema is not ready.');
      res.json({ ok: true });
    }
    catch { res.status(503).json({ ok: false }); }
  });
  const authLimit = rateLimit({ windowMs: 15 * 60_000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { error: 'Too many attempts. Try again later.' } });
  const bidLimit = rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { error: 'Too many bids. Try again shortly.' } });
  const createLimit = rateLimit({ windowMs: 60 * 60_000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { error: 'Auction creation limit reached. Try again later.' } });
  const deleteLimit = rateLimit({ windowMs: 60 * 60_000, limit: 5, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { error: 'Too many account deletion attempts. Try again later.' } });
  app.use('/api/auth/login', authLimit);
  app.use('/api/auth/register', authLimit);
  app.use('/api/auctions/:id/bids', bidLimit);
  app.post('/api/auctions', createLimit);
  app.post('/api/images', createLimit);
  app.post('/api/account/delete', deleteLimit);
  authRoutes(app);
  app.post('/api/auctions', requireUser);
  app.post('/api/auctions', requireLegal);
  app.post('/api/auctions/:id/bids', requireUser);
  app.post('/api/auctions/:id/bids', requireLegal);
  auctionRoutes(app, io);
  app.use('/api/account', requireUser);
  accountRoutes(app, io);
  operatorRoutes(app);
  imageRoutes(app);
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Endpoint not found.')));
  if (process.env.NODE_ENV === 'production') {
    const clientDist = path.resolve(import.meta.dirname, '../../client/dist');
    app.use(express.static(clientDist, { index: false, maxAge: '1h' }));
    app.get('*', (req, res, next) => req.accepts('html') ? res.sendFile(path.join(clientDist, 'index.html')) : next());
  }
  app.use((error, _req, res, _next) => {
    if (error.code === '23505') return res.status(409).json({ error: 'This email or bid request already exists.' });
    if (error instanceof SyntaxError && 'body' in error) return res.status(400).json({ error: 'Invalid JSON.' });
    const status = error.status || 500;
    if (status === 500) console.error(error);
    res.status(status).json({ error: status === 500 ? 'Unexpected server error.' : error.message });
  });
  return app;
}
