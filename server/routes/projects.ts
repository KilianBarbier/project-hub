import { Router } from 'express';
import { z } from 'zod';
import { all, get, run, log, tx } from '../db.ts';
import { wrap, parse, id, notFound, HttpError } from '../http.ts';
import { summarize } from '../summary.ts';
import { PROJECT_STATUS, RELEASE_STAGE, keys } from '../../shared/constants.ts';

const base = {
  name: z.string().trim().min(1, 'Nom obligatoire').max(120),
  description: z.string().max(2000),
  category: z.string().max(60),
  status: z.enum(keys(PROJECT_STATUS)),
  release_stage: z.enum(keys(RELEASE_STAGE)),
  version: z.string().max(40),
  goal: z.string().max(2000),
  notes: z.string().max(20000),
  path: z.string().max(500),
};
export const ProjectCreate = z.object(base).partial().required({ name: true });
export const ProjectUpdate = z.object(base).partial().extend({ reason: z.string().max(500).optional() });

export function getProject(pid: number) {
  const p = get('SELECT * FROM projects WHERE id=?', pid);
  if (!p) throw notFound('Projet');
  return p;
}

export function createProject(input: z.infer<typeof ProjectCreate>, actor = 'user') {
  const cols = Object.keys(input);
  const r = run(`INSERT INTO projects (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, ...cols.map((c) => (input as any)[c]));
  const pid = Number(r.lastInsertRowid);
  log({ project_id: pid, entity: 'project', entity_id: pid, action: 'create', summary: `Projet « ${input.name} » créé`, actor });
  // Compatibilité : un chemin unique fourni à la création devient un emplacement au rôle non identifié.
  if (input.path?.trim()) run(`INSERT INTO locations (project_id, path) VALUES (?, ?)`, pid, input.path.trim());
  return getProject(pid);
}

export function updateProject(pid: number, input: z.infer<typeof ProjectUpdate>, actor = 'user') {
  const before = getProject(pid);
  const { reason, ...fields } = input;
  if (fields.release_stage && ['ready', 'released'].includes(fields.release_stage) && before.release_stage !== fields.release_stage) {
    const m = summarize(before).maturity;
    if (!m.ready) throw new HttpError(409, 'Publication impossible : des critères bloquants restent ouverts', m.blockers);
  }
  const cols = Object.keys(fields).filter((k) => (fields as any)[k] !== undefined && (fields as any)[k] !== before[k]);
  if (!cols.length) return before;
  run(`UPDATE projects SET ${cols.map((c) => `${c}=?`).join(',')}, updated_at=datetime('now') WHERE id=?`, ...cols.map((c) => (fields as any)[c]), pid);
  if (cols.includes('status')) {
    log({ project_id: pid, entity: 'project', entity_id: pid, action: 'status', reason, actor,
      summary: `Statut : ${PROJECT_STATUS[before.status as keyof typeof PROJECT_STATUS]} → ${PROJECT_STATUS[fields.status!]}` });
  }
  if (cols.includes('release_stage')) {
    log({ project_id: pid, entity: 'project', entity_id: pid, action: 'release', reason, actor,
      summary: `Étape de publication : ${RELEASE_STAGE[fields.release_stage!]}` });
  }
  const other = cols.filter((c) => c !== 'status' && c !== 'release_stage');
  if (other.length) log({ project_id: pid, entity: 'project', entity_id: pid, action: 'update', reason, actor, summary: `Fiche projet modifiée (${other.join(', ')})` });
  return getProject(pid);
}

export const projects = Router();

projects.get('/', wrap((req) => {
  const includeArchived = req.query.archived === '1';
  const rows = all(`SELECT * FROM projects ${includeArchived ? '' : "WHERE status!='archived'"} ORDER BY updated_at DESC`);
  return rows.map((p) => ({ ...p, summary: summarize(p) }));
}));

projects.post('/', wrap((req, res) => { res.status(201); return createProject(parse(ProjectCreate, req.body)); }));

projects.get('/:id', wrap((req) => {
  const p = getProject(id(req.params.id));
  const loc = get(`SELECT COUNT(*) n, SUM(role_state!='confirmed') u FROM locations WHERE project_id=? AND removed_at IS NULL`, p.id)!;
  return { ...p, summary: summarize(p), locations_count: loc.n, locations_unconfirmed: loc.u ?? 0 };
}));

projects.patch('/:id', wrap((req) => updateProject(id(req.params.id), parse(ProjectUpdate, req.body))));

projects.delete('/:id', wrap((req) => {
  const p = getProject(id(req.params.id));
  if (p.status !== 'archived') throw new HttpError(409, "Archivez d'abord le projet avant de le supprimer");
  if (req.query.confirm !== p.name) throw new HttpError(400, 'Confirmation requise : passez ?confirm=<nom exact du projet>');
  tx(() => {
    run('DELETE FROM projects WHERE id=?', p.id);
    log({ entity: 'project', entity_id: p.id, action: 'delete', summary: `Projet « ${p.name} » supprimé définitivement` });
  });
  return { ok: true };
}));

projects.get('/:id/activity', wrap((req) => {
  const pid = id(req.params.id);
  const limit = Math.min(Number(req.query.limit) || 50, 500);
  return all('SELECT * FROM activity WHERE project_id=? ORDER BY id DESC LIMIT ?', pid, limit);
}));
