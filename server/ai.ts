import { Router, Request, Response, NextFunction } from 'express';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { all, get, run, log, tx, DATA_DIR } from './db.ts';
import { wrap, id, HttpError, notFound } from './http.ts';
import { summarize } from './summary.ts';
import { getProject, createProject, updateProject, ProjectCreate } from './routes/projects.ts';
import { phases, tasks, features, issues, requests, setTaskDeps, setAnalysis, setMaturity, tasksWithDeps, requestOut } from './routes/entities.ts';
import { HELP } from './ai-help.ts';
import { startSession, recordSync, recovery, SessionInfo } from './sessions.ts';
import { createMemory, updateMemory, recall, search, brief, full, detail, quality, counts, topics, sessionsList, assertNoSecret } from './memory.ts';
import { APP_VERSION, API_VERSION } from './version.ts';
import { githubContext, listRepos, listLinks, githubSignals, syncProject, createLink } from './github.ts';
import { locationsContext, listLocations, createLocation, updateLocation, checkProject, compareLocations, saveReport, getReport, listReports } from './locations.ts';

/* ── Jeton d'accès ── */
export const TOKEN_PATH = path.join(DATA_DIR, 'token.txt');
export function token() {
  if (!existsSync(TOKEN_PATH)) writeFileSync(TOKEN_PATH, randomBytes(24).toString('hex'), { mode: 0o600 });
  return readFileSync(TOKEN_PATH, 'utf8').trim();
}
function requireToken(req: Request, res: Response, next: NextFunction) {
  if (req.path === '/help' || req.path === '/ping') return next();
  const got = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '') || String(req.headers['x-ph-token'] ?? '');
  const exp = token();
  const ok = got.length === exp.length && timingSafeEqual(Buffer.from(got), Buffer.from(exp));
  if (!ok) return res.status(401).json({ error: `Jeton manquant ou invalide. Lire ${TOKEN_PATH} et envoyer « Authorization: Bearer <jeton> ».` });
  next();
}

const ACTOR = 'claude';
const short = (s: string, n = 240) => (s && s.length > n ? s.slice(0, n) + '…' : s);

/* ── Contexte compact (économie de tokens) ── */
export function context(pid: number, sessionId?: number) {
  const p = getProject(pid);
  const s = summarize(p);
  const phs = phases.list(pid);
  const tks = tasksWithDeps(pid);
  const cur = s.current_phase;
  const open = tks.filter((t) => t.status !== 'done');
  return {
    project: { id: p.id, name: p.name, goal: p.goal, status: p.status, release_stage: p.release_stage, version: p.version, description: p.description },
    locations: locationsContext(pid),
    location_actions: locationActions(pid),
    github: githubContext(pid),
    ...(sessionId ? { session_id: sessionId } : {}),
    recovery: recovery(pid, sessionId),
    state: { progress: s.progress, health: s.health, signals: s.signals.map((x) => x.text), tasks: s.tasks },
    phases: phs.map((ph) => ({ id: ph.id, name: ph.name, status: ph.status, ...(ph.id === cur?.id && ph.criteria ? { criteria: ph.criteria } : {}) })),
    next_tasks: open
      .sort((a, b) => Number(b.phase_id === cur?.id) - Number(a.phase_id === cur?.id) || Number(b.status === 'in_progress') - Number(a.status === 'in_progress'))
      .slice(0, 12)
      .map((t) => ({ id: t.id, title: t.title, status: t.status, priority: t.priority, phase_id: t.phase_id, ...(t.criteria ? { criteria: short(t.criteria), criteria_met: t.criteria_met } : {}), ...(t.blocked_by.length ? { blocked_by: t.blocked_by } : {}) })),
    open_tasks_total: open.length,
    features: features.list(pid).filter((f) => f.status !== 'validated').map((f) => ({ id: f.id, name: f.name, status: f.status, priority: f.priority })),
    features_validated: get(`SELECT COUNT(*) n FROM features WHERE project_id=? AND status='validated'`, pid)!.n,
    open_issues: issues.list(pid).filter((i) => !['verified', 'closed'].includes(i.status)).map((i) => ({ id: i.id, title: i.title, kind: i.kind, severity: i.severity, status: i.status })),
    requests: requests.list(pid).filter((r) => ['new', 'to_analyze', 'accepted', 'planned', 'in_progress'].includes(r.status)).map((r) => ({ id: r.id, title: r.title, status: r.status, ...(r.status === 'new' || r.status === 'to_analyze' ? { description: short(r.description, 400) } : {}) })),
    maturity_blockers: s.maturity.blockers,
    pending_proposals: all(`SELECT id, kind, title FROM proposals WHERE project_id=? AND status='pending'`, pid),
    recent: all(`SELECT created_at at, summary, actor FROM activity WHERE project_id=? ORDER BY id DESC LIMIT 8`, pid),
  };
}

