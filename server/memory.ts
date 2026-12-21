// Mémoire persistante des projets : décisions, connaissances, mémoire du projet.
// Règles (imposées ici, pas seulement dans le skill) :
// - la provenance est obligatoire et ne se confond jamais avec la validation ;
// - seule l'utilisatrice ou l'utilisateur valide, supprime, ou touche une information validée ;
// - rien n'est supprimé par un agent : on remplace (superseded) ou on invalide, avec une raison ;
// - les contradictions sont conservées et signalées jusqu'à leur résolution ;
// - aucun secret n'est enregistré.
import { Router } from 'express';
import { z } from 'zod';
import { all, get, run, log, tx } from './db.ts';
import { wrap, id, parse, HttpError, notFound } from './http.ts';

export const KINDS = ['project', 'decision', 'knowledge'] as const;
export const SOURCES = ['user', 'code', 'inference', 'test'] as const;
const STALE_DAYS = 180;

const txt = (max: number) => z.string().trim().max(max);
// Fichiers : texte « a.ts, b.ts » ou liste ["a.ts","b.ts"] (stockés en texte).
const filesF = z.preprocess((v) => (Array.isArray(v) ? v.map(String).join(', ') : v), txt(1000));
const MemFields = z.object({
  kind: z.enum(KINDS),
  topic: txt(80).default('').transform((s) => s.toLowerCase()),
  title: txt(200).min(3, 'Titre trop court'),
  body: txt(4000).default(''),
  rationale: txt(3000).default(''),
  alternatives: txt(2000).default(''),
  source: z.enum(SOURCES),
  confidence: z.enum(['low', 'medium', 'high']).default('medium'),
  evidence: txt(2000).default(''),
  files: filesF.default(''),
  feature_id: z.number().int().positive().nullable().optional(),
});
const MemCreate = MemFields.extend({
  supersedes: z.array(z.number().int().positive()).max(20).default([]),
  conflicts_with: z.array(z.number().int().positive()).max(20).default([]),
});
// Mise à jour : mêmes champs, sans valeurs par défaut (un champ absent n'est jamais effacé).
const MemUpdate = z.object({
  kind: z.enum(KINDS), topic: txt(80).transform((s) => s.toLowerCase()), title: txt(200).min(3, 'Titre trop court'), body: txt(4000), rationale: txt(3000),
  alternatives: txt(2000), source: z.enum(SOURCES), confidence: z.enum(['low', 'medium', 'high']), evidence: txt(2000), files: filesF,
  feature_id: z.number().int().positive().nullable(),
}).partial().extend({
  status: z.enum(['active', 'invalid']).optional(),
  verified: z.boolean().optional(),
  reason: txt(500).optional(),
  conflicts_with: z.array(z.number().int().positive()).max(20).optional(),
});

