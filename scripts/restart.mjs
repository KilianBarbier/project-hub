// Appelé par server/restart.ts : node scripts/restart.mjs <pid de l'ancien serveur>
import { execSync, spawn } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = process.env.PH_DATA_DIR ? path.resolve(process.env.PH_DATA_DIR) : path.join(root, 'data');
mkdirSync(dataDir, { recursive: true });
const logFile = path.join(dataDir, 'restart.log');
const log = (m) => appendFileSync(logFile, `[${new Date().toISOString()}] ${m}\n`);
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const pid = Number(process.argv[2]);
for (let i = 0; i < 100 && alive(pid); i++) await sleep(100);
log(`ancien serveur ${pid} arrêté`);
try {
  execSync('npm run build', { cwd: root, stdio: 'ignore', windowsHide: true });
  log('interface reconstruite');
} catch (e) { log(`échec de la reconstruction (ancienne interface conservée) : ${e.message}`); }
if (process.platform === 'win32') {
  spawn('cmd.exe', ['/c start "Project Hub" cmd /k npm start'], { cwd: root, env: process.env, detached: true, stdio: 'ignore', windowsVerbatimArguments: true }).unref();
} else {
  spawn('npm', ['start'], { cwd: root, env: process.env, detached: true, stdio: 'ignore' }).unref();
}
log('Project Hub relancé');
