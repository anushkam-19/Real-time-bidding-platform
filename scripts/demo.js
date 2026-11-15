import EmbeddedPostgres from 'embedded-postgres';
import { randomBytes } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile, access, realpath } from 'node:fs/promises';
import { rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { cleanupStaleDemos } from './cleanup-demo.js';

const root = path.resolve(import.meta.dirname, '..');
const clusterRoot = path.join(root, '.local-postgres');
await mkdir(clusterRoot, { recursive: true });
if (!process.argv.includes('--persistent')) await cleanupStaleDemos();
const workspaceReal = (await realpath(root)).toLowerCase();
const clusterReal = (await realpath(clusterRoot)).toLowerCase();
if (!clusterReal.startsWith(workspaceReal + path.sep)) throw new Error('Local cluster root is outside the project.');
const persistent = process.argv.includes('--persistent');
const databaseDir = persistent ? path.join(clusterRoot, 'dev') : await mkdtemp(path.join(clusterRoot, 'demo-'));
if (!databaseDir.startsWith(clusterRoot + path.sep)) throw new Error('Demo cluster path is outside the project.');
if (!persistent && !(await realpath(databaseDir)).toLowerCase().startsWith(clusterReal + path.sep)) throw new Error('Temporary database path is outside the project.');
const uploadDir = persistent ? path.join(clusterRoot, 'uploads') : path.join(clusterRoot, `uploads-${path.basename(databaseDir)}`);
if (!uploadDir.startsWith(clusterRoot + path.sep)) throw new Error('Upload path is outside the project.');
if (!persistent) process.on('exit', () => {
  try { rmSync(databaseDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  catch (error) { console.error('Could not remove temporary database files:', error); }
  try { rmSync(uploadDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  catch (error) { console.error('Could not remove temporary image files:', error); }
});

async function localCredentials() {
  if (!persistent) return { password: 'demo-only-password', jwtSecret: randomBytes(32).toString('hex') };
  const configPath = path.join(clusterRoot, 'dev-config.json');
  try { return JSON.parse(await readFile(configPath, 'utf8')); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const config = { password: randomBytes(24).toString('hex'), jwtSecret: randomBytes(32).toString('hex') };
    try { await writeFile(configPath, JSON.stringify(config), { flag: 'wx' }); return config; }
    catch (writeError) {
      if (writeError.code === 'EEXIST') return JSON.parse(await readFile(configPath, 'utf8'));
      throw writeError;
    }
  }
}
const credentials = await localCredentials();
let initialized = false;
if (persistent) {
  try { await access(path.join(databaseDir, 'PG_VERSION')); initialized = true; }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

async function availablePort(preferred = 0) {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', error => error.code === 'EADDRINUSE' && preferred
      ? resolve(availablePort()) : reject(error));
    server.listen(preferred, '127.0.0.1', () => {
      const selected = server.address().port;
      server.close(() => resolve(selected));
    });
  });
}
const port = await availablePort();
const apiPort = await availablePort();
const webPort = await availablePort();
const env = { ...process.env,
  DATABASE_URL: `postgres://postgres:${credentials.password}@127.0.0.1:${port}/rtb_demo`,
  JWT_SECRET: credentials.jwtSecret, PORT: String(apiPort), HOST: '127.0.0.1', RTB_API_PORT: String(apiPort),
  PUBLIC_ORIGIN: `http://localhost:${webPort}`, UPLOAD_DIR: uploadDir, NODE_ENV: 'development' };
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
  if (!persistent) {
    await rm(databaseDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    await rm(uploadDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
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
  database = new EmbeddedPostgres({ databaseDir, port, user: 'postgres', password: credentials.password,
    persistent: true, autoRehydrateSymlinks: true, onLog: () => {} });
  if (!initialized) await database.initialise();
  await database.start();
  started = true;
  const client = database.getPgClient();
  await client.connect();
  const exists = await client.query("SELECT 1 FROM pg_database WHERE datname='rtb_demo'");
  await client.end();
  if (!exists.rowCount) await database.createDatabase('rtb_demo');
  await runOnce(path.join(root, 'server', 'src', 'setup.js'));
  if (!exists.rowCount) await runOnce(path.join(root, 'server', 'src', 'seed.js'));
  await runOnce(path.join(root, 'server', 'src', 'seed-catalog.js'));
  const api = run(path.join(root, 'server', 'src', 'index.js'), path.join(root, 'server'), true);
  const web = spawn(process.execPath, [path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'), '--port', String(webPort), '--strictPort'],
    { cwd: path.join(root, 'client'), env, stdio: 'inherit' });
  children.push(web);
  console.log(persistent
    ? `Persistent local app ready at http://localhost:${webPort} (data in .local-postgres/dev; Ctrl+C to stop).`
    : `Demo ready at http://localhost:${webPort} (temporary data; Ctrl+C to stop).`);
  const ended = await Promise.race([api, web].map(child => new Promise(resolve => child.once('exit', code => resolve({ child, code })))));
  if (!stopping) throw new Error(`An app server stopped unexpectedly with exit code ${ended.code}.`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally { await stop(); }
