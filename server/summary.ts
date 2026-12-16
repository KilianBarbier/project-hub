import { all, get, Row } from './db.ts';
import { MATURITY_DIMENSIONS } from '../shared/constants.ts';

const OPEN_ISSUE = "status NOT IN ('verified','closed')";
const PRIO = "CASE priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END";

export type Signal = { level: 'attention' | 'watch'; text: string };

/** Synthèse calculée d'un projet : utilisée par le dashboard, la fiche et l'API IA. */
export function summarize(p: Row) {
  const id = p.id;
  const tasks = get(
    `SELECT COUNT(*) total, SUM(status='done') done, SUM(status='blocked') blocked, SUM(status='in_progress') doing FROM tasks WHERE project_id=?`, id,
  )!;
  const feats = all(`SELECT status, COUNT(*) n FROM features WHERE project_id=? GROUP BY status`, id);
  const fc = Object.fromEntries(feats.map((f) => [f.status, f.n])) as Record<string, number>;
  const featTotal = feats.reduce((s, f) => s + f.n, 0);
  const issues = all(`SELECT kind, severity, status FROM issues WHERE project_id=? AND ${OPEN_ISSUE}`, id);
  const currentPhase = get(
    `SELECT id, name, status FROM phases WHERE project_id=? AND status!='done' ORDER BY position, id LIMIT 1`, id,
  );
  const next = get(
    `SELECT id, title, status FROM tasks WHERE project_id=? AND status IN ('todo','in_progress','waiting')
     ORDER BY (phase_id IS NOT ?) , status='in_progress' DESC, ${PRIO}, position, id LIMIT 1`, id, currentPhase?.id ?? null,
  );
  const lastActivity = get(`SELECT created_at, summary FROM activity WHERE project_id=? ORDER BY id DESC LIMIT 1`, id);
  const maturity = maturityOf(id);
  const newRequests = get(`SELECT COUNT(*) n FROM requests WHERE project_id=? AND status IN ('new','to_analyze','to_validate')`, id)!.n;

  const signals: Signal[] = [];
  const crit = issues.filter((i) => i.severity === 'critical' || i.severity === 'major').length;
  const sec = issues.filter((i) => i.kind === 'security').length;
  if (tasks.blocked) signals.push({ level: 'attention', text: `${tasks.blocked} tâche${tasks.blocked > 1 ? 's' : ''} bloquée${tasks.blocked > 1 ? 's' : ''}` });
  if (sec) signals.push({ level: 'attention', text: `${sec} problème${sec > 1 ? 's' : ''} de sécurité non vérifié${sec > 1 ? 's' : ''}` });
  if (crit) signals.push({ level: 'attention', text: `${crit} problème${crit > 1 ? 's' : ''} grave${crit > 1 ? 's' : ''} ouvert${crit > 1 ? 's' : ''}` });
  if (fc.broken) signals.push({ level: 'attention', text: `${fc.broken} fonctionnalité${fc.broken > 1 ? 's' : ''} défectueuse${fc.broken > 1 ? 's' : ''}` });
  const toVerify = (fc.implemented ?? 0) + (fc.to_test ?? 0);
  if (toVerify) signals.push({ level: 'watch', text: `${toVerify} fonctionnalité${toVerify > 1 ? 's' : ''} jamais vérifiée${toVerify > 1 ? 's' : ''}` });
  if (newRequests) signals.push({ level: 'watch', text: `${newRequests} demande${newRequests > 1 ? 's' : ''} à traiter` });
  if (p.status === 'active' && lastActivity) {
    const days = (Date.now() - Date.parse(lastActivity.created_at + 'Z')) / 864e5;
    if (days > 14) signals.push({ level: 'watch', text: `Aucune activité depuis ${Math.floor(days)} jours` });
  }
  if (p.status === 'active' && !tasks.total && !featTotal) signals.push({ level: 'watch', text: 'Roadmap et fonctionnalités non définies' });
  if (p.status === 'active' && !next && tasks.total > tasks.done) signals.push({ level: 'watch', text: 'Aucune prochaine étape définie' });

  const locs = get(`SELECT SUM(status='inaccessible') gone, SUM(role_state='proposed') prop, SUM(role_state='unidentified') unid FROM locations WHERE project_id=? AND removed_at IS NULL`, id)!;
  if (locs.gone) signals.push({ level: 'watch', text: `${locs.gone} emplacement${locs.gone > 1 ? 's' : ''} inaccessible${locs.gone > 1 ? 's' : ''}` });
  if (locs.prop) signals.push({ level: 'watch', text: `${locs.prop} rôle${locs.prop > 1 ? 's' : ''} d'emplacement à confirmer` });

  const health = p.status !== 'active' ? 'idle' : signals.some((s) => s.level === 'attention') ? 'attention' : signals.length ? 'watch' : 'good';

  return {
    progress: tasks.total ? Math.round((tasks.done / tasks.total) * 100) : 0,
    tasks: { total: tasks.total, done: tasks.done ?? 0, blocked: tasks.blocked ?? 0, in_progress: tasks.doing ?? 0 },
    features: { total: featTotal, validated: fc.validated ?? 0, to_verify: toVerify, broken: fc.broken ?? 0, remaining: (fc.not_started ?? 0) + (fc.in_progress ?? 0), byStatus: fc },
    issues: { open: issues.length, critical: crit, security: sec },
    current_phase: currentPhase ?? null,
    next_step: next ?? null,
    last_activity: lastActivity ?? null,
    new_requests: newRequests,
    maturity,
    signals,
    health,
  };
}

/** Évaluation de maturité : ce qui empêche une publication. */
export function maturityOf(projectId: number) {
  const rows = all(`SELECT dimension, status, note FROM maturity WHERE project_id=?`, projectId);
  const map = new Map(rows.map((r) => [r.dimension, r]));
  const dims = MATURITY_DIMENSIONS.map((d) => ({
    key: d.key, label: d.label, blocking: d.blocking,
    status: (map.get(d.key)?.status as string) ?? 'not_started',
    note: (map.get(d.key)?.note as string) ?? '',
  }));
  const blockers: string[] = [];
  for (const d of dims) if (d.blocking && d.status !== 'validated' && d.status !== 'na') blockers.push(`${d.label} : non validé`);
  const openSec = get(`SELECT COUNT(*) n FROM issues WHERE project_id=? AND kind='security' AND ${OPEN_ISSUE}`, projectId)!.n;
  if (openSec) blockers.push(`${openSec} problème(s) de sécurité non vérifié(s)`);
  const openCrit = get(`SELECT COUNT(*) n FROM issues WHERE project_id=? AND severity='critical' AND ${OPEN_ISSUE}`, projectId)!.n;
  if (openCrit) blockers.push(`${openCrit} problème(s) critique(s) ouvert(s)`);
  const unverified = get(
    `SELECT COUNT(*) n FROM features WHERE project_id=? AND priority IN ('high','critical') AND status NOT IN ('validated')`, projectId,
  )!.n;
  if (unverified) blockers.push(`${unverified} fonctionnalité(s) prioritaire(s) non validée(s)`);
  const applicable = dims.filter((d) => d.status !== 'na');
  const validated = applicable.filter((d) => d.status === 'validated').length;
  return { dimensions: dims, validated, applicable: applicable.length, blockers, ready: blockers.length === 0 };
}
