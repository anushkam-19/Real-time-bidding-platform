import { readFile, readdir, realpath, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const workspace = path.resolve(import.meta.dirname, '..');
const clusterRoot = path.join(workspace, '.local-postgres');

export async function cleanupStaleDemos() {
  let rootReal;
  try { rootReal = await realpath(clusterRoot); }
  catch (error) { if (error.code === 'ENOENT') return 0; throw error; }
  const workspaceReal = await realpath(workspace);
  if (!rootReal.toLowerCase().startsWith(workspaceReal.toLowerCase() + path.sep)) throw new Error('Demo cleanup root is outside the project.');
  const names = (await readdir(clusterRoot, { withFileTypes: true }))
    .filter(entry => entry.isDirectory() && /^demo-[a-zA-Z0-9]{6}$/.test(entry.name))
    .map(entry => entry.name);
  let removed = 0;
  for (const name of names) {
    const demoPath = path.join(clusterRoot, name);
    let active = false;
    try {
      const pid = Number((await readFile(path.join(demoPath, 'postmaster.pid'), 'utf8')).split(/\r?\n/)[0]);
      if (Number.isSafeInteger(pid) && pid > 0) {
        try { process.kill(pid, 0); active = true; }
        catch (error) { if (error.code !== 'ESRCH') active = true; }
      }
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (active) continue;
    for (const candidate of [demoPath, path.join(clusterRoot, `uploads-${name}`)]) {
      let candidateReal;
      try { candidateReal = await realpath(candidate); }
      catch (error) { if (error.code === 'ENOENT') continue; throw error; }
      if (!candidateReal.toLowerCase().startsWith(rootReal.toLowerCase() + path.sep)) throw new Error('Demo cleanup target is outside the project.');
      await rm(candidateReal, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
    removed++;
  }
  return removed;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(`Removed ${await cleanupStaleDemos()} stale demo cluster(s).`);
}
