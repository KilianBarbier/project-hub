/**
 * Emplacements d'un projet : plusieurs dossiers locaux, rôles libres, confirmation humaine.
 * Toutes les opérations sur les dossiers sont en LECTURE SEULE (stat, lecture, git sans verrou).
 */
import { Router } from 'express';
import { z } from 'zod';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, statSync, readdirSync, lstatSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { all, get, run, log, tx } from './db.ts';
import { wrap, id, HttpError, notFound } from './http.ts';

export const LOCATION_STATUS = { active: 'Actif', temporary: 'Temporaire', archived: 'Archivé', inaccessible: 'Inaccessible' } as const;
export const ROLE_STATE = { unidentified: 'Non identifié', proposed: 'Proposé', confirmed: 'Confirmé' } as const;
export const ROLE_EXAMPLES = ['source principale', 'copie de travail', 'sauvegarde', 'staging', 'corpus', 'outils', 'benchmarks', 'documentation', 'archives'];

const SKIP_DIRS = new Set(['node_modules', '.git', 'target', 'dist', 'build', '.next', '.venv', 'venv', '__pycache__', '.cache', '.turbo']);

/* ── Lecture / sérialisation ── */
const parse = (s: string | null, d: any = null) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
export function locOut(l: any) {
  return { ...l, roles: parse(l.roles, []), proposed_roles: parse(l.proposed_roles, []), has_git: l.has_git == null ? null : !!l.has_git, git: parse(l.git) };
}
export function oneLocation(lid: number) {
  const l = get('SELECT * FROM locations WHERE id=?', lid);
  if (!l) throw notFound('Emplacement');
  return l;
}
export function listLocations(pid: number, includeRemoved = false) {
  return all(`SELECT * FROM locations WHERE project_id=? ${includeRemoved ? '' : 'AND removed_at IS NULL'} ORDER BY removed_at IS NOT NULL, id`, pid).map(locOut);
}

const roleList = z.array(z.string().trim().min(1).max(60)).max(12).transform((a) => [...new Set(a.map((r) => r.toLowerCase()))]);
const normPath = (p: string) => {
  const t = p.trim().replace(/[\\/]+$/, '');
  if (!path.isAbsolute(t)) throw new HttpError(400, `Chemin absolu requis : « ${p} »`);
  return path.normalize(t);
};

export const LocationCreate = z.object({
  path: z.string().min(2).max(500),
  name: z.string().max(120).default(''),
  description: z.string().max(4000).default(''),
  roles: roleList.default([]),
  status: z.enum(['active', 'temporary', 'archived']).default('active'),
  proposed_roles: roleList.optional(),
  proposal_note: z.string().max(4000).optional(),
  reason: z.string().max(500).optional(),
});
export const LocationUpdate = z.object({
  path: z.string().min(2).max(500),
  name: z.string().max(120),
  description: z.string().max(4000),
  roles: roleList,
  status: z.enum(['active', 'temporary', 'archived']),
  role_state: z.enum(['unidentified', 'proposed', 'confirmed']),
  proposed_roles: roleList,
  proposal_note: z.string().max(4000),
  reason: z.string().max(500),
}).partial();

const label = (l: any) => l.name || l.path;