/* ── Secrets : refusés, jamais enregistrés ni recopiés dans le message d'erreur ── */
const SECRET = [
  /gh[pousr]_[A-Za-z0-9]{20,}/, /github_pat_[A-Za-z0-9_]{20,}/, /\bsk-[A-Za-z0-9_-]{20,}/, /\bAKIA[0-9A-Z]{16}\b/, /xox[abprs]-[A-Za-z0-9-]{10,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /\b(password|passwd|mot de passe|secret|api[_-]?key|token)\s*[:=]\s*\S{6,}/i,
];
export function assertNoSecret(...texts: (string | undefined)[]) {
  for (const t of texts) if (t && SECRET.some((r) => r.test(t))) {
    throw new HttpError(400, 'Refusé : le texte semble contenir un secret (mot de passe, clé, jeton). La mémoire ne doit jamais en contenir — décrivez où il est rangé, pas sa valeur.');
  }
}

/** Masque ce qui ressemble à un secret avant qu'un texte ne quitte le PC (assistant en ligne). */
export const redactSecrets = (text: string) => SECRET.reduce((t, r) => t.replace(new RegExp(r.source, r.flags + 'g'), '[secret masqué]'), text);

/* ── Lecture ── */
const one = (mid: number) => { const m = get('SELECT * FROM memory WHERE id=?', mid); if (!m) throw notFound('Information'); return m; };

/** Niveau de fiabilité affiché : la validation humaine prime, puis la preuve par test, puis la provenance. */
export function trust(m: any): 'validated' | 'tested' | 'observed' | 'stated' | 'inferred' {
  if (m.validated_at) return 'validated';
  return ({ test: 'tested', code: 'observed', user: 'stated', inference: 'inferred' } as const)[m.source as 'test'];
}
const lastCheck = (m: any) => m.validated_at ?? m.verified_at ?? m.created_at;
export const isStale = (m: any) => m.status === 'active' && Date.now() - Date.parse(lastCheck(m).replace(' ', 'T') + 'Z') > STALE_DAYS * 864e5;

/** Ligne compacte pour les agents : de quoi juger sans charger le détail. */
export const brief = (m: any) => ({
  id: m.id, kind: m.kind, ...(m.topic ? { topic: m.topic } : {}), title: m.title, trust: trust(m),
  ...(m.status !== 'active' ? { status: m.status } : {}), ...(isStale(m) ? { stale: true } : {}),
  ...(m.kind === 'decision' && m.rationale ? { why: m.rationale.length > 160 ? m.rationale.slice(0, 160) + '…' : m.rationale } : {}),
});
export const full = (m: any) => ({ ...m, conflicts_with: JSON.parse(m.conflicts_with), trust: trust(m), stale: isStale(m) });

/** Recherche plein texte (insensible aux accents), préfixes, ET puis OU si rien ne correspond. */
function ftsQuery(q: string, mode: 'AND' | 'OR') {
  const words = q.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').match(/[a-z0-9_]{2,}/g) ?? [];
  const stop = new Set(['le', 'la', 'les', 'de', 'des', 'du', 'un', 'une', 'et', 'ou', 'en', 'sur', 'pour', 'par', 'au', 'aux', 'ce', 'ces', 'qui', 'que', 'quoi', 'est', 'sont', 'quel', 'quels', 'quelle', 'quelles', 'il', 'elle', 'on', 'pas', 'ne', 'a', 'the', 'of', 'to', 'and', 'or', 'in', 'is', 'why', 'pourquoi', 'deja', 'existe', 't', 'concernant', 'concerne', 'cette', 'cet']);
  const terms = [...new Set(words.filter((w) => !stop.has(w)))].slice(0, 8);
  return terms.length ? terms.map((t) => `"${t}"*`).join(` ${mode} `) : null;
}
export function search(pid: number, q: string, { kind, topic, status, limit = 10 }: { kind?: string; topic?: string; status?: string; limit?: number } = {}) {
  const where = ['m.project_id=?'], params: any[] = [pid];
  if (kind) { where.push('m.kind=?'); params.push(kind); }
  if (topic) { where.push('m.topic=?'); params.push(topic.toLowerCase()); }
  if (status === 'all') { /* tout */ } else if (status) { where.push('m.status=?'); params.push(status); } else where.push("m.status IN ('active','disputed')");
  for (const mode of ['AND', 'OR'] as const) {
    const fq = q.trim() ? ftsQuery(q, mode) : null;
    if (q.trim() && !fq) return [];
    const rows = fq
      ? all(`SELECT m.* FROM memory_fts f JOIN memory m ON m.id=f.rowid WHERE memory_fts MATCH ? AND ${where.join(' AND ')}
          ORDER BY bm25(memory_fts, 6, 2, 2, 8, 1) + (CASE WHEN m.validated_at IS NOT NULL THEN -1 ELSE 0 END) LIMIT ?`, fq, ...params, limit)
      : all(`SELECT m.* FROM memory m WHERE ${where.join(' AND ')} ORDER BY m.updated_at DESC LIMIT ?`, ...params, limit);
    if (rows.length || !fq) return rows;
  }
  return [];
}

/** Rappel ciblé : mémoire + éléments de suivi + sessions passées qui parlent du sujet. Compact. */
export function recall(pid: number, q: string, limit = 8) {
  const mem = search(pid, q, { limit });
  const words = (q.toLowerCase().match(/[\p{L}\p{N}_./-]{3,}/gu) ?? []).slice(0, 6);
  const like = (cols: string[]) => words.length ? `(${words.map(() => `(${cols.map((c) => `lower(${c}) LIKE ?`).join(' OR ')})`).join(' OR ')})` : '0';
  const args = (n: number) => words.flatMap((w) => Array(n).fill(`%${w}%`));
  const tasksR = all(`SELECT id, title, status FROM tasks WHERE project_id=? AND status!='done' AND ${like(['title', 'description'])} LIMIT 5`, pid, ...args(2));
  const featR = all(`SELECT id, name, status FROM features WHERE project_id=? AND ${like(['name', 'description', 'notes'])} LIMIT 5`, pid, ...args(3));
  const issR = all(`SELECT id, title, status, severity FROM issues WHERE project_id=? AND status NOT IN ('verified','closed') AND ${like(['title', 'plain', 'description', 'module'])} LIMIT 5`, pid, ...args(4));
  const sesR = all(`SELECT id, started_at, ended_at, goal, remaining, next_action FROM agent_sessions WHERE project_id=? AND ${like(['goal', 'done', 'remaining', 'files', 'summary'])} ORDER BY id DESC LIMIT 3`, pid, ...args(5));
  const out: Record<string, unknown> = { query: q, memory: mem.map(brief) };
  if (tasksR.length) out.tasks = tasksR.map((t) => `#${t.id} ${t.title} [${t.status}]`);
  if (featR.length) out.features = featR.map((f) => `#${f.id} ${f.name} [${f.status}]`);
  if (issR.length) out.issues = issR.map((i) => `#${i.id} ${i.title} [${i.status}, ${i.severity}]`);
  if (sesR.length) out.sessions = sesR.map((s) => ({ id: s.id, at: s.started_at, interrupted: !s.ended_at, ...(s.goal ? { goal: s.goal } : {}), ...(s.remaining ? { remaining: s.remaining } : {}), ...(s.next_action ? { next: s.next_action } : {}) }));
  if (!mem.length && !tasksR.length && !featR.length && !issR.length && !sesR.length) out.hint = 'Rien de mémorisé sur ce sujet : chercher dans le code, puis enregistrer ce qui est utile.';
  return out;
}

export const topics = (pid: number) => all(`SELECT topic, COUNT(*) n FROM memory WHERE project_id=? AND status IN ('active','disputed') AND topic!='' GROUP BY topic ORDER BY n DESC, topic LIMIT 15`, pid)
  .map((r) => `${r.topic} (${r.n})`);

/** Qualité de la mémoire : ce qui demande une décision humaine. Aucune action automatique. */
const norm = (s: string) => new Set(s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]{3,}/g) ?? []);
const overlap = (x: string, y: string) => { const a = norm(x), b = norm(y); let i = 0; for (const w of a) if (b.has(w)) i++; return i ? i / (a.size + b.size - i) : 0; };

