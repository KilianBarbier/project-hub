// Redémarrage depuis l'interface : un petit processus détaché attend la fin de celui-ci,
// reconstruit l'interface (npm run build) puis relance Project Hub dans une nouvelle fenêtre.
import { spawn } from 'node:child_process';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
let pending = false;

export function scheduleRestart() {
  if (pending) return { ok: true, already: true };
  pending = true;
  const helper = path.join(ROOT, 'scripts', 'restart.mjs');
  spawn(process.execPath, [helper, String(process.pid)], { cwd: ROOT, env: process.env, detached: true, stdio: 'ignore', windowsHide: true }).unref();
  setTimeout(() => process.exit(0), 400); // laisse partir la réponse HTTP
  return { ok: true };
}