export function createLocation(pid: number, input: unknown, actor = 'user') {
  if (!get('SELECT 1 FROM projects WHERE id=?', pid)) throw notFound('Projet');
  const d = LocationCreate.parse(input);
  const p = normPath(d.path);
  const dup = get('SELECT id, removed_at FROM locations WHERE project_id=? AND lower(path)=lower(?)', pid, p);
  if (dup && !dup.removed_at) throw new HttpError(409, 'Cet emplacement est déjà associé au projet', { id: dup.id });
  // Utilisateur : des rôles saisis sont confirmés. Claude : jamais confirmés, seulement proposés.
  const userRoles = actor === 'user' ? d.roles : [];
  const proposed = actor === 'user' ? d.proposed_roles ?? [] : [...new Set([...(d.proposed_roles ?? []), ...d.roles])];
  const state = userRoles.length ? 'confirmed' : proposed.length ? 'proposed' : 'unidentified';
  let lid: number;
  if (dup) {
    run(`UPDATE locations SET removed_at=NULL, name=?, description=?, roles=?, proposed_roles=?, proposal_note=?, role_state=?, status=? WHERE id=?`,
      d.name, d.description, JSON.stringify(userRoles), JSON.stringify(proposed), d.proposal_note ?? '', state, d.status, dup.id);
    lid = dup.id;
  } else {
    lid = Number(run(`INSERT INTO locations (project_id, path, name, description, roles, proposed_roles, proposal_note, role_state, status) VALUES (?,?,?,?,?,?,?,?,?)`,
      pid, p, d.name, d.description, JSON.stringify(userRoles), JSON.stringify(proposed), d.proposal_note ?? '', state, d.status).lastInsertRowid);
  }
  log({ project_id: pid, entity: 'location', entity_id: lid, action: 'create', actor, reason: d.reason,
    summary: `Emplacement ajouté : ${p}${userRoles.length ? ` (rôles : ${userRoles.join(', ')})` : proposed.length ? ` (rôles proposés : ${proposed.join(', ')})` : ''}` });
  return checkLocation(lid);
}

export function updateLocation(lid: number, input: unknown, actor = 'user') {
  const b = oneLocation(lid);
  const d = LocationUpdate.parse(input);
  const before = locOut(b);
  const set: Record<string, any> = {};
  if (d.path !== undefined) set.path = normPath(d.path);
  for (const k of ['name', 'description', 'proposal_note'] as const) if (d[k] !== undefined) set[k] = d[k];
  if (d.status !== undefined) set.status = d.status;

  if (actor !== 'user') {
    // Claude : ne peut ni confirmer, ni modifier des rôles confirmés, ni changer le chemin.
    if (d.roles !== undefined || d.role_state === 'confirmed') throw new HttpError(403, 'Seul l’utilisateur confirme ou modifie les rôles. Utilisez proposed_roles.');
    if (d.path !== undefined) throw new HttpError(403, 'Seul l’utilisateur modifie le chemin d’un emplacement.');
    if (d.proposed_roles !== undefined) {
      const same = before.role_state === 'confirmed' && JSON.stringify([...d.proposed_roles].sort()) === JSON.stringify([...before.roles].sort());
      set.proposed_roles = JSON.stringify(d.proposed_roles);
      if (!same) set.role_state = before.role_state === 'confirmed' ? 'confirmed' : d.proposed_roles.length ? 'proposed' : 'unidentified';
      // Une proposition qui diffère d'un rôle confirmé reste en attente sans toucher au rôle confirmé.
    }
  } else {
    if (d.roles !== undefined) { set.roles = JSON.stringify(d.roles); set.role_state = d.roles.length ? 'confirmed' : 'unidentified'; set.proposed_roles = '[]'; set.proposal_note = d.proposal_note ?? ''; }
    else if (d.role_state !== undefined) {
      if (d.role_state === 'confirmed') { // confirmer la proposition en cours
        if (!before.proposed_roles.length) throw new HttpError(400, 'Aucune proposition à confirmer');
        set.roles = JSON.stringify(before.proposed_roles); set.role_state = 'confirmed'; set.proposed_roles = '[]';
      } else set.role_state = d.role_state;
    }
    if (d.proposed_roles !== undefined) set.proposed_roles = JSON.stringify(d.proposed_roles);
  }
  const cols = Object.keys(set).filter((k) => set[k] !== b[k]);
  if (!cols.length) return before;
  run(`UPDATE locations SET ${cols.map((c) => `${c}=?`).join(',')} WHERE id=?`, ...cols.map((c) => set[c]), lid);
  const after = locOut(oneLocation(lid));
  const parts: string[] = [];
  if (cols.includes('roles')) parts.push(`rôles confirmés : ${after.roles.join(', ') || 'aucun'} (avant : ${before.roles.join(', ') || 'aucun'})`);
  if (cols.includes('proposed_roles') && after.proposed_roles.length) parts.push(`rôles proposés : ${after.proposed_roles.join(', ')}`);
  if (cols.includes('status')) parts.push(`statut : ${LOCATION_STATUS[after.status as keyof typeof LOCATION_STATUS]}`);
  if (cols.includes('path')) parts.push(`chemin : ${before.path} → ${after.path}`);
  const other = cols.filter((c) => ['name', 'description'].includes(c));
  if (other.length) parts.push(`${other.join(', ')} modifié(s)`);
  log({ project_id: b.project_id, entity: 'location', entity_id: lid, action: cols.includes('roles') ? 'confirm' : 'update', actor, reason: d.reason,
    summary: `Emplacement ${label(after)} — ${parts.join(' · ') || 'modifié'}` });
  return after;
}

