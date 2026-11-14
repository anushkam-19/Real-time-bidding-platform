import express from 'express';
import cookieParser from 'cookie-parser';
import { currentUser, requireUser, authRoutes } from './auth.js';
import { auctionRoutes } from './auctions.js';
import { HttpError } from './validation.js';

export function createApp(io) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '20kb' }));
  app.use(cookieParser());
  app.use(currentUser);
  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  authRoutes(app);
  app.post('/api/auctions', requireUser);
  app.post('/api/auctions/:id/bids', requireUser);
  auctionRoutes(app, io);
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Endpoint not found.')));
  app.use((error, _req, res, _next) => {
    if (error.code === '23505') return res.status(409).json({ error: 'This email or bid request already exists.' });
    if (error instanceof SyntaxError && 'body' in error) return res.status(400).json({ error: 'Invalid JSON.' });
    const status = error.status || 500;
    if (status === 500) console.error(error);
    res.status(status).json({ error: status === 500 ? 'Unexpected server error.' : error.message });
  });
  return app;
}
