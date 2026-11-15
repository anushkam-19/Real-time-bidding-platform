import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';

process.env.NODE_ENV = 'production';
process.env.PUBLIC_ORIGIN = 'https://auction.example.test';
process.env.JWT_SECRET = 'production-smoke-test-secret-at-least-32-characters';
process.env.UPLOAD_DIR = path.resolve(import.meta.dirname, '../.local-postgres/smoke-uploads');
const { createApp } = await import('../server/src/app.js');
const { pool } = await import('../server/src/db.js');
const app = createApp({ to: () => ({ emit: () => {} }) });
const server = http.createServer(app);
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
try {
  const page = await fetch(`${base}/privacy`, { headers: { accept: 'text/html' } });
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<div id="root"><\/div>/);
  assert.match(page.headers.get('content-security-policy'), /script-src 'self'/);
  const health = await fetch(`${base}/api/health`);
  assert.equal(health.status, 200);
  const blocked = await fetch(`${base}/api/auth/logout`, { method: 'POST', headers: { origin: 'https://attacker.example.test' } });
  assert.equal(blocked.status, 403);
  console.log('Production route, security header, and origin checks passed.');
} finally {
  await new Promise(resolve => server.close(resolve));
  await pool.end();
}