/** Retrait logique : l'emplacement reste dans l'historique, aucun fichier n'est touché. */
export function removeLocation(lid: number, reason?: string, actor = 'user') {
  if (actor !== 'user') throw new HttpError(403, 'Seul l’utilisateur retire un emplacement.');
  const l = oneLocation(lid);
  if (l.removed_at) return locOut(l);
  run(`UPDATE locations SET removed_at=datetime('now') WHERE id=?`, lid);
  log({ project_id: l.project_id, entity: 'location', entity_id: lid, action: 'remove', actor, reason, summary: `Emplacement retiré du suivi : ${l.path} (aucun fichier supprimé)` });
  return locOut(oneLocation(lid));
}

/* ── Vérification (lecture seule) ── */
function git(cwd: string, args: string[]) {
  return execFileSync('git', ['--no-optional-locks', '-C', cwd, ...args], { encoding: 'utf8', timeout: 15000, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }).trim();
}
export function gitInfo(dir: string) {
  if (!existsSync(path.join(dir, '.git'))) return null;
  try {
    const head = git(dir, ['log', '-1', '--format=%H%x1f%cI%x1f%s']).split('\x1f');
    const porcelain = git(dir, ['status', '--porcelain', '--untracked-files=normal']);
    const lines = porcelain ? porcelain.split('\n') : [];
    let remote = '';
    try { remote = git(dir, ['remote', '-v']).split('\n')[0]?.split(/\s+/)[1] ?? ''; } catch { /* aucun dépôt distant */ }
    return {
      branch: git(dir, ['rev-parse', '--abbrev-ref', 'HEAD']),
      commits: Number(git(dir, ['rev-list', '--count', 'HEAD'])) || 0,
      head: head[0]?.slice(0, 12), head_date: head[1], head_subject: head[2],
      uncommitted: lines.filter((l) => !l.startsWith('??')).length,
      untracked: lines.filter((l) => l.startsWith('??')).length,
      remote: remote || null,
    };
  } catch (e: any) {
    return { error: `Historique Git illisible : ${String(e.message).slice(0, 200)}` };
  }
}

/** Parcours borné d'un dossier (sans suivre les liens), relatif à la racine. */
export function walk(root: string, { maxFiles = 50000, skip = SKIP_DIRS } = {}) {
  const files: { rel: string; size: number; mtime: number }[] = [];
  const skipped: string[] = [];
  let truncated = false;
  const stack = [''];
  while (stack.length) {
    const rel = stack.pop()!;
    let entries;
    try { entries = readdirSync(path.join(root, rel), { withFileTypes: true }); } catch { skipped.push(rel || '.'); continue; }
    for (const e of entries) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) { if (skip.has(e.name)) { skipped.push(r); continue; } stack.push(r); continue; }
      if (!e.isFile()) continue;
      if (files.length >= maxFiles) { truncated = true; break; }
      try { const st = lstatSync(path.join(root, r)); files.push({ rel: r, size: st.size, mtime: st.mtimeMs }); } catch { /* fichier disparu */ }
    }
    if (truncated) break;
  }
  return { files, skipped, truncated };
}

