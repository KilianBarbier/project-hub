import { Router } from 'express';
import { all } from '../db.ts';
import { wrap } from '../http.ts';
import { summarize } from '../summary.ts';

export const dashboard = Router();

dashboard.get('/', wrap(() => {
  const projects = all("SELECT * FROM projects WHERE status!='archived' ORDER BY updated_at DESC").map((p) => ({ ...p, summary: summarize(p) }) as any);
  const count = (s: string) => projects.filter((p) => p.status === s).length;
  const active = projects.filter((p) => p.status === 'active');
  const totals = active.reduce((a, p) => ({ done: a.done + p.summary.tasks.done, total: a.total + p.summary.tasks.total }), { done: 0, total: 0 });
  return {
    counts: {
      total: projects.length, active: count('active'), paused: count('paused'), done: count('done'),
      attention: projects.filter((p) => p.summary.health === 'attention').length,
      archived: all("SELECT COUNT(*) n FROM projects WHERE status='archived'")[0].n,
    },
    progress: totals.total ? Math.round((totals.done / totals.total) * 100) : 0,
    tasks: totals,
    projects,
    activity: all(`SELECT a.*, p.name project_name FROM activity a LEFT JOIN projects p ON p.id=a.project_id ORDER BY a.id DESC LIMIT 15`),
    requests: all(`SELECT r.id, r.title, r.status, r.created_at, r.project_id, p.name project_name FROM requests r JOIN projects p ON p.id=r.project_id
                   WHERE r.status IN ('new','to_analyze','to_validate') ORDER BY r.id DESC LIMIT 8`),
    upcoming: all(`SELECT t.id, t.title, t.status, t.priority, t.project_id, p.name project_name, ph.name phase_name FROM tasks t
                   JOIN projects p ON p.id=t.project_id LEFT JOIN phases ph ON ph.id=t.phase_id
                   WHERE p.status='active' AND t.status IN ('in_progress','todo','waiting')
                   ORDER BY t.status='in_progress' DESC, CASE t.priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, t.id LIMIT 8`),
  };
}));
