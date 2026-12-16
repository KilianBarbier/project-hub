import { Router } from 'express';
import { z } from 'zod';
import { all, get, run, log, tx } from '../db.ts';
import { wrap, id, HttpError, notFound } from '../http.ts';
import { entity, reject } from '../crud.ts';
import { maturityOf } from '../summary.ts';
import {
  TASK_STATUS, PHASE_STATUS, PRIORITY, FEATURE_STATUS, ISSUE_KIND, ISSUE_STATUS, SEVERITY, REQUEST_STATUS, MATURITY_STATUS, MATURITY_DIMENSIONS, keys,
} from '../../shared/constants.ts';

const str = (max = 2000) => z.string().max(max);
const ref = z.number().int().positive().nullable();
const reason = { reason: str(500).optional() };
const partial = (o: z.ZodRawShape) => z.object(o).partial().extend(reason);
const create = (o: z.ZodRawShape, req: string) => z.object(o).partial().required({ [req]: true } as any).extend(reason);

/* ── Phases ── */
const phaseShape = {
  name: z.string().trim().min(1).max(160), description: str(), status: z.enum(keys(PHASE_STATUS)), criteria: str(4000),
  position: z.number().int(), depends_on: ref,
};
export const phases = entity({
  table: 'phases', entity: 'phase', noun: 'Phase', titleField: 'name', touch: false,
  create: create(phaseShape, 'name'), update: partial(phaseShape), statusLabels: PHASE_STATUS, orderBy: 'position, id',
});

/* ── Tâches ── */
const taskShape = {
  title: z.string().trim().min(1).max(200), description: str(4000), status: z.enum(keys(TASK_STATUS)), priority: z.enum(keys(PRIORITY)),
  estimate: str(40), criteria: str(4000), criteria_met: z.boolean(), phase_id: ref, request_id: ref, position: z.number().int(),
};
export const tasks = entity({
  table: 'tasks', entity: 'task', noun: 'Tâche', titleField: 'title',
  create: create(taskShape, 'title'), update: partial(taskShape), statusLabels: TASK_STATUS, orderBy: 'position, id',
  rules: (_b, n) => {
    if (n.status === 'done' && (n.criteria ?? '').trim() && !n.criteria_met) {
      reject('Une tâche ne peut être terminée que lorsque ses critères de validation sont satisfaits. Cochez « Critères satisfaits » ou retirez les critères.');
    }
  },
});

/** Tâches enrichies : dépendances et blocage par dépendance non terminée. */
export function tasksWithDeps(pid: number): any[] {
  const list = tasks.list(pid);
  const deps = all(`SELECT d.task_id, d.depends_on FROM task_deps d JOIN tasks t ON t.id=d.task_id WHERE t.project_id=?`, pid);
  const byId = new Map(list.map((t) => [t.id, t]));
  return list.map((t) => {
    const on = deps.filter((d) => d.task_id === t.id).map((d) => d.depends_on);
    const waiting = on.filter((x) => byId.get(x)?.status !== 'done');
    return { ...t, criteria_met: !!t.criteria_met, depends_on: on, blocked_by: t.status === 'done' ? [] : waiting };
  });
}

export function setTaskDeps(tid: number, dependsOn: number[], actor = 'user') {
  const t = tasks.one(tid);
  const ids = [...new Set(dependsOn)].filter((x) => x !== tid);
  for (const d of ids) {
    const o = get('SELECT project_id FROM tasks WHERE id=?', d);
    if (!o || o.project_id !== t.project_id) throw new HttpError(400, `Tâche ${d} introuvable dans ce projet`);
  }
  // détection de cycle
  const edges = all(`SELECT d.task_id, d.depends_on FROM task_deps d JOIN tasks t ON t.id=d.task_id WHERE t.project_id=? AND d.task_id!=?`, t.project_id, tid);
  const next = new Map<number, number[]>();
  for (const e of edges) next.set(e.task_id, [...(next.get(e.task_id) ?? []), e.depends_on]);
  next.set(tid, ids);
  const seen = new Set<number>();
  const stack = [...ids];
  while (stack.length) {
    const x = stack.pop()!;
    if (x === tid) reject('Dépendance circulaire : cette tâche dépendrait d’elle-même');
    if (seen.has(x)) continue;
    seen.add(x);
    stack.push(...(next.get(x) ?? []));
  }
  tx(() => {
    run('DELETE FROM task_deps WHERE task_id=?', tid);
    for (const d of ids) run('INSERT INTO task_deps (task_id, depends_on) VALUES (?,?)', tid, d);
    log({ project_id: t.project_id, entity: 'task', entity_id: tid, action: 'deps', actor,
      summary: ids.length ? `Tâche « ${t.title} » : dépendances mises à jour (${ids.length})` : `Tâche « ${t.title} » : dépendances retirées` });
  });
}