export function checkLocation(lid: number, actor = 'system') {
  const l = oneLocation(lid);
  const ok = existsSync(l.path) && (() => { try { return statSync(l.path).isDirectory(); } catch { return false; } })();
  if (!ok) {
    if (l.status !== 'inaccessible') {
      run(`UPDATE locations SET status='inaccessible', prev_status=?, checked_at=datetime('now') WHERE id=?`, l.status, lid);
      log({ project_id: l.project_id, entity: 'location', entity_id: lid, action: 'inaccessible', actor, summary: `Emplacement inaccessible : ${l.path}` });
    } else run(`UPDATE locations SET checked_at=datetime('now') WHERE id=?`, lid);
    return locOut(oneLocation(lid));
  }
  const g = gitInfo(l.path);
  const { files } = walk(l.path, { maxFiles: 20000 });
  const newest = files.reduce((m, f) => Math.max(m, f.mtime), 0);
  const lastMod = newest ? new Date(newest).toISOString().slice(0, 19).replace('T', ' ') : null;
  const restored = l.status === 'inaccessible';
  run(`UPDATE locations SET status=?, prev_status=NULL, checked_at=datetime('now'), last_modified=?, has_git=?, git=? WHERE id=?`,
    restored ? (l.prev_status ?? 'active') : l.status, lastMod, g ? 1 : 0, g ? JSON.stringify(g) : null, lid);
  if (restored) log({ project_id: l.project_id, entity: 'location', entity_id: lid, action: 'reachable', actor, summary: `Emplacement de nouveau accessible : ${l.path}` });
  else if (l.last_modified && lastMod && lastMod > l.last_modified) {
    log({ project_id: l.project_id, entity: 'location', entity_id: lid, action: 'changed', actor, summary: `Modifications détectées dans ${label(l)} (dernier fichier modifié : ${lastMod} UTC)` });
  }
  return locOut(oneLocation(lid));
}
export const checkProject = (pid: number, actor = 'system') => listLocations(pid).map((l) => checkLocation(l.id, actor));

/* ── Comparaison (lecture seule) ── */
function sha256(file: string): Promise<string> {
  return new Promise((res, rej) => {
    const h = createHash('sha256');
    createReadStream(file).on('data', (c) => h.update(c)).on('end', () => res(h.digest('hex'))).on('error', rej);
  });
}

const CompareInput = z.object({
  location_ids: z.array(z.number().int().positive()).min(2).max(8),
  subpath: z.string().max(300).default(''),
  max_hash_mb: z.number().min(1).max(20000).default(2048),
  list_limit: z.number().int().min(10).max(2000).default(200),
  title: z.string().max(200).default(''),
});

/**
 * Compare N emplacements : présence par fichier, empreintes SHA-256 (fichiers communs),
 * Git. Les dates ne servent qu'à titre indicatif, jamais comme preuve.
 */