export function quality(pid: number) {
  const act = all(`SELECT * FROM memory WHERE project_id=? AND status IN ('active','disputed') ORDER BY id`, pid);
  const dup: number[][] = [];
  for (let i = 0; i < act.length; i++) for (let j = i + 1; j < act.length; j++) {
    if (act[i].kind !== act[j].kind) continue;
    const a = norm(act[i].title + ' ' + act[i].topic), b = norm(act[j].title + ' ' + act[j].topic);
    const inter = [...a].filter((x) => b.has(x)).length;
    if (inter && inter / (a.size + b.size - inter) >= 0.6) dup.push([act[i].id, act[j].id]);
  }
  return {
    disputed: act.filter((m) => m.status === 'disputed').map(brief),
    duplicates: dup.slice(0, 20),
    stale: act.filter(isStale).map(brief),
    unverified: act.filter((m) => !m.validated_at && !m.verified_at && m.source === 'inference').map(brief),
  };
}

export function counts(pid: number) {
  const r = get(`SELECT COUNT(*) total,
    SUM(status IN ('active','disputed')) live, SUM(status='disputed') disputed,
    SUM(status IN ('active','disputed') AND validated_at IS NULL AND verified_at IS NULL AND source='inference') unverified,
    SUM(validated_at IS NOT NULL AND status='active') validated FROM memory WHERE project_id=?`, pid)!;
  return { total: r.total ?? 0, live: r.live ?? 0, disputed: r.disputed ?? 0, unverified: r.unverified ?? 0, validated: r.validated ?? 0 };
}

