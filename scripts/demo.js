import EmbeddedPostgres from 'embedded-postgres';
import { randomBytes } from 'node:crypto';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const clusterRoot = path.join(root, '.local-postgres');
await mkdir(clusterRoot, { recursive: true });
const databaseDir = await mkdtemp(path.join(clusterRoot, 'demo-'));
if (!databaseDir.startsWith(clusterRoot + path.sep)) throw new Error('Demo cluster path is outside the project.');

const port = await new Promise((resolve, reject) => {
  const server = createServer(); server.once('error', reject);
  server.listen(0, '127.0.0.1', () => { const selected = server.address().port; server.close(() => resolve(selected)); });
});
const env = { ...process.env,
  DATABASE_URL: `postgres://postgres:demo-only-password@127.0.0.1:${port}/rtb_demo`,
  JWT_SECRET: randomBytes(32).toString('hex'), PORT: '3001', NODE_ENV: 'development' };
const children = [];
let database;
let started = false;

function run(file, cwd = root, inherited = false) {
  const child = spawn(process.execPath, [file], { cwd, env, stdio: inherited ? 'inherit' : 'pipe' });
  if (inherited) children.push(child);
  return child;
}

async function runOnce(file) {
  const child = run(file);
  let output = '';
  child.stdout.on('data', chunk => { output += chunk.toString(); });
  child.stderr.on('data', chunk => { output += chunk.toString(); });
  const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', resolve); });
  if (code) throw new Error(`${file} failed:\n${output}`);
  process.stdout.write(output);
}

async function shutdown() {
  for (const child of children) if (child.exitCode === null) child.kill();
  await Promise.all(children.map(child => child.exitCode === null ? new Promise(resolve => child.once('exit', resolve)) : Promise.resolve()));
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

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  await shutdown();
  if (process.exitCode == null) process.exitCode = 0;
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

try {
  database = new EmbeddedPostgres({ databaseDir, port, user: 'postgres', password: 'demo-only-password',
    persistent: true, autoRehydrateSymlinks: true, onLog: () => {} });
  await database.initialise();
  await database.start();
  started = true;
  await database.createDatabase('rtb_demo');
  await runOnce(path.join(root, 'server', 'src', 'setup.js'));
  await runOnce(path.join(root, 'server', 'src', 'seed.js'));
  const api = run(path.join(root, 'server', 'src', 'index.js'), path.join(root, 'server'), true);
  const web = run(path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'), path.join(root, 'client'), true);
  console.log('Demo ready at http://localhost:5173 (temporary data; Ctrl+C to stop).');
  await Promise.race([api, web].map(child => new Promise(resolve => child.once('exit', resolve))));
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally { await stop(); }