export async function compareLocations(pid: number, input: unknown, actor = 'user') {
  const o = CompareInput.parse(input);
  if (o.subpath.includes('..')) throw new HttpError(400, 'subpath invalide');
  const locs = o.location_ids.map((x) => {
    const l = locOut(oneLocation(x));
    if (l.project_id !== pid) throw new HttpError(400, `Emplacement ${x} hors du projet`);
    return l;
  });
  const roots = locs.map((l) => path.join(l.path, o.subpath));
  const inv = roots.map((r) => (existsSync(r) ? walk(r) : null));
  const missing = locs.filter((_, i) => !inv[i]).map((l) => l.id);
  if (missing.length) throw new HttpError(409, `Emplacement(s) inaccessible(s) : ${missing.join(', ')}`);

  const maps = inv.map((v) => new Map(v!.files.map((f) => [f.rel.toLowerCase(), f])));
  const allKeys = new Set<string>(); maps.forEach((m) => m.forEach((_, k) => allKeys.add(k)));

  let hashedBytes = 0; let hashSkipped = 0;
  const budget = o.max_hash_mb * 1024 * 1024;
  const rows: { rel: string; present: boolean[]; hashes: (string | null)[]; sizes: (number | null)[]; mtimes: (number | null)[] }[] = [];
  for (const k of [...allKeys].sort()) {
    const ent = maps.map((m) => m.get(k) ?? null);
    const present = ent.map(Boolean);
    const hashes: (string | null)[] = ent.map(() => null);
    if (present.filter(Boolean).length >= 2) {
      const total = ent.reduce((s, e) => s + (e?.size ?? 0), 0);
      if (hashedBytes + total <= budget) {
        for (let i = 0; i < ent.length; i++) if (ent[i]) hashes[i] = await sha256(path.join(roots[i], ent[i]!.rel));
        hashedBytes += total;
      } else hashSkipped++;
    }
    rows.push({ rel: ent.find(Boolean)!.rel, present, hashes, sizes: ent.map((e) => e?.size ?? null), mtimes: ent.map((e) => e?.mtime ?? null) });
  }

  const common = rows.filter((r) => r.present.every(Boolean));
  const identical = common.filter((r) => r.hashes[0] && r.hashes.every((h) => h === r.hashes[0]));
  const differing = rows.filter((r) => r.present.filter(Boolean).length >= 2 && r.hashes.some(Boolean) && new Set(r.hashes.filter(Boolean)).size > 1);
  const unverified = rows.filter((r) => r.present.filter(Boolean).length >= 2 && !r.hashes.some(Boolean));
  const only = locs.map((_, i) => rows.filter((r) => r.present[i] && r.present.filter(Boolean).length === 1));
  const cap = <T,>(a: T[]) => a.slice(0, o.list_limit);
  const fmt = (ms: number | null) => (ms ? new Date(ms).toISOString().slice(0, 19).replace('T', ' ') : null);

  const report = {
    generated_at: new Date().toISOString(),
    subpath: o.subpath || null,
    locations: locs.map((l, i) => ({
      id: l.id, name: l.name, path: l.path, roles: l.roles, role_state: l.role_state,
      files: inv[i]!.files.length, bytes: inv[i]!.files.reduce((s, f) => s + f.size, 0), truncated: inv[i]!.truncated,
      skipped_dirs: inv[i]!.skipped.slice(0, 30), newest_file_mtime: fmt(Math.max(0, ...inv[i]!.files.map((f) => f.mtime))),
      git: gitInfo(roots[i]) ?? gitInfo(l.path),
    })),
    totals: { union: rows.length, common_all: common.length, identical_all: identical.length, differing: differing.length, not_hashed: unverified.length, hash_budget_skipped: hashSkipped, hashed_mb: Math.round(hashedBytes / 1048576) },
    only_in: locs.map((l, i) => ({ location_id: l.id, count: only[i].length, files: cap(only[i]).map((r) => ({ path: r.rel, size: r.sizes[i] })) })),
    differing: cap(differing).map((r) => ({
      path: r.rel,
      versions: locs.map((l, i) => (r.present[i] ? { location_id: l.id, sha256: r.hashes[i]?.slice(0, 16) ?? null, size: r.sizes[i], mtime: fmt(r.mtimes[i]) } : null)).filter(Boolean),
      groups: new Set(r.hashes.filter(Boolean)).size,
    })),
    notes: [
      'Les dates de modification sont indicatives : elles ne prouvent pas quelle version est la plus récente (copie, restauration, extraction d’archive les modifient).',
      'Un commit plus récent ne prouve ni que le dossier contient toutes les dernières modifications, ni que le code fonctionne.',
      'Dossiers ignorés : ' + [...SKIP_DIRS].join(', ') + '.',
      ...(hashSkipped ? [`${hashSkipped} fichier(s) commun(s) non hachés (budget de ${o.max_hash_mb} Mo atteint) : relancer avec max_hash_mb plus grand ou un subpath.`] : []),
    ],
  };
  const rid = Number(run(`INSERT INTO location_reports (project_id, location_ids, title, report, actor) VALUES (?,?,?,?,?)`,
    pid, JSON.stringify(o.location_ids), o.title || `Comparaison de ${locs.map(label).join(' / ')}`, JSON.stringify(report), actor).lastInsertRowid);
  log({ project_id: pid, entity: 'location_report', entity_id: rid, action: 'compare', actor,
    summary: `Comparaison de ${locs.length} emplacements : ${report.totals.differing} fichier(s) différent(s), ${only.map((x) => x.length).reduce((a, b) => a + b, 0)} présent(s) dans un seul emplacement` });
  return { id: rid, ...report };
}