/* ── Écriture ── */
const isUser = (actor: string) => actor === 'user';
const forbidValidated = (m: any, actor: string, what: string) => {
  if (m.validated_at && !isUser(actor)) throw new HttpError(403, `L'information #${m.id} est validée par l'utilisateur : un agent ne peut pas ${what}. Signalez plutôt une contradiction (conflicts_with) et laissez l'utilisateur trancher.`);
};
const same = (m: any, pid: number) => { if (m.project_id !== pid) throw new HttpError(400, `Information #${m.id} : autre projet`); };

/** Repasse « active » une information dont toutes les contradictions sont résolues. */
function refreshDispute(mid: number) {
  const m = get('SELECT * FROM memory WHERE id=?', mid);
  if (!m || m.status !== 'disputed') return;
  const ids: number[] = JSON.parse(m.conflicts_with);
  const open = ids.filter((x) => get(`SELECT 1 FROM memory WHERE id=? AND status IN ('active','disputed')`, x));
  run(`UPDATE memory SET conflicts_with=?, status=? WHERE id=?`, JSON.stringify(open), open.length ? 'disputed' : 'active', mid);
}
function linkConflicts(pid: number, mid: number, others: number[], actor: string) {
  for (const o of others) {
    const m = one(o); same(m, pid);
    const a = new Set<number>(JSON.parse(m.conflicts_with)); a.add(mid);
    run(`UPDATE memory SET conflicts_with=?, status='disputed', updated_at=datetime('now') WHERE id=?`, JSON.stringify([...a]), o);
  }
  const me = one(mid); const b = new Set<number>([...JSON.parse(me.conflicts_with), ...others]);
  run(`UPDATE memory SET conflicts_with=?, status='disputed' WHERE id=?`, JSON.stringify([...b]), mid);
  log({ project_id: pid, entity: 'memory', entity_id: mid, action: 'conflict', actor, summary: `Contradiction signalée : #${mid} ↔ ${others.map((x) => '#' + x).join(', ')} (à trancher par l'utilisateur)` });
}

export function createMemory(pid: number, input: unknown, actor = 'user', sessionId?: number) {
  const d = parse(MemCreate, input);
  assertNoSecret(d.title, d.body, d.rationale, d.alternatives, d.evidence, d.files);
  if (d.source === 'test' && !d.evidence) throw new HttpError(403, 'Source « test » : « evidence » requis (commande lancée et résultat observé).');
  if (d.kind === 'decision' && !d.rationale && !isUser(actor)) throw new HttpError(400, 'Une décision doit garder son raisonnement : « rationale » requis.');
  if (d.feature_id && !get('SELECT 1 FROM features WHERE id=? AND project_id=?', d.feature_id, pid)) throw new HttpError(400, `Fonctionnalité ${d.feature_id} inconnue pour ce projet`);
  return tx(() => {
    const olds = d.supersedes.map((x) => { const m = one(x); same(m, pid); forbidValidated(m, actor, 'la remplacer'); return m; });
    // Proche = même catégorie et titres qui partagent une bonne part de leurs mots (pas un simple mot commun).
    const similar = search(pid, d.title, { kind: d.kind, limit: 5 })
      .filter((m) => overlap(d.title + ' ' + d.topic, m.title + ' ' + m.topic) >= 0.35).slice(0, 3).map((m) => ({ id: m.id, title: m.title }));
    const mid = Number(run(`INSERT INTO memory (project_id, kind, topic, title, body, rationale, alternatives, source, confidence, evidence, files, feature_id, session_id, created_by, verified_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?, CASE WHEN ?='test' THEN datetime('now') END)`,
      pid, d.kind, d.topic, d.title, d.body, d.rationale, d.alternatives, d.source, d.confidence, d.evidence, d.files, d.feature_id ?? null, sessionId ?? null, actor, d.source).lastInsertRowid);
    log({ project_id: pid, entity: 'memory', entity_id: mid, action: 'create', actor, summary: `${({ decision: 'Décision', knowledge: 'Connaissance', project: 'Mémoire du projet' } as const)[d.kind]} enregistrée : ${d.title} [${d.source}]` });
    for (const m of olds) {
      run(`UPDATE memory SET status='superseded', superseded_by=?, updated_at=datetime('now') WHERE id=?`, mid, m.id);
      log({ project_id: pid, entity: 'memory', entity_id: m.id, action: 'supersede', actor, summary: `#${m.id} « ${m.title} » remplacée par #${mid}` });
      for (const c of JSON.parse(m.conflicts_with)) refreshDispute(c);
    }
    if (d.conflicts_with.length) linkConflicts(pid, mid, d.conflicts_with, actor);
    return { ...full(one(mid)), ...(similar.length ? { similar } : {}) };
  });
}

