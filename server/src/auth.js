import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { HttpError, requiredText } from './validation.js';
import { pool } from './db.js';

const cookieName = 'rtb_session';
const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/' };

function sign(user) {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 24) throw new Error('JWT_SECRET must be at least 24 characters.');
  return jwt.sign({ id: user.id }, process.env.JWT_SECRET, { expiresIn: '7d' });
}

export async function currentUser(req, _res, next) {
  try {
    const token = req.cookies?.[cookieName];
    if (token) {
      try {
        const payload = jwt.verify(token, process.env.JWT_SECRET);
        const { rows } = await pool.query('SELECT id, name, email FROM users WHERE id = $1', [payload.id]);
        req.user = rows[0] || null;
      } catch { req.user = null; }
    }
    next();
  } catch (error) { next(error); }
}

export function requireUser(req, _res, next) {
  if (!req.user) return next(new HttpError(401, 'Log in to continue.'));
  next();
}

export function authRoutes(app) {
  app.post('/api/auth/register', async (req, res, next) => {
    try {
      const name = requiredText(req.body.name, 'Name', 80);
      const email = String(req.body.email ?? '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new HttpError(400, 'Enter a valid email address.');
      const password = String(req.body.password ?? '');
      if (password.length < 8 || password.length > 128) throw new HttpError(400, 'Password must be 8–128 characters.');
      const hash = await bcrypt.hash(password, 12);
      const { rows } = await pool.query('INSERT INTO users (name,email,password_hash) VALUES ($1,$2,$3) RETURNING id,name,email', [name, email, hash]);
      res.cookie(cookieName, sign(rows[0]), { ...cookieOptions, maxAge: 7 * 86400_000 });
      res.status(201).json({ user: rows[0] });
    } catch (error) { next(error); }
  });

  app.post('/api/auth/login', async (req, res, next) => {
    try {
      const email = String(req.body.email ?? '').trim().toLowerCase();
      const { rows } = await pool.query('SELECT id,name,email,password_hash FROM users WHERE email=$1', [email]);
      const user = rows[0];
      if (!user || !(await bcrypt.compare(String(req.body.password ?? ''), user.password_hash))) throw new HttpError(401, 'Invalid email or password.');
      res.cookie(cookieName, sign(user), { ...cookieOptions, maxAge: 7 * 86400_000 });
      res.json({ user: { id: user.id, name: user.name, email: user.email } });
    } catch (error) { next(error); }
  });

  app.post('/api/auth/logout', (_req, res) => { res.clearCookie(cookieName, cookieOptions); res.status(204).end(); });
  app.get('/api/auth/me', (req, res) => res.json({ user: req.user || null }));
}