/** Rapport rédigé par Claude (analyse croisée Git / empreintes / documentation). */
const ReportInput = z.object({ location_ids: z.array(z.number().int().positive()).min(1).max(20), title: z.string().min(1).max(200), report: z.record(z.string(), z.any()) });
export function saveReport(pid: number, input: unknown, actor = 'claude') {
  const o = ReportInput.parse(input);
  for (const x of o.location_ids) if (oneLocation(x).project_id !== pid) throw new HttpError(400, `Emplacement ${x} hors du projet`);
  const rid = Number(run(`INSERT INTO location_reports (project_id, location_ids, title, report, actor) VALUES (?,?,?,?,?)`, pid, JSON.stringify(o.location_ids), o.title, JSON.stringify(o.report), actor).lastInsertRowid);
  log({ project_id: pid, entity: 'location_report', entity_id: rid, action: 'report', actor, summary: `Rapport d’emplacements : ${o.title}` });
  return { id: rid };
}
export const listReports = (pid: number) => all(`SELECT id, location_ids, title, actor, created_at FROM location_reports WHERE project_id=? ORDER BY id DESC LIMIT 50`, pid)
  .map((r) => ({ ...r, location_ids: JSON.parse(r.location_ids) }));
export function getReport(rid: number) {
  const r = get('SELECT * FROM location_reports WHERE id=?', rid);
  if (!r) throw notFound('Rapport');
  return { ...r, location_ids: JSON.parse(r.location_ids), report: JSON.parse(r.report) };
}

/** Résumé compact pour le contexte Claude. */
export function locationsContext(pid: number) {
  const locs = listLocations(pid);
  return locs.map((l) => ({
    id: l.id, path: l.path, ...(l.name ? { name: l.name } : {}), ...(l.description ? { description: l.description.slice(0, 200) } : {}),
    roles: l.roles, role_state: l.role_state, ...(l.proposed_roles.length ? { proposed_roles: l.proposed_roles } : {}),
    status: l.status, checked_at: l.checked_at, last_modified: l.last_modified,
    ...(l.git && !l.git.error ? { git: { commits: l.git.commits, head: l.git.head, head_date: l.git.head_date, uncommitted: l.git.uncommitted, untracked: l.git.untracked } } : {}),
  }));
}

/* ── Routes (interface utilisateur) ── */
export const locations = Router();
locations.get('/projects/:pid/locations', wrap((req) => listLocations(id(req.params.pid), req.query.removed === '1')));
locations.post('/projects/:pid/locations', wrap((req, res) => { res.status(201); return createLocation(id(req.params.pid), req.body); }));
locations.post('/projects/:pid/locations/check', wrap((req) => checkProject(id(req.params.pid), 'user')));
locations.post('/projects/:pid/locations/compare', wrap(async (req) => compareLocations(id(req.params.pid), req.body)));
locations.get('/projects/:pid/location-reports', wrap((req) => listReports(id(req.params.pid))));
locations.get('/location-reports/:id', wrap((req) => getReport(id(req.params.id))));
locations.patch('/locations/:id', wrap((req) => updateLocation(id(req.params.id), req.body)));
locations.post('/locations/:id/check', wrap((req) => checkLocation(id(req.params.id), 'user')));
locations.post('/locations/:id/remove', wrap((req) => removeLocation(id(req.params.id), req.body?.reason)));
locations.post('/locations/:id/restore', wrap((req) => {
  const l = oneLocation(id(req.params.id));
  run('UPDATE locations SET removed_at=NULL WHERE id=?', l.id);
  log({ project_id: l.project_id, entity: 'location', entity_id: l.id, action: 'restore', summary: `Emplacement de nouveau suivi : ${l.path}` });
  return checkLocation(l.id, 'user');
}));
locations.get('/locations/:id/history', wrap((req) => all(`SELECT * FROM activity WHERE entity='location' AND entity_id=? ORDER BY id DESC`, id(req.params.id))));
export { ROLE_STATE as LOC_ROLE_STATE, tx };
