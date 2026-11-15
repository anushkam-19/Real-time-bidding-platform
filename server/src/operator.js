import { pool } from './db.js';
import { requireOperator } from './auth.js';
import { HttpError } from './validation.js';

const pageSize = 50;

export function operatorRoutes(app) {
  app.get('/api/operator/users', requireOperator, async (req, res, next) => {
    try {
      const page = Number(req.query.page ?? 1);
      if (!Number.isSafeInteger(page) || page < 1 || page > 10000) throw new HttpError(400, 'Invalid page number.');
      const offset = (page - 1) * pageSize;
      const [{ rows: users }, { rows: totals }] = await Promise.all([
        pool.query(`SELECT u.id, u.name, u.email, u.created_at AS "registeredAt",
          u.last_login_at AS "lastLoginAt", COUNT(s.id)::integer AS "validSessionCount"
          FROM users u LEFT JOIN sessions s ON s.user_id=u.id AND s.expires_at > clock_timestamp()
          WHERE u.deleted_at IS NULL AND u.is_demo=FALSE GROUP BY u.id
          ORDER BY u.created_at DESC, u.id DESC LIMIT $1 OFFSET $2`, [pageSize, offset]),
        pool.query('SELECT COUNT(*)::integer AS total FROM users WHERE deleted_at IS NULL AND is_demo=FALSE')
      ]);
      res.set('Cache-Control', 'no-store');
      res.json({ users, page, pageSize, total: totals[0].total });
    } catch (error) { next(error); }
  });
}
