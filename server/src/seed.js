import bcrypt from 'bcryptjs';
import { pool } from './db.js';

const password = await bcrypt.hash('DemoPass123!', 12);
try {
  const users = [];
  for (const [name, email] of [['Ava Seller', 'ava@example.com'], ['Ben Bidder', 'ben@example.com'], ['Cara Bidder', 'cara@example.com']]) {
    const { rows } = await pool.query(`INSERT INTO users (name,email,password_hash) VALUES ($1,$2,$3)
      ON CONFLICT (email) DO UPDATE SET name=EXCLUDED.name RETURNING id`, [name, email, password]);
    users.push(rows[0].id);
  }
  const existing = await pool.query("SELECT 1 FROM auctions WHERE title='Vintage film camera' AND seller_id=$1", [users[0]]);
  if (!existing.rowCount) await pool.query(`INSERT INTO auctions
    (seller_id,title,description,image_url,starting_price_cents,minimum_increment_cents,ends_at)
    VALUES ($1,$2,$3,$4,$5,$6,clock_timestamp() + interval '1 day')`,
    [users[0], 'Vintage film camera', 'A classic 35mm camera for a live bidding demo.',
      'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?w=1200', 7500, 500]);
  console.log('Demo accounts ready: ava@example.com, ben@example.com, cara@example.com / DemoPass123!');
} finally { await pool.end(); }
