import EmbeddedPostgres from 'embedded-postgres';
import { mkdtemp, mkdir, readdir, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const clusterRoot = path.join(root, '.local-postgres');
await mkdir(clusterRoot, { recursive: true });
const databaseDir = await mkdtemp(path.join(clusterRoot, 'test-'));
if (!databaseDir.startsWith(clusterRoot + path.sep)) throw new Error('Test cluster path is outside the project.');

const port = await new Promise((resolve, reject) => {
  const server = createServer();
  server.once('error', reject);
  server.listen(0, '127.0.0.1', () => {
    const selected = server.address().port;
    server.close(() => resolve(selected));
  });
});
let database;
let started = false;
try {
  database = new EmbeddedPostgres({ databaseDir, port, user: 'postgres', password: 'test-only-password',
    persistent: true, autoRehydrateSymlinks: true, onLog: () => {} });
  await database.initialise();
  await database.start();
  started = true;
  await database.createDatabase('rtb_test');
  const files = (await readdir(path.join(root, 'server', 'test'))).filter(name => name.endsWith('.test.js')).map(name => path.join(root, 'server', 'test', name));
  const exitCode = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--test', ...files], { cwd: root, stdio: 'inherit',
      env: { ...process.env, TEST_DATABASE_URL: `postgres://postgres:test-only-password@127.0.0.1:${port}/rtb_test` } });
    child.once('error', reject);
    child.once('exit', code => resolve(code ?? 1));
  });
  if (exitCode) process.exitCode = exitCode;
} finally {
  if (started && database.process) {
    const postgres = database.process;
    if (postgres.exitCode === null) {
      const exited = new Promise(resolve => postgres.once('exit', resolve));
      postgres.kill();
      await exited;
    }
    database.process = undefined;
  }
  await rm(databaseDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