/**
 * Contexte initial minimal (≈1-2 Ko) : de quoi démarrer, rien de plus. Le reste se demande (recall, get).
 * Les listes sont tronquées et les champs vides omis.
 */
export function compactContext(pid: number, sessionId?: number) {
  const p = getProject(pid);
  const s = summarize(p);
  const tks = tasksWithDeps(pid).filter((t) => t.status !== 'done');
  const cur = s.current_phase;
  const line = (t: any) => `#${t.id} ${t.title}${t.status !== 'todo' ? ` [${t.status}]` : ''}`;
  const next = tks.filter((t) => t.status === 'todo' && !t.blocked_by.length)
    .sort((a, b) => Number(b.phase_id === cur?.id) - Number(a.phase_id === cur?.id)).slice(0, 5).map(line);
  const blocked = tks.filter((t) => t.status === 'blocked' || t.blocked_by.length).slice(0, 4).map(line);
  const serious = all(`SELECT id, title, severity FROM issues WHERE project_id=? AND status NOT IN ('verified','closed','fixed') AND severity IN ('critical','major') ORDER BY severity='critical' DESC, id DESC LIMIT 4`, pid)
    .map((i) => `#${i.id} ${i.title} [${i.severity}]`);
  const decisions = all(`SELECT * FROM memory WHERE project_id=? AND kind='decision' AND status IN ('active','disputed') ORDER BY id DESC LIMIT 3`, pid).map((m) => `#${m.id} ${m.title} (${brief(m).trust})`);
  const mc = counts(pid);
  const attention = [
    ...locationActions(pid),
    ...((g) => g ? g.signals ?? [] : [])(githubContext(pid) as any).slice(0, 2).map((x: any) => typeof x === 'string' ? x : x.text),
  ];
  const pend = get(`SELECT COUNT(*) n FROM proposals WHERE project_id=? AND status='pending'`, pid)!.n;
  if (pend) attention.push(`${pend} proposition(s) en attente de l'utilisateur : ne pas reproposer`);
  if (mc.disputed) attention.push(`${mc.disputed} information(s) contradictoire(s) en mémoire : à trancher par l'utilisateur`);
  const o: Record<string, unknown> = {
    project: { id: p.id, name: p.name, status: p.status, stage: p.release_stage, ...(p.goal ? { goal: short(p.goal, 200) } : {}) },
    ...(sessionId ? { session_id: sessionId } : {}),
    state: { health: s.health, progress: s.progress, ...(cur ? { phase: cur.name } : {}), signals: s.signals.slice(0, 3).map((x) => x.text) },
    recovery: recovery(pid, sessionId, true),
  };
  const inProg = tks.filter((t) => t.status === 'in_progress').slice(0, 5).map(line);
  if (inProg.length) o.in_progress = inProg;
  if (next.length) o.next = next;
  if (blocked.length || serious.length) o.blockers = [...blocked, ...serious];
  if (decisions.length) o.recent_decisions = decisions;
  o.memory = { items: mc.live, ...(mc.live ? { topics: topics(pid) } : {}) };
  if (attention.length) o.attention = attention;
  return o;
}

