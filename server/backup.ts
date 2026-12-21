import { Router } from 'express';
import { existsSync, mkdirSync, readdirSync, statSync, copyFileSync, unlinkSync, rmSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { db, all, reopen, DATA_DIR, DB_PATH, log } from './db.ts';
import { wrap, HttpError } from './http.ts';

export const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const KEEP = 30;

const stamp = () => new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);

/** Ouvre un fichier de sauvegarde en lecture seule : intégrité SQLite et présence des données. */
function verifyFile(f: string) {
  const check = new DatabaseSync(f, { readOnly: true });
  try {
    const ok = (check.prepare('PRAGMA integrity_check').get() as any)?.integrity_check;
    const hasProjects = check.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='projects'").get();
    return ok === 'ok' && !!hasProjects;
  } finally { check.close(); }
}

export function createBackup(label = 'manuel') {
  mkdirSync(BACKUP_DIR, { recursive: true });
  const file = path.join(BACKUP_DIR, `project-hub-${stamp()}-${label}.db`);
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  // Une sauvegarde qu'on ne peut pas relire ne vaut rien : on la vérifie tout de suite.
  let valid = false;
  try { valid = verifyFile(file); } catch { /* fichier illisible */ }
  if (!valid) { rmSync(file, { force: true }); throw new HttpError(500, 'La sauvegarde créée est illisible : elle a été supprimée. Vos données ne sont pas touchées.'); }
  prune();
  return info(path.basename(file));
}

function info(name: string) {
  const st = statSync(path.join(BACKUP_DIR, name));
  return { name, size: st.size, created_at: st.mtime.toISOString() };
}

export function listBackups() {
  if (!existsSync(BACKUP_DIR)) return [];
  return readdirSync(BACKUP_DIR).filter((f) => f.endsWith('.db')).map(info).sort((a, b) => b.created_at.localeCompare(a.created_at));
}

function prune() {
  const auto = listBackups().filter((b) => b.name.includes('-auto') || b.name.includes('-avant-restauration') || b.name.includes('-avant-mise-a-jour'));
  for (const b of auto.slice(KEEP)) unlinkSync(path.join(BACKUP_DIR, b.name));
}

function safeName(name: string) {
  if (!/^project-hub-[\w-]+\.db$/.test(name)) throw new HttpError(400, 'Nom de sauvegarde invalide');
  const f = path.join(BACKUP_DIR, name);
  if (!existsSync(f)) throw new HttpError(404, 'Sauvegarde introuvable');
  return f;
}

/** Restauration : sauvegarde de l'état actuel d'abord, vérification d'intégrité, puis remplacement. */
export function restoreBackup(name: string) {
  const f = safeName(name);
  let valid = false;
  try { valid = verifyFile(f); } catch { /* fichier illisible */ }
  if (!valid) throw new HttpError(400, 'Fichier de sauvegarde corrompu ou incompatible');
  const before = createBackup('avant-restauration');
  db.close();
  for (const ext of ['-wal', '-shm']) rmSync(DB_PATH + ext, { force: true });
  copyFileSync(f, DB_PATH);
  reopen();
  log({ entity: 'backup', action: 'restore', summary: `Données restaurées depuis « ${name} » (état précédent sauvegardé : ${before.name})` });
  return { ok: true, previous: before.name };
}

/** Sauvegarde automatique au démarrage, au plus une fois par jour. */
export function autoBackup() {
  const today = new Date().toISOString().slice(0, 10);
  if (!listBackups().some((b) => b.name.includes(today) && b.name.includes('-auto'))) {
    if (all('SELECT 1 FROM projects LIMIT 1').length) createBackup('auto');
  }
}

export function exportAll() {
  const tables = ['projects', 'phases', 'tasks', 'task_deps', 'features', 'issues', 'requests', 'maturity', 'proposals', 'activity', 'locations', 'location_reports', 'gh_repos', 'gh_links', 'memory', 'agent_sessions']; // jamais github_account, gh_cache ni assistant_settings (clé)
  return { app: 'project-hub', version: 1, exported_at: new Date().toISOString(), data: Object.fromEntries(tables.map((t) => [t, all(`SELECT * FROM ${t}`)])) };
}

export const backups = Router();
backups.get('/', wrap(() => listBackups()));
backups.post('/', wrap((_req, res) => { res.status(201); return createBackup('manuel'); }));
backups.post('/:name/restore', wrap((req) => restoreBackup(String(req.params.name))));
backups.get('/:name/download', (req, res, next) => { try { res.download(safeName(String(req.params.name))); } catch (e) { next(e); } });
backups.get('/export.json', wrap((_req, res) => { res.setHeader('Content-Disposition', `attachment; filename="project-hub-export-${stamp()}.json"`); return exportAll(); }));
