import { Link } from 'react-router-dom';
import { useQuery } from '../../lib/hooks';
import { date } from '../../lib/format';
import { TASK_STATUS, label } from '../../lib/status';
import { ActivityList } from '../../components/ActivityList';
import { display } from '../NewUI';
import { Notes, stateSentence } from './Overview';

/* Proposition — fiche projet à lire comme un rapport d'avancement.
   Différente de l'accueil : pas de tuiles. Une frise des phases en tête, puis du texte
   lisible en une colonne, avec à droite les chiffres clés en liste. */

const H2 = ({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) => (
  <div className="flex items-baseline justify-between gap-4 mb-3">
    <h2 className={`${display} text-[19px] font-bold tracking-[-0.02em]`}>{children}</h2>
    {aside && <span className="text-[13px] text-text-3">{aside}</span>}
  </div>
);

export function OverviewNext({ p }: { p: any }) {
  const s = p.summary, m = s.maturity, f = s.features;
  const { data: phases } = useQuery<any[]>(`/projects/${p.id}/phases`);
  const { data: tasks } = useQuery<any[]>(`/projects/${p.id}/tasks`);
  const { data: features } = useQuery<any[]>(`/projects/${p.id}/features`);
  const { data: activity } = useQuery<any[]>(`/projects/${p.id}/activity?limit=6`);

  const current = s.current_phase?.id;
  const nowTasks = (tasks ?? []).filter((t) => t.phase_id === current);
  const toVerify = (features ?? []).filter((x) => x.status === 'implemented' || x.status === 'to_test');

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_300px] gap-14 max-[1100px]:grid-cols-1 max-[1100px]:gap-10">
      <div className="min-w-0 max-w-[760px] space-y-11">
        {phases && phases.length > 0 && <PhaseTrack phases={phases} tasks={tasks ?? []} current={current} />}

        <p className="text-[17px] leading-[1.65]">{stateSentence(p)}</p>

        <section>
          <H2 aside={s.current_phase && <Link to={`/p/${p.id}/roadmap`} className="hover:text-text">{s.current_phase.name} →</Link>}>Maintenant</H2>
          {nowTasks.length ? (
            <ul className="divide-y divide-line border-y border-line">
              {nowTasks.map((t) => {
                const done = t.status === 'done', next = s.next_step?.id === t.id;
                return (
                  <li key={t.id} className="flex items-center gap-3 py-3 text-[14.5px]">
                    <span className={`size-[18px] rounded-full border-2 grid place-items-center shrink-0 ${done ? 'bg-text border-text text-bg' : next ? 'border-brand' : 'border-line-strong'}`}>
                      {done && <svg width="10" height="10" viewBox="0 0 10 10"><path d="M2 5.2 4.2 7.3 8 3" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>}
                    </span>
                    <span className={`flex-1 ${done ? 'text-text-3 line-through decoration-text-3/40' : next ? 'font-semibold' : ''}`}>{t.title}</span>
                    {next ? <span className="text-[12px] font-semibold text-brand">ensuite</span>
                      : !done && t.status !== 'todo' && <span className="text-[12.5px] text-text-3">{label(TASK_STATUS, t.status).toLowerCase()}</span>}
                  </li>
                );
              })}
            </ul>
          ) : <p className="text-[14.5px] text-text-3">{s.next_step ? <>Ensuite : <span className="text-text font-medium">{s.next_step.title}</span></> : 'Aucune tâche planifiée.'}</p>}
        </section>

        {toVerify.length > 0 && (
          <section>
            <H2 aside={<Link to={`/p/${p.id}/features`} className="hover:text-text">Tout voir →</Link>}>
              À vérifier par toi <span className="text-brand">{toVerify.length}</span>
            </H2>
            <p className="text-[14px] text-text-2 mb-3">Codées mais pas encore validées : ouvre l'application et confirme qu'elles marchent.</p>
            <ul className="columns-2 gap-8 max-[700px]:columns-1">
              {toVerify.slice(0, 12).map((x) => (
                <li key={x.id} className="break-inside-avoid py-1.5 text-[14px] flex gap-2.5">
                  <span className="text-text-3">○</span><span>{x.name}</span>
                </li>
              ))}
            </ul>
            {toVerify.length > 12 && <p className="text-[13px] text-text-3 mt-2">et {toVerify.length - 12} autre(s)</p>}
          </section>
        )}

        {!m.ready && m.blockers.length > 0 && (
          <section>
            <H2 aside={<Link to={`/p/${p.id}/maturity`} className="hover:text-text">{m.validated}/{m.applicable} critères →</Link>}>Avant de publier</H2>
            <ul className="space-y-1.5">
              {m.blockers.map((b: string) => <li key={b} className="text-[14px] flex gap-2.5"><span className="text-text-3">—</span>{b}</li>)}
            </ul>
          </section>
        )}

        {s.signals.length > 0 && (
          <section>
            <H2>Points d'attention</H2>
            <ul className="space-y-1.5">
              {s.signals.map((sig: any) => (
                <li key={sig.text} className="flex items-center gap-2.5 text-[14px]">
                  <span className="size-[7px] rounded-full shrink-0" style={{ background: sig.level === 'attention' ? 'var(--brand)' : 'var(--warn)' }} />{sig.text}
                </li>
              ))}
            </ul>
          </section>
        )}

        <Notes p={p} />
      </div>

      <aside className="min-w-0 space-y-10">
        <dl className="divide-y divide-line border-y border-line">
          <Fact k="Avancement" v={`${s.progress} %`} sub={`${s.tasks.done}/${s.tasks.total} tâches`} />
          <Fact k="Fonctionnalités" v={`${f.validated}/${f.total}`} sub="validées" />
          <Fact k="À vérifier" v={f.to_verify} alert={f.to_verify > 0} to={`/p/${p.id}/features`} />
          <Fact k="Problèmes ouverts" v={s.issues.open} alert={s.issues.critical > 0} sub={s.issues.critical ? `${s.issues.critical} critique(s)` : undefined} to={`/p/${p.id}/issues`} />
          <Fact k="Bloquants publication" v={m.blockers.length} to={`/p/${p.id}/maturity`} />
        </dl>
        <section>
          <h2 className="text-[13px] font-semibold mb-2 flex justify-between">Activité <Link to={`/p/${p.id}/history`} className="font-normal text-text-3 hover:text-text">Tout voir</Link></h2>
          <ActivityList items={activity ?? []} compact />
        </section>
        <dl className="text-[13px] space-y-2">
          {([['Objectif', p.goal || '—'], ['Catégorie', p.category || '—'], ['Créé le', date(p.created_at)], ['Mis à jour', date(p.updated_at)],
            ['Emplacements', <Link key="l" to={`/p/${p.id}/locations`} className="hover:underline">{p.locations_count ? `${p.locations_count} suivi(s)` : 'Aucun'}</Link>]] as [string, React.ReactNode][])
            .map(([k, v]) => <div key={k} className="grid grid-cols-[96px_1fr] gap-2"><dt className="text-text-3">{k}</dt><dd className="text-text-2 min-w-0">{v}</dd></div>)}
        </dl>
      </aside>
    </div>
  );
}