/** Ce que Claude doit faire sur les emplacements en début de session (vide = rien à demander). */
function locationActions(pid: number) {
  const locs = listLocations(pid);
  const out: string[] = [];
  const unid = locs.filter((l) => l.role_state === 'unidentified');
  const prop = locs.filter((l) => l.role_state === 'proposed');
  const gone = locs.filter((l) => l.status === 'inaccessible');
  const stale = locs.filter((l) => !l.checked_at || Date.now() - Date.parse(l.checked_at.replace(' ', 'T') + 'Z') > 864e5);
  if (stale.length) out.push(`Vérifier les emplacements (${stale.map((l) => l.id).join(', ')}) : POST /projects/${pid}/locations/check`);
  if (gone.length) out.push(`Signaler à l'utilisateur les emplacements inaccessibles : ${gone.map((l) => l.path).join(' ; ')}`);
  if (unid.length) out.push(`Examiner et proposer un rôle (proposed_roles) pour : ${unid.map((l) => l.path).join(' ; ')}, puis demander confirmation`);
  if (prop.length) out.push(`Rôles proposés en attente de confirmation par l'utilisateur : ${prop.map((l) => l.path).join(' ; ')} (ne pas reproposer)`);
  return out;
}

/* ── Synchronisation groupée ── */
const Op = z.object({
  op: z.enum(['create', 'update', 'note', 'deps', 'maturity', 'analysis']),
  type: z.enum(['project', 'phase', 'task', 'feature', 'issue', 'request', 'location', 'github_link', 'memory']).optional(),
  id: z.union([z.number().int().positive(), z.string().regex(/^\$\w+$/)]).optional(),
  ref: z.string().regex(/^\w+$/).optional(),
  data: z.record(z.string(), z.any()).default({}),
  reason: z.string().max(500).optional(),
  evidence: z.string().max(2000).optional(),
});
export const SyncBody = z.object({ project_id: z.number().int().positive(), ops: z.array(Op).max(200).default([]), dry_run: z.boolean().optional(),
  session_id: z.number().int().positive().optional(), agent: z.string().max(60).optional(), end_session: z.boolean().optional(), summary: z.string().max(2000).optional(),
  session: SessionInfo.optional() })
  .refine((b) => b.ops.length || b.end_session, 'ops vide : rien à synchroniser');

const ENT = { phase: phases, task: tasks, feature: features, issue: issues, request: requests } as const;

/**
 * Applique un lot d'opérations dans une seule transaction (tout ou rien).
 * `approved` = opérations validées par l'utilisateur (propositions acceptées) : lève les restrictions IA.
 */
