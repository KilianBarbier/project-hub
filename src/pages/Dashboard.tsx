import { NewUI } from './NewUI';
import { Link } from 'react-router-dom';
import { useQuery } from '../lib/hooks';
import { ago, plural } from '../lib/format';
import { HEALTH, PROJECT_STATUS, projectTone, TASK_STATUS, taskTone, REQUEST_STATUS, RELEASE_STAGE, label } from '../lib/status';
import { Status, Progress, Empty, ErrorState, Skeleton } from '../components/ui';
import { ActivityList } from '../components/ActivityList';
import { ImportDialog } from '../components/ImportDialog';
import { useState } from 'react';

export function Dashboard({ onCreate }: { onCreate: () => void }) {
  const { data, error, loading, reload } = useQuery<any>('/dashboard');
  const [importing, setImporting] = useState(false);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading || !data) return <Skeleton rows={6} />;
  const { counts, projects } = data;
  if (projects.length) return (
    <>
      <ImportDialog open={importing} onClose={() => setImporting(false)} />
      <NewUI embedded actions={<>
        <button className="btn" onClick={() => setImporting(true)}>Importer un projet existant</button>
        <button className="btn btn-primary" onClick={onCreate}>Nouveau projet</button>
      </>} />
    </>
  );
  const flagged = projects.filter((p: any) => p.summary.health === 'attention' || p.summary.health === 'watch');

  return (
    <div className="max-w-[1320px] mx-auto px-8 py-7 max-[900px]:px-4 anim-in">
      <header className="flex items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-[20px] font-semibold tracking-[-0.015em]">Vue d'ensemble</h1>
          <p className="text-text-2 mt-0.5">{headline(counts)}</p>
        </div>
        <div className="flex gap-2">
          <button className="btn" onClick={() => setImporting(true)}>Importer un projet existant</button>
          <button className="btn btn-primary" onClick={onCreate}>Nouveau projet</button>
        </div>
      </header>
      <ImportDialog open={importing} onClose={() => setImporting(false)} />

      {!projects.length ? (
        <div className="border border-line rounded-md bg-surface">
          <Empty title="Aucun projet pour le moment"
            action={<div className="flex gap-2 justify-center"><button className="btn" onClick={() => setImporting(true)}>Importer un projet existant</button><button className="btn btn-primary" onClick={onCreate}>Créer un premier projet</button><button className="btn btn-ghost" onClick={() => window.dispatchEvent(new Event('ph:guide'))}>Guide de démarrage</button></div>}>
            Ajoutez un projet pour suivre son avancement, ses fonctionnalités et ses problèmes. Pour un projet déjà commencé, Claude peut aussi l'analyser et proposer une organisation.
          </Empty>
        </div>
      ) : (
        <>
          <dl className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-px bg-line border border-line rounded-md overflow-hidden mb-7">
            <Stat label="En cours" value={counts.active} />
            <Stat label="En pause" value={counts.paused} />
            <Stat label="Terminés" value={counts.done} />
            <Stat label="Intervention requise" value={counts.attention} tone={counts.attention ? 'bad' : undefined} />
            <Stat label="Tâches terminées" value={`${data.tasks.done}/${data.tasks.total}`} sub={data.tasks.total ? `${data.progress} % sur les projets en cours` : 'Aucune tâche planifiée'} />
          </dl>

          <div className="grid grid-cols-[1fr_340px] gap-8 max-[1180px]:grid-cols-1">
            <div className="min-w-0 space-y-8">
              {flagged.length > 0 && (
                <section>
                  <h2 className="section-title mb-2.5">À traiter</h2>
                  <ul className="border border-line rounded-md bg-surface divide-y divide-line">
                    {flagged.map((p: any) => (
                      <li key={p.id}>
                        <Link to={`/p/${p.id}`} className="flex items-start gap-3 px-4 py-3 hover:bg-hover transition-colors">
                          <span className="mt-[7px] size-[7px] rounded-full shrink-0" style={{ background: p.summary.health === 'attention' ? 'var(--bad)' : 'var(--warn)' }} />
                          <div className="min-w-0 flex-1">
                            <div className="font-medium">{p.name}</div>
                            <div className="text-[13px] text-text-2">{p.summary.signals.map((s: any) => s.text).join(' · ')}</div>
                          </div>
                          <span className="text-text-3 text-[13px] self-center">Ouvrir →</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <section>
                <h2 className="section-title mb-2.5">Projets</h2>
                <div className="border border-line rounded-md bg-surface overflow-x-auto">
                  <table className="w-full text-left border-collapse table-fixed min-w-[640px]">
                    <thead>
                      <tr className="text-[12px] text-text-3 border-b border-line">
                        <th className="font-medium px-4 py-2 w-[32%]">Projet</th>
                        <th className="font-medium px-3 py-2 w-[110px]">Statut</th>
                        <th className="font-medium px-3 py-2 w-[130px]">Avancement</th>
                        <th className="font-medium px-3 py-2 w-[170px]">Santé</th>
                        <th className="font-medium px-3 py-2">Prochaine étape</th>
                        <th className="font-medium px-4 py-2 text-right w-[110px] max-[1280px]:hidden">Activité</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {projects.map((p: any) => <ProjectRow key={p.id} p={p} />)}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>

            <aside className="space-y-8 min-w-0">
              <section>
                <h2 className="section-title mb-2.5">Prochaines étapes</h2>
                {data.upcoming.length ? (
                  <ul className="space-y-px">
                    {data.upcoming.map((t: any) => (
                      <li key={t.id}>
                        <Link to={`/p/${t.project_id}/roadmap`} className="block px-2 -mx-2 py-1.5 rounded hover:bg-hover">
                          <div className="flex items-center gap-2 text-[13.5px]">
                            <Status tone={taskTone[t.status as keyof typeof taskTone]} hollow={t.status === 'todo'}><span className="sr-only">{label(TASK_STATUS, t.status)}</span></Status>
                            <span className="truncate">{t.title}</span>
                          </div>
                          <div className="text-[12px] text-text-3 pl-[15px] truncate">{t.project_name}{t.phase_name ? ` · ${t.phase_name}` : ''}</div>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-[13px] text-text-3">Aucune tâche planifiée dans les projets en cours.</p>}
              </section>

              <section>
                <h2 className="section-title mb-2.5">Demandes en attente</h2>
                {data.requests.length ? (
                  <ul className="space-y-px">
                    {data.requests.map((r: any) => (
                      <li key={r.id}>
                        <Link to={`/p/${r.project_id}/requests`} className="block px-2 -mx-2 py-1.5 rounded hover:bg-hover">
                          <div className="text-[13.5px] truncate">{r.title}</div>
                          <div className="text-[12px] text-text-3">{r.project_name} · {label(REQUEST_STATUS, r.status)} · {ago(r.created_at)}</div>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-[13px] text-text-3">Aucune demande en attente d'analyse ou de validation.</p>}
              </section>

              <section>
                <h2 className="section-title mb-2.5">Activité récente</h2>
                <ActivityList items={data.activity} showProject compact />
              </section>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}

function headline(c: any) {
  if (!c.total) return 'Commencez par ajouter un projet.';
  const parts = [plural(c.active, 'projet en cours', 'projets en cours')];
  if (c.attention) parts.push(`${c.attention} nécessite${c.attention > 1 ? 'nt' : ''} une intervention`);
  else parts.push('aucun ne nécessite d’intervention');
  return parts.join(' · ') + '.';
}

function Stat({ label, value, tone, sub }: { label: string; value: any; tone?: 'bad'; sub?: string }) {
  return (
    <div className="px-4 py-3 bg-surface">
      <dt className="text-[12.5px] text-text-2">{label}</dt>
      <dd className="num text-[22px] font-medium mt-0.5 leading-tight" style={tone ? { color: 'var(--bad)' } : undefined}>{value}</dd>
      {sub && <dd className="text-[12px] text-text-3 mt-0.5">{sub}</dd>}
    </div>
  );
}

function ProjectRow({ p }: { p: any }) {
  const s = p.summary;
  const h = HEALTH[s.health as keyof typeof HEALTH];
  return (
    <tr className="hover:bg-hover transition-colors group">
      <td className="px-4 py-3">
        <Link to={`/p/${p.id}`} className="font-medium hover:underline underline-offset-2 decoration-line-strong">{p.name}</Link>
        <div className="text-[12.5px] text-text-3 truncate">{p.description || '—'}</div>
      </td>
      <td className="px-3 py-3">
        <Status tone={projectTone[p.status as keyof typeof projectTone]}>{label(PROJECT_STATUS, p.status)}</Status>
        {p.release_stage !== 'development' && <div className="text-[12px] text-text-3 mt-0.5">{label(RELEASE_STAGE, p.release_stage)}</div>}
      </td>
      <td className="px-3 py-3">
        {s.tasks.total ? <Progress value={s.progress} width={72} /> : <span className="text-[12.5px] text-text-3">Non planifié</span>}
      </td>
      <td className="px-3 py-3"><Status tone={h.tone}>{h.label}</Status></td>
      <td className="px-3 py-3">
        <div className="text-[13px] truncate text-text-2">{s.next_step?.title ?? <span className="text-text-3">—</span>}</div>
      </td>
      <td className="px-4 py-3 text-right text-[12.5px] text-text-3 whitespace-nowrap max-[1280px]:hidden">{ago(s.last_activity?.created_at ?? p.updated_at)}</td>
    </tr>
  );
}