/* ── Fonctionnalités ── */
const featureShape = {
  name: z.string().trim().min(1).max(200), description: str(4000), category: str(60), priority: z.enum(keys(PRIORITY)),
  status: z.enum(keys(FEATURE_STATUS)), phase_id: ref, criteria: str(4000), notes: str(8000),
};
export const features = entity({
  table: 'features', entity: 'feature', noun: 'Fonctionnalité', titleField: 'name',
  create: create(featureShape, 'name'), update: partial(featureShape), statusLabels: FEATURE_STATUS,
  orderBy: "CASE priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, id",
});

/* ── Problèmes ── */
const issueShape = {
  title: z.string().trim().min(1).max(200), description: str(4000), plain: str(1000), kind: z.enum(keys(ISSUE_KIND)),
  severity: z.enum(keys(SEVERITY)), priority: z.enum(keys(PRIORITY)), status: z.enum(keys(ISSUE_STATUS)),
  feature_id: ref, module: str(120), solution: str(4000), notes: str(8000),
};
export const issues = entity({
  table: 'issues', entity: 'issue', noun: 'Problème', titleField: 'title', masc: true,
  create: create(issueShape, 'title'), update: partial(issueShape), statusLabels: ISSUE_STATUS,
  orderBy: "status IN ('verified','closed'), CASE severity WHEN 'critical' THEN 0 WHEN 'major' THEN 1 WHEN 'moderate' THEN 2 ELSE 3 END, id DESC",
  rules: (b, n) => {
    if (n.kind === 'security' && n.status === 'closed' && b && b.status !== 'verified' && b.status !== 'closed') {
      reject('Un problème de sécurité doit être vérifié avant d’être fermé. Passez-le d’abord au statut « Vérifié ».');
    }
  },
});

/* ── Demandes de chantier ── */
const requestShape = {
  title: z.string().trim().min(1, 'Titre obligatoire').max(200), description: str(8000), category: str(60),
  priority: z.union([z.enum(keys(PRIORITY)), z.literal('')]), status: z.enum(keys(REQUEST_STATUS)),
};
export const requests = entity({
  table: 'requests', entity: 'request', noun: 'Demande', titleField: 'title',
  create: create(requestShape, 'title'), update: partial(requestShape), statusLabels: REQUEST_STATUS, orderBy: 'id DESC',
});

export const Analysis = z.object({
  understanding: str(4000), feasibility: str(2000), value: str(2000), difficulty: z.enum(['faible', 'moyenne', 'élevée']),
  dependencies: str(2000).default(''), risks: str(2000).default(''), impacts: str(2000).default(''), conflicts: str(2000).default(''),
  implementation: str(6000), roadmap: str(2000).default(''),
  suggested_priority: z.enum(keys(PRIORITY)).optional(), suggested_phase_id: ref.optional(),
  suggested_tasks: z.array(z.object({ title: z.string().min(1).max(200), description: str(4000).default(''), priority: z.enum(keys(PRIORITY)).default('medium') })).max(30).default([]),
});

export function setAnalysis(rid: number, input: unknown, actor = 'user') {
  const r = requests.one(rid);
  const a = Analysis.parse(input);
  run(`UPDATE requests SET analysis=?, status=CASE WHEN status IN ('new','to_analyze') THEN 'to_validate' ELSE status END, updated_at=datetime('now') WHERE id=?`,
    JSON.stringify({ ...a, by: actor, at: new Date().toISOString() }), rid);
  log({ project_id: r.project_id, entity: 'request', entity_id: rid, action: 'analysis', actor, summary: `Demande « ${r.title} » analysée — en attente de validation` });
  return requestOut(requests.one(rid));
}

const Convert = z.object({
  tasks: z.array(z.object({ title: z.string().trim().min(1).max(200), description: str(4000).default(''), priority: z.enum(keys(PRIORITY)).default('medium'), phase_id: ref.default(null) })).min(1).max(30),
  reason: str(500).optional(),
});

/** Validation humaine : la demande acceptée devient des tâches liées. */
export function convertRequest(rid: number, input: unknown, actor = 'user') {
  const r = requests.one(rid);
  if (r.status === 'rejected') reject('Cette demande a été refusée. Remettez-la « À valider » avant de la planifier.');
  const { tasks: list, reason } = Convert.parse(input);
  return tx(() => {
    const created = list.map((t) => tasks.create(r.project_id, { ...t, request_id: rid }, actor));
    run(`UPDATE requests SET status='planned', updated_at=datetime('now') WHERE id=?`, rid);
    log({ project_id: r.project_id, entity: 'request', entity_id: rid, action: 'accept', reason, actor,
      summary: `Demande « ${r.title} » acceptée et planifiée (${created.length} tâche${created.length > 1 ? 's' : ''})` });
    return requestOut(requests.one(rid));
  });
}

export function requestOut(r: any) {
  return { ...r, analysis: r.analysis ? JSON.parse(r.analysis) : null, tasks: all('SELECT id, title, status FROM tasks WHERE request_id=?', r.id) };
}