export function updateMemory(mid: number, input: unknown, actor = 'user') {
  const m = one(mid);
  const d = parse(MemUpdate, input);
  const { status, verified, reason, conflicts_with, ...fields } = d;
  assertNoSecret(fields.title, fields.body, fields.rationale, fields.alternatives, fields.evidence, fields.files);
  return tx(() => {
    if (Object.keys(fields).length) {
      forbidValidated(m, actor, 'la modifier');
      const keys = Object.keys(fields) as (keyof typeof fields)[];
      const before = keys.filter((k) => String(m[k] ?? '') !== String(fields[k] ?? '')).map((k) => `${k}: « ${String(m[k] ?? '').slice(0, 120)} »`);
      if (before.length) {
        run(`UPDATE memory SET ${keys.map((k) => `${k}=?`).join(', ')}, updated_at=datetime('now') WHERE id=?`, ...keys.map((k) => fields[k] ?? null), mid);
        log({ project_id: m.project_id, entity: 'memory', entity_id: mid, action: 'update', actor, reason: reason ?? '', summary: `#${mid} corrigée — avant : ${before.join(' ; ')}`.slice(0, 900) });
      }
    }
    if (verified) {
      if (!isUser(actor) && !(fields.evidence || reason)) throw new HttpError(403, 'Revérifier une information exige « evidence » : ce qui a été réellement contrôlé.');
      run(`UPDATE memory SET verified_at=datetime('now'), updated_at=datetime('now') WHERE id=?`, mid);
      log({ project_id: m.project_id, entity: 'memory', entity_id: mid, action: 'verify', actor, summary: `#${mid} revérifiée : ${(fields.evidence || reason || 'par l’utilisateur').slice(0, 300)}` });
    }
    if (status === 'invalid' && m.status !== 'invalid') {
      forbidValidated(m, actor, "l'invalider");
      if (!reason) throw new HttpError(400, 'Invalider une information exige « reason ».');
      run(`UPDATE memory SET status='invalid', updated_at=datetime('now') WHERE id=?`, mid);
      log({ project_id: m.project_id, entity: 'memory', entity_id: mid, action: 'invalidate', actor, reason, summary: `#${mid} « ${m.title} » invalidée : ${reason}` });
      for (const c of JSON.parse(m.conflicts_with)) refreshDispute(c);
    }
    if (status === 'active' && m.status === 'invalid') {
      if (!isUser(actor)) throw new HttpError(403, 'Seul l’utilisateur rétablit une information invalidée.');
      run(`UPDATE memory SET status='active', updated_at=datetime('now') WHERE id=?`, mid);
      refreshDispute(mid);
      log({ project_id: m.project_id, entity: 'memory', entity_id: mid, action: 'restore', actor, summary: `#${mid} rétablie` });
    }
    if (conflicts_with?.length) linkConflicts(m.project_id, mid, conflicts_with, actor);
    return full(one(mid));
  });
}

