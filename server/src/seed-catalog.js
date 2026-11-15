import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pool, transaction } from './db.js';
import { demoCatalog } from './demo-catalog.js';

const artDir = path.resolve(import.meta.dirname, '../../client/public/demo-items');
for (const item of demoCatalog) {
  if (!existsSync(path.join(artDir, `${item.key}.svg`))) throw new Error(`Missing demo art for ${item.key}.`);
}

try {
  try {
    await pool.query('SELECT is_demo FROM users LIMIT 0');
    await pool.query('SELECT demo_key FROM auctions LIMIT 0');
  } catch (error) {
    if (error.code === '42703' || error.code === '42P01') {
      throw new Error('Database schema is outdated. Run `npm run db:setup` for this DATABASE_URL, then rerun `npm run db:catalog`.');
    }
    throw error;
  }
  const added = await transaction(async client => {
    const email = 'catalog@demo.invalid';
    const randomPassword = await bcrypt.hash(randomBytes(32).toString('hex'), 12);
    await client.query(`INSERT INTO users (name,email,password_hash,is_demo)
      VALUES ('Demo Catalog',$1,$2,TRUE) ON CONFLICT (email) DO NOTHING`, [email, randomPassword]);
    const { rows: sellers } = await client.query('SELECT id,is_demo,deleted_at FROM users WHERE email=$1 FOR UPDATE', [email]);
    const seller = sellers[0];
    if (!seller?.is_demo || seller.deleted_at) throw new Error('Reserved demo seller email belongs to another account.');
    let count = 0;
    for (const item of demoCatalog) {
      const { rowCount } = await client.query(`INSERT INTO auctions
        (seller_id,title,description,image_url,starting_price_cents,minimum_increment_cents,ends_at,demo_key)
        VALUES ($1,$2,$3,$4,$5,$6,clock_timestamp() + $7::integer * interval '1 day',$8)
        ON CONFLICT (demo_key) DO NOTHING`,
      [seller.id, item.title, item.description, `/demo-items/${item.key}.svg`, item.price * 100,
        item.increment * 100, item.days, item.key]);
      count += rowCount;
    }
    return count;
  });
  console.log(`Demo catalog ready: ${added} new fictional listing(s), ${demoCatalog.length} in catalog.`);
} finally { await pool.end(); }