function Fact({ k, v, sub, alert, to }: { k: string; v: React.ReactNode; sub?: string; alert?: boolean; to?: string }) {
  const body = (
    <div className="flex items-baseline justify-between gap-3 py-3">
      <dt className="text-[13.5px] text-text-2">{k}</dt>
      <dd className="text-right">
        <span className={`${display} text-[20px] font-bold tracking-[-0.02em] ${alert ? 'text-brand' : ''}`}>{v}</span>
        {sub && <span className="block text-[12px] text-text-3">{sub}</span>}
      </dd>
    </div>
  );
  return to ? <Link to={to} className="block hover:bg-hover -mx-2 px-2 rounded">{body}</Link> : body;
}

/** Phases : une ligne par phase, nom complet, barre et compte de tâches. */
function PhaseTrack({ phases, tasks, current }: { phases: any[]; tasks: any[]; current?: number }) {
  return (
    <section>
      <H2>Phases</H2>
      <ol className="divide-y divide-line border-y border-line">
        {phases.map((ph, i) => {
          const items = tasks.filter((t) => t.phase_id === ph.id);
          const done = items.filter((t) => t.status === 'done').length;
          const finished = ph.status === 'done' || (items.length > 0 && done === items.length);
          const pct = finished ? 100 : items.length ? (done / items.length) * 100 : 0;
          const isCur = ph.id === current;
          return (
            <li key={ph.id} className={`grid grid-cols-[28px_minmax(0,1fr)_140px_52px] items-center gap-4 py-2.5 text-[14px] max-[640px]:grid-cols-[28px_minmax(0,1fr)_52px] ${finished && !isCur ? 'text-text-3' : ''}`}>
              <span className={`size-[22px] rounded-full grid place-items-center text-[11px] font-semibold ${finished ? 'bg-text text-bg' : isCur ? 'bg-brand text-white' : 'border border-line-strong text-text-3'}`}>
                {finished ? <svg width="10" height="10" viewBox="0 0 10 10"><path d="M2 5.2 4.2 7.3 8 3" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg> : i + 1}
              </span>
              <span className={`truncate ${isCur ? 'font-semibold text-text' : ''}`}>{ph.name}{isCur && <span className="ml-2 text-[12px] font-semibold text-brand">en cours</span>}</span>
              <span className="h-1.5 rounded-full bg-line overflow-hidden max-[640px]:hidden"><span className={`block h-full rounded-full ${isCur ? 'bg-brand' : 'bg-text-3'}`} style={{ width: `${pct}%` }} /></span>
              <span className="num text-[12.5px] text-text-3 text-right">{done}/{items.length}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