/** Validation explicite : réservée à l'utilisateur (route non exposée aux agents). */
export function validateMemory(mid: number, on: boolean) {
  const m = one(mid);
  return tx(() => {
    run(`UPDATE memory SET validated_at=${on ? "datetime('now')" : 'NULL'}, status=CASE WHEN status='invalid' AND ? THEN 'active' ELSE status END, updated_at=datetime('now') WHERE id=?`, on ? 1 : 0, mid);
    if (on) for (const c of JSON.parse(m.conflicts_with)) { /* la contradiction reste visible jusqu'à ce que l'autre soit invalidée */ refreshDispute(c); }
    refreshDispute(mid);
    log({ project_id: m.project_id, entity: 'memory', entity_id: mid, action: on ? 'validate' : 'unvalidate', summary: `#${mid} « ${m.title} » ${on ? 'validée' : 'n’est plus validée'} par l'utilisateur` });
    return full(one(mid));
  });
}

/** Suppression définitive : utilisateur seulement ; le contenu reste lisible dans l'historique. */
export function deleteMemory(mid: number) {
  const m = one(mid);
  tx(() => {
    run('UPDATE memory SET superseded_by=NULL WHERE superseded_by=?', mid);
    run('DELETE FROM memory WHERE id=?', mid);
    for (const c of JSON.parse(m.conflicts_with)) refreshDispute(c);
    log({ project_id: m.project_id, entity: 'memory', entity_id: mid, action: 'delete', summary: `Information #${mid} supprimée : ${m.title}`, reason: JSON.stringify({ kind: m.kind, topic: m.topic, body: m.body, rationale: m.rationale, source: m.source }).slice(0, 2000) });
  });
  return { ok: true };
}

export function detail(mid: number) {
  const m = one(mid);
  return {
    ...full(m),
    sources: all('SELECT * FROM memory WHERE superseded_by=? ORDER BY id', mid).map(brief),
    ...(m.superseded_by ? { replaced_by: brief(one(m.superseded_by)) } : {}),
    conflicts: JSON.parse(m.conflicts_with).map((x: number) => get('SELECT * FROM memory WHERE id=?', x)).filter(Boolean).map(brief),
    feature: m.feature_id ? get('SELECT id, name, status FROM features WHERE id=?', m.feature_id) : null,
    session: m.session_id ? get('SELECT id, agent, started_at, goal FROM agent_sessions WHERE id=?', m.session_id) : null,
    history: all(`SELECT created_at, action, actor, summary, reason FROM activity WHERE entity='memory' AND entity_id=? ORDER BY id DESC LIMIT 30`, mid),
  };
}

export function listMemory(pid: number, q: { q?: string; kind?: string; topic?: string; status?: string; limit?: string | number }) {
  return search(pid, String(q.q ?? ''), { kind: q.kind || undefined, topic: q.topic || undefined, status: q.status || undefined, limit: Math.min(Number(q.limit) || 200, 500) }).map(full);
}

export const sessionsList = (pid: number, limit = 10) => all(`SELECT id, agent, started_at, last_sync_at, ended_at, ops_count, summary, goal, done, remaining, files, tests, next_action FROM agent_sessions WHERE project_id=? ORDER BY id DESC LIMIT ?`, pid, limit)
  .map((s) => ({ ...s, interrupted: !s.ended_at }));

/* ── Routes de l'interface (l'utilisateur) ── */
export const memory = Router();
memory.get('/projects/:id/memory', wrap((req) => {
  const pid = id(req.params.id);
  return { items: listMemory(pid, req.query as any), counts: counts(pid), topics: all(`SELECT topic, COUNT(*) n FROM memory WHERE project_id=? AND topic!='' GROUP BY topic ORDER BY topic`, pid), quality: quality(pid) };
}));
memory.get('/projects/:id/sessions', wrap((req) => sessionsList(id(req.params.id), 50)));
memory.post('/projects/:id/memory', wrap((req, res) => { res.status(201); return createMemory(id(req.params.id), req.body, 'user'); }));
memory.get('/memory/:id', wrap((req) => detail(id(req.params.id))));
memory.patch('/memory/:id', wrap((req) => updateMemory(id(req.params.id), req.body, 'user')));
memory.post('/memory/:id/validate', wrap((req) => validateMemory(id(req.params.id), req.body?.on !== false)));
memory.delete('/memory/:id', wrap((req) => deleteMemory(id(req.params.id))));
