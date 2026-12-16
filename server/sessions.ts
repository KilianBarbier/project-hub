// Sessions de travail des agents : permettent à une nouvelle session de comprendre la précédente
// (interrompue ou non), sans jamais conclure seule qu'une tâche est terminée ou abandonnée.
import { z } from 'zod';
import { all, get, run, log } from './db.ts';
import { assertNoSecret } from './memory.ts';

/** Synthèse structurée d'une session : ce qu'il faut pour reprendre, pas la conversation. */
export const SessionInfo = z.object({
  goal: z.string().max(500).optional(), done: z.string().max(3000).optional(), remaining: z.string().max(2000).optional(),
  files: z.string().max(1500).optional(), tests: z.string().max(2000).optional(), next_action: z.string().max(500).optional(),
});
import { listLocations } from './locations.ts';

export function startSession(pid: number, agent: string, goal = '') {
  assertNoSecret(goal);
  const sid = Number(run('INSERT INTO agent_sessions (project_id, agent, goal) VALUES (?,?,?)', pid, agent.slice(0, 60), goal.slice(0, 500)).lastInsertRowid);
  return sid;
}

/** Après un /sync réel : horodate la session ouverte (ou en crée une) et la ferme si demandé. */
export function recordSync(pid: number, agent: string, ops: number, { sessionId, end, summary, info }: { sessionId?: number; end?: boolean; summary?: string; info?: z.infer<typeof SessionInfo> }) {
  let s = sessionId ? get('SELECT * FROM agent_sessions WHERE id=? AND project_id=?', sessionId, pid)
    : get('SELECT * FROM agent_sessions WHERE project_id=? AND agent=? AND ended_at IS NULL ORDER BY id DESC LIMIT 1', pid, agent);
  if (!s) s = get('SELECT * FROM agent_sessions WHERE id=?', startSession(pid, agent))!;
  run(`UPDATE agent_sessions SET last_sync_at=datetime('now'), ops_count=ops_count+? ${end ? ", ended_at=datetime('now'), summary=?" : ''} WHERE id=?`,
    ...(end ? [ops, (summary ?? '').slice(0, 2000), s.id] : [ops, s.id]));
  if (info) {
    const keys = (Object.keys(info) as (keyof typeof info)[]).filter((k) => info[k] !== undefined);
    assertNoSecret(...keys.map((k) => info[k]));
    if (keys.length) run(`UPDATE agent_sessions SET ${keys.map((k) => `${k}=?`).join(', ')} WHERE id=?`, ...keys.map((k) => info[k]!), s.id);
  }
  if (end) log({ project_id: pid, entity: 'session', entity_id: s.id, action: 'session_end', actor: 'claude', summary: `Fin de session (${agent})${summary ? ' : ' + summary.slice(0, 400) : ''}` });
  return s.id as number;
}

const since = (a?: string | null, b?: string | null) => !!a && (!b || a > b);

/** Ce qu'une nouvelle session doit savoir de la précédente. Champs vides omis (contexte compact). */
export function recovery(pid: number, currentId?: number, compact = false) {
  const cap = <T,>(a: T[], n = 3) => (compact && a.length > n ? [...a.slice(0, n), `… +${a.length - n}` as unknown as T] : a);
  const prev = get(`SELECT * FROM agent_sessions WHERE project_id=? ${currentId ? 'AND id<>?' : ''} ORDER BY id DESC LIMIT 1`, ...(currentId ? [pid, currentId] : [pid]));
  const lastSync = get('SELECT MAX(last_sync_at) t FROM agent_sessions WHERE project_id=?', pid)?.t ?? null;
  const inProgress = all(`SELECT id, title, updated_at FROM tasks WHERE project_id=? AND status='in_progress' ORDER BY updated_at`, pid);
  const notMet = all(`SELECT id, title FROM tasks WHERE project_id=? AND status='done' AND criteria!='' AND criteria_met=0`, pid);
  const unproven = all(`SELECT id, name, status FROM features WHERE project_id=? AND status IN ('implemented','to_test') ORDER BY updated_at DESC LIMIT 8`, pid);
  const locs = listLocations(pid);
  const modified = locs.filter((l) => since(l.last_modified, lastSync)).map((l) => l.name || l.path);
  const dirty = locs.filter((l) => l.git && !l.git.error && (l.git.uncommitted || l.git.untracked)).map((l) => `${l.name || l.path} : ${l.git.uncommitted} non commitée(s), ${l.git.untracked} non suivi(s)`);
  const out: Record<string, unknown> = {};
  if (prev) {
    const extra = Object.fromEntries((['goal', 'done', 'remaining', 'files', 'tests', 'next_action'] as const).filter((k) => prev[k]).map((k) => [k, compact ? String(prev[k]).slice(0, 300) : prev[k]]));
    out.previous_session = { id: prev.id, agent: prev.agent, started_at: prev.started_at, ...(compact ? {} : { last_sync_at: prev.last_sync_at, ended_at: prev.ended_at }), interrupted: !prev.ended_at, ...(prev.summary ? { summary: prev.summary.slice(0, compact ? 300 : 400) } : {}), ...extra };
  }
  if (!compact || (prev && !prev.ended_at)) out.last_sync_at = lastSync;
  if (inProgress.length && !compact) out.tasks_in_progress = inProgress.map((t) => `#${t.id} ${t.title} (depuis ${t.updated_at})`);
  if (notMet.length) out.done_without_criteria = cap(notMet.map((t) => `#${t.id} ${t.title}`));
  if (unproven.length) out.features_not_yet_tested = compact ? unproven.length : unproven.map((f) => `#${f.id} ${f.name} [${f.status}]`);
  if (modified.length) out.locations_modified_since_last_sync = cap(modified);
  if (dirty.length) out.local_uncommitted = cap(dirty, 2);
  const actions: string[] = [];
  if (prev && !prev.ended_at) actions.push(`La session précédente (#${prev.id}, ${prev.agent}, ouverte ${prev.started_at}) ne s'est pas terminée par une synchronisation de fin : comparer le code et les statuts, puis proposer une régularisation à l'utilisateur. Ne rien conclure seul.`);
  if (inProgress.length) actions.push(`${inProgress.length} tâche(s) restée(s) en cours : vérifier dans le code si elles avancent, sont finies ou bloquées, puis demander avant de changer leur statut.`);
  if (modified.length && lastSync) actions.push(`Fichiers modifiés depuis la dernière synchronisation (${modified.join(', ')}) : travail peut-être non déclaré.`);
  if (notMet.length) actions.push(`Tâche(s) terminée(s) dont les critères ne sont pas cochés : ${notMet.map((t) => '#' + t.id).join(', ')}.`);
  if (actions.length) out.actions = actions;
  return out;
}
