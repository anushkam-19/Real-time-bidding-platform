import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { pool, transaction } from './db.js';
import { HttpError } from './validation.js';
import { removeUnusedImage } from './images.js';

export function accountRoutes(app, io) {
  app.get('/api/account/export', async (req, res, next) => {
    try {
      const account = await pool.query(`SELECT id,name,email,created_at,last_login_at,accepted_legal_version,accepted_legal_at
        FROM users WHERE id=$1 AND deleted_at IS NULL`, [req.user.id]);
      const auctions = await pool.query(`SELECT id,title,description,image_url,starting_price_cents,
        minimum_increment_cents,current_highest_bid_cents,status,created_at,ends_at,closed_at
        FROM auctions WHERE seller_id=$1 ORDER BY id`, [req.user.id]);
      const bids = await pool.query(`SELECT id,auction_id,amount_cents,created_at
        FROM bids WHERE bidder_id=$1 ORDER BY id`, [req.user.id]);
      res.set('Content-Disposition', 'attachment; filename="going-going-account-data.json"');
      res.json({ account: account.rows[0], auctions: auctions.rows, bids: bids.rows });
    } catch (error) { next(error); }
  });

  app.post('/api/account/delete', async (req, res, next) => {
    try {
      if (req.body.confirm !== 'DELETE') throw new HttpError(400, 'Type DELETE to confirm account deletion.');
      const password = String(req.body.password ?? '');
      const account = await pool.query('SELECT password_hash FROM users WHERE id=$1 AND deleted_at IS NULL', [req.user.id]);
      if (!account.rows[0] || !(await bcrypt.compare(password, account.rows[0].password_hash))) {
        throw new HttpError(403, 'Password is incorrect.');
      }
      const replacementHash = await bcrypt.hash(randomBytes(32).toString('hex'), 12);
      const { closedIds, imageUrls } = await transaction(async client => {
        const images = await client.query('SELECT image_url FROM image_uploads WHERE uploader_id=$1', [req.user.id]);
        const { rows } = await client.query(`UPDATE auctions SET title='Removed listing',
          description='This listing was removed after the seller deleted their account.',
          image_url='/removed.svg', status='closed', closed_at=clock_timestamp(),
          ends_at=LEAST(ends_at,clock_timestamp()) WHERE seller_id=$1 AND status='active' RETURNING id`, [req.user.id]);
        await client.query(`UPDATE auctions SET title='Removed listing',
          description='This listing was removed after the seller deleted their account.',
          image_url='/removed.svg' WHERE seller_id=$1 AND status='closed'`, [req.user.id]);
        await client.query(`UPDATE users SET name='Deleted user',email='deleted-' || id || '@invalid.example',
          password_hash=$2,accepted_legal_version=NULL,accepted_legal_at=NULL,
          last_login_at=NULL,deleted_at=clock_timestamp()
          WHERE id=$1`, [req.user.id, replacementHash]);
        await client.query('DELETE FROM sessions WHERE user_id=$1', [req.user.id]);
        return { closedIds: rows.map(row => row.id), imageUrls: images.rows.map(row => row.image_url) };
      });
      for (const id of closedIds) io.to(`auction:${id}`).emit('auction:closed', { auctionId: id });
      for (const imageUrl of imageUrls) removeUnusedImage(imageUrl).catch(console.error);
      res.clearCookie('rtb_session', { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/' });
      res.status(204).end();
    } catch (error) { next(error); }
  });
}