export function applyOps(pid: number, ops: z.infer<typeof Op>[], { approved = false, dryRun = false } = {}) {
  getProject(pid);
  const refs = new Map<string, number>();
  const resolve = (v: any): any => {
    if (typeof v === 'string' && /^\$\w+$/.test(v)) {
      const r = refs.get(v.slice(1));
      if (r === undefined) throw new HttpError(400, `Référence inconnue : ${v} (doit être définie par un « ref » plus haut dans le lot)`);
      return r;
    }
    if (Array.isArray(v)) return v.map(resolve);
    return v;
  };
  const results: any[] = [];
  const owned = (table: string, eid: number) => {
    const r = get(`SELECT project_id FROM ${table} WHERE id=?`, eid);
    if (!r) throw notFound(`${table} ${eid}`);
    if (r.project_id !== pid) throw new HttpError(400, `${table} ${eid} n'appartient pas au projet ${pid}`);
  };

  const exec = () => ops.forEach((raw, i) => {
    try {
      const o = { ...raw, id: resolve(raw.id), data: Object.fromEntries(Object.entries(raw.data).map(([k, v]) => [k, resolve(v)])) };
      const reason = o.reason ?? (o.evidence ? `Vérification : ${o.evidence}` : undefined);
      if (!approved) guard(o);
      let out: any;
      switch (o.op) {
        case 'create': {
          if (!o.type || o.type === 'project') throw new HttpError(400, 'create : type requis (phase, task, feature, issue, request, location)');
          if (o.type === 'location') { out = createLocation(pid, { ...o.data, reason }, ACTOR); if (o.ref) refs.set(o.ref, out.id); break; }
          if (o.type === 'github_link') { out = createLink(pid, o.data, ACTOR); break; }
          if (o.type === 'memory') { out = createMemory(pid, o.data, approved ? 'claude (proposition acceptée)' : ACTOR); if (o.ref) refs.set(o.ref, out.id); break; }
          const { depends_on, ...data } = o.data;
          out = ENT[o.type].create(pid, { ...data, reason }, ACTOR);
          if (o.type === 'task' && Array.isArray(depends_on)) setTaskDeps(out.id, depends_on, ACTOR);
          if (o.ref) refs.set(o.ref, out.id);
          break;
        }
        case 'update': {
          if (!o.type || !o.id) throw new HttpError(400, 'update : type et id requis');
          if (o.type === 'project') { if (o.id !== pid) throw new HttpError(400, 'Projet différent du project_id du lot'); out = updateProject(pid, { ...o.data, reason }, ACTOR); break; }
          if (o.type === 'location') { owned('locations', o.id); out = updateLocation(o.id, { ...o.data, reason }, ACTOR); break; }
          if (o.type === 'github_link') throw new HttpError(400, 'github_link : seule l’op create est possible');
          if (o.type === 'memory') { owned('memory', o.id); out = updateMemory(o.id, { ...o.data, ...(o.reason ? { reason: o.reason } : {}), ...(o.evidence && !o.data.evidence ? { evidence: o.evidence } : {}) }, ACTOR); break; }
          owned(o.type + 's', o.id);
          const { depends_on, ...data } = o.data;
          out = Object.keys(data).length ? ENT[o.type].update(o.id, { ...data, reason }, ACTOR) : ENT[o.type].one(o.id);
          if (o.type === 'task' && Array.isArray(depends_on)) setTaskDeps(o.id, depends_on, ACTOR);
          break;
        }
        case 'deps': owned('tasks', Number(o.id)); setTaskDeps(Number(o.id), o.data.depends_on ?? [], ACTOR); out = { ok: true }; break;
        case 'note': {
          const text = String(o.data.text ?? '').trim();
          if (!text) throw new HttpError(400, 'note : data.text requis');
          assertNoSecret(text);
          log({ project_id: pid, entity: o.type ?? 'project', entity_id: typeof o.id === 'number' ? o.id : pid, action: 'note', actor: ACTOR, summary: short(text, 600) });
          out = { ok: true }; break;
        }
        case 'maturity': out = setMaturity(pid, String(o.data.dimension), { status: o.data.status, note: o.data.note, reason }, ACTOR); out = { ready: out.ready }; break;
        case 'analysis': owned('requests', Number(o.id)); out = { id: setAnalysis(Number(o.id), o.data, ACTOR).id }; break;
      }
      results.push({ i, ok: true, ...(out?.id ? { id: out.id } : {}), ...(o.ref ? { ref: o.ref } : {}), ...(out?.similar ? { similar: out.similar } : {}) });
    } catch (e: any) {
      const msg = e?.issues ? e.issues.map((x: any) => `${x.path.join('.')}: ${x.message}`).join('; ') : e.message;
      throw new HttpError(e.status ?? 400, `Opération ${i} (${raw.op} ${raw.type ?? ''}) refusée : ${msg}`, { index: i, details: e.details });
    }
  });

  if (dryRun) {
    try { tx(() => { exec(); throw Object.assign(new Error('dry'), { dry: true }); }); } catch (e: any) { if (!e.dry) throw e; }
    return { ok: true, dry_run: true, results };
  }
  tx(exec);
  return { ok: true, applied: results.length, results };
}

