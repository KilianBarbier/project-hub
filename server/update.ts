// Mise à jour Beta : compare le code local à celui du dépôt Git (origin) et l'applique à la demande.
// Rien n'est modifié sans clic de l'utilisateur ; une copie locale modifiée à la main bloque la mise à jour.
import { Router } from 'express';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { wrap, HttpError } from './http.ts';
import { scheduleRestart } from './restart.ts';
import { createBackup } from './backup.ts';
import { APP_VERSION } from './version.ts';

const run = promisify(execFile);
const ROOT = path.resolve(import.meta.dirname, '..');
const git = (...args: string[]) => run('git', args, { cwd: ROOT, timeout: 30000, windowsHide: true }).then((r) => r.stdout.trim());

async function status(fetch: boolean) {
  const base = { current: APP_VERSION, available: false, behind: 0, latest: null as string | null, notes: [] as string[], can_apply: false, reason: '' };
  try { await git('rev-parse', '--is-inside-work-tree'); } catch { return { ...base, reason: "Cette copie n'a pas été installée avec Git : mise à jour automatique indisponible." }; }
  try {
    if (fetch) await git('fetch', '--quiet', 'origin');
    const branch = await git('rev-parse', '--abbrev-ref', 'HEAD');
    const up = `origin/${branch}`;
    const behind = Number(await git('rev-list', '--count', `HEAD..${up}`));
    const ahead = Number(await git('rev-list', '--count', `${up}..HEAD`));
    const dirty = (await git('status', '--porcelain', '--untracked-files=no')).length > 0;
    let latest: string | null = null;
    try { latest = JSON.parse(await git('show', `${up}:package.json`)).version; } catch { /* ignoré */ }
    const notes = behind ? (await git('log', '--format=%s', '-n', '8', `HEAD..${up}`)).split('\n').filter(Boolean) : [];
    const reason = !behind ? '' : ahead ? 'Cette copie contient des changements locaux non publiés : mise à jour manuelle nécessaire.'
      : dirty ? 'Des fichiers ont été modifiés à la main dans le dossier : mise à jour manuelle nécessaire.' : '';
    return { ...base, available: behind > 0, behind, latest, notes, can_apply: behind > 0 && !reason, reason };
  } catch (e: any) {
    return { ...base, reason: 'Impossible de vérifier les mises à jour (pas de connexion, ou accès au dépôt refusé).' };
  }
}

export const update = Router();
update.get('/', wrap(() => status(true)));
update.post('/apply', wrap(async () => {
  const s = await status(true);
  if (!s.available) throw new HttpError(409, 'Aucune mise à jour disponible.');
  if (!s.can_apply) throw new HttpError(409, s.reason);
  createBackup('avant-mise-a-jour'); // filet de sécurité : les données ne sont de toute façon pas touchées par git
  const before = await git('rev-parse', 'HEAD');
  await git('pull', '--ff-only', 'origin');
  const changed = (await git('diff', '--name-only', before, 'HEAD')).split('\n');
  if (changed.some((f) => f === 'package-lock.json' || f === 'package.json')) {
    await run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['install', '--no-audit', '--no-fund'], { cwd: ROOT, timeout: 300000, windowsHide: true, shell: process.platform === 'win32' });
  }
  return scheduleRestart(); // reconstruit l'interface puis relance
}));
