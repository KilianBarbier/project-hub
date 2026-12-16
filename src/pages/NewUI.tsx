import { Link } from 'react-router-dom';
import { useQuery } from '../lib/hooks';
import { ago } from '../lib/format';
import { HEALTH, RELEASE_STAGE, label } from '../lib/status';
import { ErrorState, Skeleton } from '../components/ui';
import { KabeLogo } from '../components/KabeLogo';

/* Proposition d'interface — /new-ui.
   Principes : peu de décor (ni bandeau, ni liseré, ni ombre), hiérarchie par la
   graisse et l'espace, données denses et alignées, couleur réservée à l'état.
   Le rouge Kabé ne sert qu'à ce qui demande une action. */

const HEALTH_COLOR: Record<string, string> = { good: 'var(--ok)', watch: 'var(--warn)', attention: 'var(--brand)', idle: 'var(--text-3)' };
const display = 'font-[family-name:var(--font-display)]';

export function NewUI() {
  const { data, error, reload } = useQuery<any>('/dashboard');
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <div className="p-10"><Skeleton rows={8} /></div>;
  const { counts, projects, upcoming, activity, tasks } = data;
  const toVerify = projects.reduce((n: number, p: any) => n + p.summary.features.to_verify, 0);
  const openIssues = projects.reduce((n: number, p: any) => n + p.summary.issues.open, 0);
  const critical = projects.reduce((n: number, p: any) => n + p.summary.issues.critical, 0);
  const focus = upcoming[0];

  return (
    <div className="min-h-full bg-bg">
      <header className="border-b border-line">
        <div className="max-w-[1280px] mx-auto px-6 h-12 flex items-center gap-3">
          <KabeLogo height={14} />
          <span className="text-text-3">/</span>
          <span className="text-[13.5px] font-semibold">Project Hub</span>
          <span className="text-[11px] font-medium text-text-3 border border-line rounded px-1.5">aperçu</span>
          <span className="flex-1" />
          <Link to="/" className="text-[13px] text-text-2 hover:text-text">Interface actuelle</Link>
        </div>
      </header>

      <main className="max-w-[1280px] mx-auto px-6 py-8">
        {/* Titre + chiffres sur une ligne, sans cartes */}
        <div className="flex items-end justify-between gap-8 flex-wrap mb-8">
          <div>
            <h1 className={`${display} text-[26px] font-bold tracking-[-0.025em]`}>Vue d'ensemble</h1>
            <p className="text-[13.5px] text-text-2 mt-1">
              {counts.active} en cours{counts.paused ? ` · ${counts.paused} en pause` : ''}{counts.attention ? ` · ${counts.attention} à débloquer` : ''}
            </p>
          </div>
          <dl className="flex gap-10 max-[700px]:gap-6">
            <Metric label="Tâches terminées" value={<>{tasks.done}<span className="text-text-3">/{tasks.total}</span></>} />
            <Metric label="À vérifier" value={toVerify} alert={toVerify > 0} />
            <Metric label="Problèmes ouverts" value={openIssues} alert={critical > 0} />
          </dl>
        </div>

        {/* Prochaine action : une ligne, pas un bandeau */}
        {focus && (
          <Link to={`/p/${focus.project_id}/roadmap`} className="group flex items-center gap-3 mb-8 text-[13.5px]">
            <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-text-3">Ensuite</span>
            <span className="font-semibold group-hover:underline underline-offset-4">{focus.title}</span>
            <span className="text-text-3">{focus.project_name}</span>
            <span className="text-text-3 transition-transform group-hover:translate-x-0.5">→</span>
          </Link>
        )}

        {/* Projets : tableau dense et aligné */}
        <section className="mb-12">
          <div className="grid grid-cols-[minmax(220px,1.6fr)_140px_minmax(160px,1fr)_minmax(140px,1fr)_70px_90px] gap-x-6 px-3 pb-2 text-[11.5px] text-text-3 border-b border-line max-[1000px]:hidden">
            <span>Projet</span><span>Avancement</span><span>Fonctionnalités</span><span>Phase</span><span className="text-right">Problèmes</span><span className="text-right">Activité</span>
          </div>
          {projects.map((p: any) => <ProjectRow key={p.id} p={p} />)}
        </section>

        <div className="grid grid-cols-[1.3fr_1fr] gap-12 max-[1000px]:grid-cols-1">
          <section className="min-w-0">
            <SectionTitle n={upcoming.length}>Prochaines étapes</SectionTitle>
            <ol>
              {upcoming.slice(0, 8).map((t: any, i: number) => (
                <li key={t.id}>
                  <Link to={`/p/${t.project_id}/roadmap`} className="flex items-baseline gap-3 py-2 px-3 -mx-3 rounded-md hover:bg-hover text-[13.5px]">
                    <span className="num text-[12px] text-text-3 w-5">{i + 1}</span>
                    <span className="flex-1 min-w-0 truncate">{t.title}</span>
                    {(t.priority === 'high' || t.priority === 'critical') && <span className="text-[12px] text-brand">{t.priority === 'critical' ? 'critique' : 'haute'}</span>}
                    <span className="text-[12px] text-text-3 shrink-0">{t.project_name}</span>
                  </Link>
                </li>
              ))}
            </ol>
          </section>
          <section className="min-w-0">
            <SectionTitle>Activité</SectionTitle>
            <ol>
              {activity.slice(0, 8).map((a: any) => (
                <li key={a.id} className="flex gap-3 py-2 text-[13px]">
                  <span className="text-[12px] text-text-3 w-[70px] shrink-0 pt-px">{ago(a.created_at).replace('il y a ', '')}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{a.summary}</span>
                    <span className="text-[12px] text-text-3">{a.project_name} · {a.actor === 'user' ? 'toi' : a.actor}</span>
                  </span>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </main>
    </div>
  );
}

function SectionTitle({ children, n }: { children: React.ReactNode; n?: number }) {
  return <h2 className="text-[13px] font-semibold mb-2 flex gap-2">{children}{n !== undefined && <span className="text-text-3 font-normal">{n}</span>}</h2>;
}

function Metric({ label, value, alert }: { label: string; value: React.ReactNode; alert?: boolean }) {
  return (
    <div>
      <dt className="text-[12px] text-text-3">{label}</dt>
      <dd className={`${display} text-[26px] font-bold tracking-[-0.03em] leading-tight mt-0.5 ${alert ? 'text-brand' : ''}`}>{value}</dd>
    </div>
  );
}

function ProjectRow({ p }: { p: any }) {
  const s = p.summary, f = s.features, h = HEALTH[s.health as keyof typeof HEALTH];
  const rest = Math.max(0, f.total - f.validated - f.to_verify - f.broken);
  const parts = [
    { n: f.validated, color: 'var(--ok)', label: 'validées' },
    { n: f.to_verify, color: 'var(--warn)', label: 'à vérifier' },
    { n: f.broken, color: 'var(--bad)', label: 'cassées' },
    { n: rest, color: 'var(--line-strong)', label: 'à faire' },
  ].filter((x) => x.n > 0);
  const blockers = s.maturity?.blockers?.length ?? 0;
  return (
    <Link to={`/p/${p.id}`} className="grid grid-cols-[minmax(220px,1.6fr)_140px_minmax(160px,1fr)_minmax(140px,1fr)_70px_90px] gap-x-6 items-center px-3 py-3.5 border-b border-line hover:bg-hover transition-colors max-[1000px]:grid-cols-2 max-[1000px]:gap-y-2">
      <span className="min-w-0 max-[1000px]:col-span-2">
        <span className="flex items-center gap-2">
          <span className="size-[7px] rounded-full shrink-0" style={{ background: HEALTH_COLOR[s.health] }} title={h.label} />
          <span className="text-[14px] font-semibold truncate">{p.name}</span>
          {p.version && <span className="num text-[11.5px] text-text-3">v{p.version}</span>}
        </span>
        <span className="block text-[12.5px] text-text-3 truncate mt-0.5 pl-[15px]">
          {s.next_step ? <>Ensuite : <span className="text-text-2">{s.next_step.title}</span></> : h.label}
        </span>
      </span>
      <span className="flex items-center gap-2.5">
        <span className="flex-1 h-1 rounded-full bg-sunken overflow-hidden"><span className="block h-full bg-text" style={{ width: `${s.progress}%` }} /></span>
        <span className="num text-[12px] w-9 text-right">{s.progress}%</span>
      </span>
      <span title={parts.map((x) => `${x.n} ${x.label}`).join(' · ')}>
        <span className="flex h-1 gap-[2px] rounded-full overflow-hidden bg-sunken">
          {parts.map((x) => <span key={x.label} style={{ flex: x.n, background: x.color }} />)}
        </span>
        <span className="block text-[12px] text-text-3 mt-1">{f.total ? `${f.validated}/${f.total} validées` : 'aucune'}{f.to_verify ? ` · ${f.to_verify} à vérifier` : ''}</span>
      </span>
      <span className="min-w-0 text-[12.5px]">
        <span className="block truncate">{s.current_phase?.name ?? '—'}</span>
        <span className="block text-[12px] text-text-3">{blockers ? `${blockers} bloquant${blockers > 1 ? 's' : ''} publication` : label(RELEASE_STAGE, p.release_stage)}</span>
      </span>
      <span className={`num text-[13px] text-right ${s.issues.critical ? 'text-brand font-semibold' : ''}`}>{s.issues.open}</span>
      <span className="text-[12px] text-text-3 text-right">{ago(s.last_activity?.created_at)}</span>
    </Link>
  );
}