/** Une preuve doit décrire ce qui a été exécuté et observé : « ok », « testé »… ne suffisent pas. */
const VAGUE = new Set(['ok', 'okay', 'oui', 'fait', 'done', 'teste', 'test', 'tests', 'testes', 'verifie', 'valide', 'marche', 'ca', 'fonctionne', 'corrige', 'fixed', 'passe', 'bon', 'good', 'works', 'tout', 'est', 'c', 'reussi', 'vu']);
export const EVIDENCE_EXAMPLE = '« npm test : 68/68 OK ; export de 120 lignes ouvert et relu dans le navigateur »';
export function vagueEvidence(e: unknown): boolean {
  const t = String(e ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (t.length < 12) return true;
  return t.split(' ').every((w) => VAGUE.has(w));
}
const needsEvidence = (o: any) => {
  const d = o.data ?? {};
  return (o.type === 'feature' && ['validated', 'tested'].includes(d.status)) || (o.type === 'issue' && ['verified', 'closed'].includes(d.status))
    || (o.type === 'task' && d.status === 'done' && d.criteria_met) || (o.op === 'maturity' && d.status === 'validated');
};

/** Règles de fonctionnement imposées à Claude (cahier des charges §11.5). */
function guard(o: any) {
  const d = o.data ?? {};
  if (needsEvidence(o) && o.evidence && vagueEvidence(o.evidence)) {
    throw new HttpError(403, `Preuve trop vague (« ${String(o.evidence).slice(0, 40)} ») : décrire ce qui a réellement été exécuté et observé. Exemple : ${EVIDENCE_EXAMPLE}`);
  }
  if (o.type === 'feature' && ['validated', 'tested'].includes(d.status) && !o.evidence) {
    throw new HttpError(403, 'Déclarer une fonctionnalité testée ou validée exige « evidence » : décrire la vérification réellement effectuée.');
  }
  if (o.type === 'issue' && ['verified', 'closed'].includes(d.status) && !o.evidence) {
    throw new HttpError(403, 'Marquer un problème vérifié ou fermé exige « evidence » : décrire la vérification effectuée.');
  }
  if (o.type === 'task' && d.status === 'done' && d.criteria_met && !o.evidence) {
    throw new HttpError(403, 'Cocher les critères de validation d’une tâche exige « evidence ».');
  }
  if (o.type === 'project' && (d.release_stage === 'ready' || d.release_stage === 'released')) {
    throw new HttpError(403, 'Seul l’utilisateur peut déclarer un projet prêt ou publié.');
  }
  if (o.type === 'project' && d.status === 'archived') throw new HttpError(403, 'Seul l’utilisateur peut archiver un projet.');
  if (o.type === 'request' && o.op === 'update' && ['accepted', 'planned', 'rejected', 'done'].includes(d.status)) {
    throw new HttpError(403, 'Accepter, planifier ou refuser une demande est une décision de l’utilisateur. Utilisez op « analysis » puis laissez-le valider.');
  }
  if (o.op === 'maturity' && d.status === 'validated' && !o.evidence) {
    throw new HttpError(403, 'Valider une dimension de maturité exige « evidence ».');
  }
  if (o.type === 'location' && (d.roles !== undefined || d.role_state === 'confirmed')) {
    throw new HttpError(403, 'Claude propose (proposed_roles) ; seul l’utilisateur confirme les rôles d’un emplacement.');
  }
  if (o.type === 'github_link' && o.op !== 'create') {
    throw new HttpError(403, 'Claude peut créer un lien GitHub (op create) ; seul l’utilisateur en retire.');
  }
  if (o.type === 'phase' && o.op === 'create') {
    throw new HttpError(403, 'Modifier la structure de la roadmap (nouvelle phase) passe par une proposition : POST /api/ai/proposals.');
  }
}

/* ── Propositions (validation humaine) ── */
const Proposal = z.object({
  project_id: z.number().int().positive().optional(),
  kind: z.enum(['roadmap', 'import']),
  title: z.string().trim().min(1).max(200),
  summary: z.string().max(4000).default(''),
  ops: z.array(Op).max(300).optional(),
  import: z.object({
    project: ProjectCreate,
    phases: z.array(z.object({ name: z.string().min(1), description: z.string().default(''), status: z.enum(['todo', 'in_progress', 'waiting', 'blocked', 'done']).default('todo'),
      tasks: z.array(z.object({ title: z.string().min(1), description: z.string().default(''), status: z.enum(['todo', 'in_progress', 'waiting', 'blocked', 'done']).default('todo'), priority: z.enum(['low', 'medium', 'high', 'critical']).default('medium'), uncertain: z.boolean().default(false) })).default([]) })).default([]),
    features: z.array(z.object({ name: z.string().min(1), description: z.string().default(''), status: z.enum(['not_started', 'in_progress', 'implemented', 'to_test', 'partial', 'broken']).default('to_test'), priority: z.enum(['low', 'medium', 'high', 'critical']).default('medium'), uncertain: z.boolean().default(true) })).default([]),
    issues: z.array(z.object({ title: z.string().min(1), plain: z.string().default(''), description: z.string().default(''), kind: z.enum(['bug', 'security', 'debt', 'performance', 'ux', 'investigate']).default('investigate'), severity: z.enum(['minor', 'moderate', 'major', 'critical']).default('moderate') })).default([]),
    to_verify: z.array(z.string()).default([]),
    risks: z.array(z.string()).default([]),
    locations: z.array(z.object({ path: z.string().min(2), name: z.string().default(''), description: z.string().default(''), proposed_roles: z.array(z.string()).default([]), proposal_note: z.string().default('') })).default([]),
    memory: z.array(z.record(z.string(), z.any())).max(200).default([]),
  }).optional(),
}).refine((p) => (p.kind === 'import' ? !!p.import : !!p.ops?.length && !!p.project_id), { message: 'roadmap : project_id + ops requis · import : import requis' });

export function createProposal(input: unknown) {
  const p = Proposal.parse(input);
  if (p.project_id) getProject(p.project_id);
  if (p.kind === 'roadmap') applyOps(p.project_id!, p.ops!, { approved: true, dryRun: true }); // valide le lot avant de le soumettre
  const r = run(`INSERT INTO proposals (project_id, kind, title, payload) VALUES (?,?,?,?)`, p.project_id ?? null, p.kind, p.title, JSON.stringify(p));
  const pid = Number(r.lastInsertRowid);
  log({ project_id: p.project_id ?? null, entity: 'proposal', entity_id: pid, action: 'create', actor: ACTOR, summary: `Proposition de Claude : « ${p.title} » — en attente de validation` });
  return proposalOut(get('SELECT * FROM proposals WHERE id=?', pid)!);
}

export const proposalOut = (r: any) => ({ ...r, payload: JSON.parse(r.payload) });

export function decideProposal(prid: number, accept: boolean, reason?: string) {
  const pr = get('SELECT * FROM proposals WHERE id=?', prid);
  if (!pr) throw notFound('Proposition');
  if (pr.status !== 'pending') throw new HttpError(409, 'Proposition déjà traitée');
  const p = JSON.parse(pr.payload);
  return tx(() => {
    let projectId = pr.project_id;
    if (accept) {
      if (p.kind === 'roadmap') applyOps(pr.project_id, p.ops, { approved: true });
      else projectId = importProject(p);
    }
    run(`UPDATE proposals SET status=?, project_id=COALESCE(project_id, ?) WHERE id=?`, accept ? 'accepted' : 'rejected', projectId, prid);
    log({ project_id: projectId, entity: 'proposal', entity_id: prid, action: accept ? 'accept' : 'reject', reason, summary: `Proposition « ${pr.title} » ${accept ? 'acceptée' : 'refusée'}` });
    return { ok: true, project_id: projectId };
  });
}

function importProject(p: any) {
  const imp = p.import;
  const proj = createProject({ ...imp.project, path: imp.locations.length ? '' : imp.project.path ?? '', notes: [imp.project.notes, p.summary, imp.risks.length ? `Risques identifiés :\n- ${imp.risks.join('\n- ')}` : ''].filter(Boolean).join('\n\n') }, ACTOR);
  const pid = proj.id;
  const UNC = '[À vérifier] ';
  imp.phases.forEach((ph: any, i: number) => {
    const created = phases.create(pid, { name: ph.name, description: ph.description, status: ph.status, position: i + 1 }, ACTOR);
    ph.tasks.forEach((t: any, j: number) => tasks.create(pid, { title: (t.uncertain ? UNC : '') + t.title, description: t.description, status: t.status, priority: t.priority, phase_id: created.id, position: j }, ACTOR));
  });
  for (const f of imp.features) features.create(pid, { name: f.name, description: f.description, status: f.status, priority: f.priority, notes: f.uncertain ? 'À vérifier : état déduit de l’analyse du code, non confirmé.' : '' }, ACTOR);
  for (const i of imp.issues) issues.create(pid, { ...i, status: 'to_analyze' }, ACTOR);
  // Emplacements : rôles seulement proposés, jamais confirmés à l'import.
  for (const m of imp.memory ?? []) createMemory(pid, m, 'claude (import accepté)');
  for (const l of imp.locations) createLocation(pid, { path: l.path, name: l.name, description: l.description, proposed_roles: l.proposed_roles, proposal_note: l.proposal_note }, ACTOR);
  if (imp.to_verify.length) {
    const ph = phases.create(pid, { name: 'Points à vérifier', description: 'Éléments incertains relevés lors de l’import.', position: imp.phases.length + 1 }, ACTOR);
    imp.to_verify.forEach((t: string) => tasks.create(pid, { title: UNC + t, phase_id: ph.id }, ACTOR));
  }
  return pid;
}

/* ── Routes ── */
export const ai = Router();
ai.use(requireToken);

ai.get('/help', (_req, res) => res.type('text/markdown; charset=utf-8').send(HELP));
ai.get('/projects', wrap(() => all(`SELECT * FROM projects WHERE status!='archived' ORDER BY updated_at DESC`).map((p) => {
  const s = summarize(p);
  return { id: p.id, name: p.name, status: p.status, release_stage: p.release_stage, progress: s.progress, health: s.health, next: s.next_step?.title ?? null,
    paths: all(`SELECT path FROM locations WHERE project_id=? AND removed_at IS NULL`, p.id).map((l) => l.path),
    repos: all(`SELECT full_name FROM gh_repos WHERE project_id=? AND removed_at IS NULL`, p.id).map((r) => r.full_name) };
})));
ai.get('/context/:id', wrap((req) => {
  const pid = id(req.params.id);
  getProject(pid);
  // ?start=1 : ouvre une session (une seule requête en début de session).
  const sid = req.query.start ? startSession(pid, String(req.query.agent ?? 'claude-code'), String(req.query.goal ?? '')) : undefined;
  return req.query.compact ? compactContext(pid, sid) : context(pid, sid);
}));
ai.get('/projects/:id/:what', wrap((req) => {
  const pid = id(req.params.id);
  getProject(pid);
  switch (req.params.what) {
    case 'tasks': return tasksWithDeps(pid);
    case 'phases': return phases.list(pid);
    case 'features': return features.list(pid);
    case 'issues': return issues.list(pid);
    case 'requests': return requests.list(pid).map(requestOut);
    case 'locations': return listLocations(pid, req.query.removed === '1');
    case 'location-reports': return listReports(pid);
    case 'github': return { repos: listRepos(pid), links: listLinks(pid), signals: githubSignals(pid) };
    case 'memory': {
      // full=1 : entrées complètes (corps compris), pour repérer les doublons côté client
      const wantFull = req.query.full === '1';
      const rows = search(pid, String(req.query.q ?? ''), { kind: req.query.kind as string, topic: req.query.topic as string, status: req.query.status as string, limit: Math.min(Number(req.query.limit) || 20, wantFull ? 500 : 100) });
      return rows.map(wantFull ? full : brief);
    }
    case 'recall': return recall(pid, String(req.query.q ?? ''), Math.min(Number(req.query.limit) || 8, 30));
    case 'sessions': return sessionsList(pid, Math.min(Number(req.query.limit) || 5, 30));
    case 'memory-quality': return { counts: counts(pid), ...quality(pid) };
    case 'activity': {
      // since (AAAA-MM-JJ[ HH:MM:SS], UTC) et before (id) permettent de parcourir tout l'historique par pages
      const since = typeof req.query.since === 'string' && /^\d{4}-\d{2}-\d{2}/.test(req.query.since) ? req.query.since : null;
      const before = Number(req.query.before) || null;
      return all(`SELECT * FROM activity WHERE project_id=?${since ? ' AND created_at >= ?' : ''}${before ? ' AND id < ?' : ''} ORDER BY id DESC LIMIT ?`,
        pid, ...(since ? [since] : []), ...(before ? [before] : []), Math.min(Number(req.query.limit) || 30, 500));
    }
    default: throw new HttpError(404, 'Ressource inconnue : tasks, phases, features, issues, requests, locations, github, memory, recall, sessions, memory-quality, activity');
  }
}));
ai.get('/memory/:id', wrap((req) => { const d = detail(id(req.params.id)); return d; }));
ai.post('/projects/:id/locations/check', wrap((req) => checkProject(id(req.params.id), ACTOR).map((l) => ({ id: l.id, path: l.path, status: l.status, last_modified: l.last_modified, git: l.git }))));
ai.post('/projects/:id/locations/compare', wrap(async (req) => compareLocations(id(req.params.id), req.body, ACTOR)));
ai.post('/projects/:id/location-reports', wrap((req, res) => { res.status(201); return saveReport(id(req.params.id), req.body, ACTOR); }));
ai.get('/location-reports/:id', wrap((req) => getReport(id(req.params.id))));
ai.post('/projects/:id/github/sync', wrap(async (req) => { const pid = id(req.params.id); getProject(pid); await syncProject(pid); return githubContext(pid) ?? { repos: [] }; }));
ai.post('/sync', wrap((req) => {
  const b = SyncBody.parse(req.body);
  const out: any = b.ops.length ? applyOps(b.project_id, b.ops, { dryRun: b.dry_run }) : (getProject(b.project_id), { ok: true, applied: 0, results: [] });
  if (!b.dry_run) {
    out.session_id = recordSync(b.project_id, b.agent ?? 'claude-code', b.ops.length, { sessionId: b.session_id, end: b.end_session, summary: b.summary, info: b.session });
    const mem = out.results.filter((r: any, i: number) => b.ops[i]?.type === 'memory' && b.ops[i]?.op === 'create' && r.id).map((r: any) => r.id);
    if (mem.length) run(`UPDATE memory SET session_id=? WHERE id IN (${mem.map(() => '?').join(',')})`, out.session_id, ...mem);
  }
  return out;
}));
ai.get('/ping', (_req, res) => { res.json({ app: 'project-hub', version: APP_VERSION, api_version: API_VERSION, capabilities: ['sessions', 'memory', 'compact-context'], token_path: TOKEN_PATH, help: '/api/ai/help' }); });
ai.post('/requests', wrap((req, res) => {
  const { project_id, ...rest } = z.object({ project_id: z.number().int().positive() }).passthrough().parse(req.body);
  res.status(201); return requestOut(requests.create(project_id, rest, ACTOR));
}));
ai.post('/proposals', wrap((req, res) => { res.status(201); return createProposal(req.body); }));
ai.get('/proposals', wrap(() => all(`SELECT id, project_id, kind, title, status, created_at FROM proposals ORDER BY id DESC LIMIT 50`)));
