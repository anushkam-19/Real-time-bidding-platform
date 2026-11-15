import bcrypt from 'bcryptjs';
import { pool } from './db.js';
import { LEGAL_VERSION } from './legal.js';

if (process.env.NODE_ENV === 'production') throw new Error('Demo seed accounts must not be created in production.');

const password = await bcrypt.hash('DemoPass123!', 12);
try {
  const users = [];
  for (const [name, email] of [['Ava Seller', 'ava@example.com'], ['Ben Bidder', 'ben@example.com'], ['Cara Bidder', 'cara@example.com']]) {
    const { rows } = await pool.query(`INSERT INTO users (name,email,password_hash,accepted_legal_version,accepted_legal_at)
      VALUES ($1,$2,$3,$4,clock_timestamp())
      ON CONFLICT (email) DO UPDATE SET name=EXCLUDED.name RETURNING id`, [name, email, password, LEGAL_VERSION]);
    users.push(rows[0].id);
  }
  const existing = await pool.query("SELECT 1 FROM auctions WHERE title='Vintage film camera' AND seller_id=$1", [users[0]]);
  if (!existing.rowCount) await pool.query(`INSERT INTO auctions
    (seller_id,title,description,image_url,starting_price_cents,minimum_increment_cents,ends_at)
    VALUES ($1,$2,$3,$4,$5,$6,clock_timestamp() + interval '1 day')`,
    [users[0], 'Vintage film camera', 'A classic 35mm camera for a live bidding demo.',
      '/demo-camera.svg', 7500, 500]);
  console.log('Demo accounts ready: ava@example.com, ben@example.com, cara@example.com / DemoPass123!');
} finally { await pool.end(); }
