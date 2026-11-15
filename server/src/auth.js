import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { HttpError, requiredText } from './validation.js';
import { pool, transaction } from './db.js';
import { LEGAL_VERSION } from './legal.js';

const cookieName = 'rtb_session';
const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/' };
const dummyHash = bcrypt.hashSync('unused-login-placeholder', 12);

export function isOperator(user) {
  const configuredId = process.env.OPERATOR_USER_ID;
  return Boolean(user && configuredId && /^[1-9]\d*$/.test(configuredId) && String(user.id) === configuredId);
}

function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email,
    acceptedLegalVersion: user.acceptedLegalVersion, isOperator: isOperator(user) };
}

async function startSession(user) {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 24) throw new Error('JWT_SECRET must be at least 24 characters.');
  const sessionId = randomUUID();
  await transaction(async client => {
    const { rows } = await client.query("INSERT INTO sessions (id,user_id,expires_at) VALUES ($1,$2,clock_timestamp() + interval '7 days') RETURNING created_at", [sessionId, user.id]);
    await client.query('UPDATE users SET last_login_at=$2 WHERE id=$1', [user.id, rows[0].created_at]);
  });
  return jwt.sign({ id: user.id, jti: sessionId }, process.env.JWT_SECRET, { expiresIn: '7d' });
}

export async function currentUser(req, _res, next) {
  try {
    const token = req.cookies?.[cookieName];
    if (token) {
      let payload;
      try { payload = jwt.verify(token, process.env.JWT_SECRET); }
      catch { payload = null; }
      if (payload?.jti) {
        const { rows } = await pool.query(`SELECT u.id,u.name,u.email,u.accepted_legal_version AS "acceptedLegalVersion" FROM users u
          JOIN sessions s ON s.user_id=u.id WHERE u.id=$1 AND s.id=$2
          AND s.expires_at > clock_timestamp() AND u.deleted_at IS NULL AND u.is_demo=FALSE`,
          [payload.id, payload.jti]);
        req.user = rows[0] ? publicUser(rows[0]) : null;
      }
    }
    next();
  } catch (error) { next(error); }
}

export function requireUser(req, _res, next) {
  if (!req.user) return next(new HttpError(401, 'Log in to continue.'));
  next();
}

export function requireLegal(req, _res, next) {
  if (req.user?.acceptedLegalVersion !== LEGAL_VERSION) return next(new HttpError(403, 'Please accept the current Terms and Privacy Policy before continuing.'));
  next();
}

export function requireOperator(req, _res, next) {
  if (!req.user) return next(new HttpError(401, 'Log in to continue.'));
  if (!isOperator(req.user)) return next(new HttpError(403, 'Operator access is required.'));
  next();
}

function verifyLegalAcceptance(body) {
  if (body.acceptedLegalVersion !== LEGAL_VERSION || body.ageConfirmed !== true) {
    throw new HttpError(400, 'Please confirm you are at least 18 and accept the current Terms and Privacy Policy.');
  }
}

export function authRoutes(app) {
  app.post('/api/auth/register', async (req, res, next) => {
    try {
      const name = requiredText(req.body.name, 'Name', 80);
      const email = String(req.body.email ?? '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new HttpError(400, 'Enter a valid email address.');
      const password = String(req.body.password ?? '');
      if (password.length < 8 || password.length > 128) throw new HttpError(400, 'Password must be 8–128 characters.');
      verifyLegalAcceptance(req.body);
      const hash = await bcrypt.hash(password, 12);
      const { rows } = await pool.query(`INSERT INTO users (name,email,password_hash,accepted_legal_version,accepted_legal_at)
        VALUES ($1,$2,$3,$4,clock_timestamp()) RETURNING id,name,email,accepted_legal_version AS "acceptedLegalVersion"`,
        [name, email, hash, LEGAL_VERSION]);
      res.cookie(cookieName, await startSession(rows[0]), { ...cookieOptions, maxAge: 7 * 86400_000 });
      res.status(201).json({ user: publicUser(rows[0]) });
    } catch (error) { next(error); }
  });

  app.post('/api/auth/login', async (req, res, next) => {
    try {
      const email = String(req.body.email ?? '').trim().toLowerCase();
      const { rows } = await pool.query('SELECT id,name,email,password_hash,accepted_legal_version AS "acceptedLegalVersion" FROM users WHERE email=$1 AND deleted_at IS NULL AND is_demo=FALSE', [email]);
      const user = rows[0];
      const matches = await bcrypt.compare(String(req.body.password ?? ''), user?.password_hash || dummyHash);
      if (!user || !matches) throw new HttpError(401, 'Invalid email or password.');
      res.cookie(cookieName, await startSession(user), { ...cookieOptions, maxAge: 7 * 86400_000 });
      res.json({ user: publicUser(user) });
    } catch (error) { next(error); }
  });

  app.post('/api/auth/logout', async (req, res, next) => {
    try {
      const token = req.cookies?.[cookieName];
      if (token) {
        let payload;
        try { payload = jwt.verify(token, process.env.JWT_SECRET); }
        catch { payload = null; }
        if (payload?.jti) await pool.query('DELETE FROM sessions WHERE id=$1', [payload.jti]);
      }
      res.clearCookie(cookieName, cookieOptions);
      res.status(204).end();
    } catch (error) { next(error); }
  });
  app.post('/api/auth/accept-legal', requireUser, async (req, res, next) => {
    try {
      verifyLegalAcceptance(req.body);
      const { rows } = await pool.query(`UPDATE users SET accepted_legal_version=$2,accepted_legal_at=clock_timestamp()
        WHERE id=$1 RETURNING id,name,email,accepted_legal_version AS "acceptedLegalVersion"`, [req.user.id, LEGAL_VERSION]);
      res.json({ user: publicUser(rows[0]) });
    } catch (error) { next(error); }
  });
  app.get('/api/auth/me', (req, res) => res.json({ user: req.user || null }));
}