/* ── Maturité ── */
const MaturityUpdate = z.object({ status: z.enum(keys(MATURITY_STATUS)), note: str(2000).optional(), reason: str(500).optional() });
export function setMaturity(pid: number, dim: string, input: unknown, actor = 'user') {
  const d = MATURITY_DIMENSIONS.find((x) => x.key === dim);
  if (!d) throw new HttpError(400, `Dimension inconnue : ${dim}`);
  if (!get('SELECT 1 FROM projects WHERE id=?', pid)) throw notFound('Projet');
  const { status, note, reason } = MaturityUpdate.parse(input);
  const before = get('SELECT status FROM maturity WHERE project_id=? AND dimension=?', pid, dim);
  run(`INSERT INTO maturity (project_id, dimension, status, note) VALUES (?,?,?,?)
       ON CONFLICT(project_id, dimension) DO UPDATE SET status=excluded.status, note=COALESCE(?, note)`, pid, dim, status, note ?? '', note ?? null);
  if ((before?.status ?? 'not_started') !== status) {
    log({ project_id: pid, entity: 'maturity', action: 'status', reason, actor, summary: `Maturité — ${d.label} : ${MATURITY_STATUS[status]}` });
  }
  // Si le projet était déclaré prêt et qu'un critère bloquant n'est plus validé, on le redescend.
  const p = get('SELECT release_stage FROM projects WHERE id=?', pid)!;
  const m = maturityOf(pid);
  if (p.release_stage === 'ready' && !m.ready) {
    run(`UPDATE projects SET release_stage='verifying' WHERE id=?`, pid);
    log({ project_id: pid, entity: 'project', entity_id: pid, action: 'release', actor: 'system', summary: 'Étape de publication : retour à « Vérifications en cours » (critère bloquant rouvert)' });
  }
  return m;
}

/* ── Routes ── */
export const entities = Router();

entities.get('/projects/:pid/phases', wrap((req) => phases.list(id(req.params.pid))));
entities.post('/projects/:pid/phases', wrap((req, res) => { res.status(201); return phases.create(id(req.params.pid), req.body); }));
entities.patch('/phases/:id', wrap((req) => phases.update(id(req.params.id), req.body)));
entities.delete('/phases/:id', wrap((req) => phases.remove(id(req.params.id))));

entities.get('/projects/:pid/tasks', wrap((req) => tasksWithDeps(id(req.params.pid))));
entities.post('/projects/:pid/tasks', wrap((req, res) => {
  const { depends_on, ...body } = req.body ?? {};
  const t = tasks.create(id(req.params.pid), body);
  if (Array.isArray(depends_on) && depends_on.length) setTaskDeps(t.id, depends_on);
  res.status(201); return t;
}));
entities.patch('/tasks/:id', wrap((req) => {
  const { depends_on, ...body } = req.body ?? {};
  const tid = id(req.params.id);
  const t = Object.keys(body).length ? tasks.update(tid, body) : tasks.one(tid);
  if (Array.isArray(depends_on)) setTaskDeps(tid, depends_on);
  return t;
}));
entities.delete('/tasks/:id', wrap((req) => tasks.remove(id(req.params.id))));

entities.get('/projects/:pid/features', wrap((req) => features.list(id(req.params.pid))));
entities.post('/projects/:pid/features', wrap((req, res) => { res.status(201); return features.create(id(req.params.pid), req.body); }));
entities.patch('/features/:id', wrap((req) => features.update(id(req.params.id), req.body)));
entities.delete('/features/:id', wrap((req) => features.remove(id(req.params.id))));
entities.get('/features/:id/history', wrap((req) => all(`SELECT * FROM activity WHERE entity='feature' AND entity_id=? ORDER BY id DESC`, id(req.params.id))));

entities.get('/projects/:pid/issues', wrap((req) => issues.list(id(req.params.pid))));
entities.post('/projects/:pid/issues', wrap((req, res) => { res.status(201); return issues.create(id(req.params.pid), req.body); }));
entities.patch('/issues/:id', wrap((req) => issues.update(id(req.params.id), req.body)));
entities.delete('/issues/:id', wrap((req) => issues.remove(id(req.params.id))));

entities.get('/projects/:pid/requests', wrap((req) => requests.list(id(req.params.pid)).map(requestOut)));
entities.get('/requests', wrap(() => all(`SELECT r.*, p.name project_name FROM requests r JOIN projects p ON p.id=r.project_id ORDER BY r.id DESC`).map(requestOut)));
entities.post('/projects/:pid/requests', wrap((req, res) => { res.status(201); return requestOut(requests.create(id(req.params.pid), req.body)); }));
entities.patch('/requests/:id', wrap((req) => requestOut(requests.update(id(req.params.id), req.body))));
entities.put('/requests/:id/analysis', wrap((req) => setAnalysis(id(req.params.id), req.body)));
entities.post('/requests/:id/convert', wrap((req) => convertRequest(id(req.params.id), req.body)));
entities.get('/requests/:id/history', wrap((req) => all(`SELECT * FROM activity WHERE entity='request' AND entity_id=? ORDER BY id DESC`, id(req.params.id))));
// Pas de DELETE pour les demandes : elles restent conservées, même refusées.

entities.get('/projects/:pid/maturity', wrap((req) => maturityOf(id(req.params.pid))));
entities.put('/projects/:pid/maturity/:dim', wrap((req) => setMaturity(id(req.params.pid), String(req.params.dim), req.body)));
