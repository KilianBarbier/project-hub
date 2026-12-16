// Fichier de découverte : permet aux agents (skill Project Hub, scripts/ph.py) de trouver l'application
// sans configuration. Ne contient AUCUN secret : seulement l'adresse et le chemin du fichier de jeton.
// Écrit dans ~/.project-hub/discovery.json pour l'installation normale ; ailleurs seulement si PH_DISCOVERY
// est défini (les instances de test ou de démo avec PH_DATA_DIR n'écrasent jamais celui de l'utilisateur).
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DATA_DIR } from './db.ts';
import { APP_VERSION, API_VERSION } from './version.ts';

export const DISCOVERY_PATH = process.env.PH_DISCOVERY ?? (process.env.PH_DATA_DIR ? null : path.join(os.homedir(), '.project-hub', 'discovery.json'));

export function writeDiscovery(url: string, tokenPath: string) {
  if (!DISCOVERY_PATH) return;
  try {
    mkdirSync(path.dirname(DISCOVERY_PATH), { recursive: true });
    writeFileSync(DISCOVERY_PATH, JSON.stringify({
      app: 'project-hub', version: APP_VERSION, api_version: API_VERSION, url, token_path: tokenPath,
      data_dir: DATA_DIR, install_dir: process.cwd(), pid: process.pid, started_at: new Date().toISOString(),
    }, null, 2));
  } catch (e) { console.error('Fichier de découverte non écrit :', e); }
}
