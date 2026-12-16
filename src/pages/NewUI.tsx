import { Link } from 'react-router-dom';
import { useQuery } from '../lib/hooks';
import { ago } from '../lib/format';
import { HEALTH, RELEASE_STAGE, PROJECT_STATUS, label } from '../lib/status';
import { ErrorState, Skeleton } from '../components/ui';
import { KabeLogo } from '../components/KabeLogo';

/* Proposition d'interface plus visuelle (identité Kabé) — /new-ui.
   Mêmes données que la vue d'ensemble ; les liens mènent à l'interface actuelle. */

const HEALTH_COLOR: Record<string, string> = { good: 'var(--ok)', watch: 'var(--warn)', attention: 'var(--brand)', idle: 'var(--text-3)' };
const display = 'font-[family-name:var(--font-display)]';

export function NewUI() {
  const { data, error, reload } = useQuery<any>('/dashboard');
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <div className="p-10"><Skeleton rows={8} /></div>;
  const { counts, projects, upcoming, activity, tasks } = data;
  const focus = upcoming[0];
  const toVerify = projects.reduce((n: number, p: any) => n + p.summary.features.to_verify, 0);
  const openIssues = projects.reduce((n: number, p: any) => n + p.summary.issues.open, 0);

  return (
    <div className="min-h-full bg-bg">
      <header className="sticky top-0 z-10 bg-bg/90 backdrop-blur border-b border-line">
        <div className="max-w-[1360px] mx-auto px-8 h-[60px] flex items-center gap-4 max-[700px]:px-4">
          <KabeLogo height={18} />
          <span className="w-px h-5 bg-line-strong" />
          <span className={`${display} font-bold text-[15px]`}>Project Hub</span>
          <span className="text-[11px] font-semibold uppercase tracking-[0.12em] px-2 py-0.5 rounded-full bg-brand text-white">Aperçu</span>
          <span className="flex-1" />
          <Link to="/" className="text-[13px] text-text-2 hover:text-text">← Interface actuelle</Link>
        </div>
      </header>

      <main className="max-w-[1360px] mx-auto px-8 pb-16 max-[700px]:px-4">
        {/* En-tête : une phrase, quatre chiffres */}
        <section className="pt-12 pb-10 grid grid-cols-[1.1fr_1fr] gap-10 items-end max-[1000px]:grid-cols-1">
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand mb-3">Vue d'ensemble</p>
            <h1 className={`${display} text-[52px] leading-[1.02] font-extrabold tracking-[-0.035em] max-[700px]:text-[36px]`}>
              {counts.active} projet{counts.active > 1 ? 's' : ''} en cours.<br />
              <span className="text-text-3">{counts.attention ? `${counts.attention} demande${counts.attention > 1 ? 'nt' : ''} ton attention.` : 'Rien ne bloque.'}</span>
            </h1>
          </div>
          <div className="grid grid-cols-4 gap-px bg-line border border-line rounded-xl overflow-hidden max-[700px]:grid-cols-2">
            <Kpi value={`${tasks.done}/${tasks.total}`} label="Tâches terminées" />
            <Kpi value={toVerify} label="Fonctionnalités à vérifier" hot={toVerify > 0} />
            <Kpi value={openIssues} label="Problèmes ouverts" />
            <Kpi value={counts.paused} label="En pause" />
          </div>
        </section>

        {/* Prochaine action : bloc inversé, impossible à rater */}
        {focus && (
          <Link to={`/p/${focus.project_id}/roadmap`} className="group block rounded-2xl bg-text text-bg p-8 mb-12 relative overflow-hidden max-[700px]:p-6">
            <span className="absolute right-0 top-0 h-full w-2 bg-brand" />
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] opacity-60 mb-3">Prochaine action · {focus.project_name}</p>
            <div className="flex items-end justify-between gap-6 flex-wrap">
              <p className={`${display} text-[30px] leading-tight font-bold tracking-[-0.02em] max-w-[900px] max-[700px]:text-[22px]`}>{focus.title}</p>
              <span className="text-[14px] font-semibold flex items-center gap-2">Ouvrir <span className="transition-transform group-hover:translate-x-1">→</span></span>
            </div>
            {focus.phase_name && <p className="mt-3 text-[13px] opacity-60">Phase : {focus.phase_name}</p>}
          </Link>
        )}

        {/* Projets : cartes visuelles */}
        <SectionTitle n={projects.length}>Projets</SectionTitle>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(400px,1fr))] gap-5 mb-14 max-[700px]:grid-cols-1">
          {projects.map((p: any) => <ProjectCard key={p.id} p={p} />)}
        </div>

        {/* Étapes et activité */}
        <div className="grid grid-cols-[1.2fr_1fr] gap-10 max-[1000px]:grid-cols-1">
          <section>
            <SectionTitle n={upcoming.length}>Prochaines étapes</SectionTitle>
            <ol className="border-t border-line">
              {upcoming.slice(0, 8).map((t: any, i: number) => (
                <li key={t.id}>
                  <Link to={`/p/${t.project_id}/roadmap`} className="flex items-baseline gap-5 py-4 border-b border-line group">
                    <span className={`${display} text-[28px] font-extrabold w-10 shrink-0 ${i === 0 ? 'text-brand' : 'text-text-3/50'}`}>{String(i + 1).padStart(2, '0')}</span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-[15px] font-medium group-hover:underline underline-offset-4">{t.title}</span>
                      <span className="block text-[12.5px] text-text-3 mt-0.5">{t.project_name}{t.phase_name ? ` · ${t.phase_name}` : ''}</span>
                    </span>
                    {(t.priority === 'high' || t.priority === 'critical') && <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-brand">{t.priority === 'critical' ? 'Critique' : 'Haute'}</span>}
                  </Link>
                </li>
              ))}
            </ol>
          </section>
          <section>
            <SectionTitle>Activité récente</SectionTitle>
            <ol className="relative pl-6 before:absolute before:left-[5px] before:top-2 before:bottom-2 before:w-px before:bg-line-strong">
              {activity.slice(0, 8).map((a: any) => (
                <li key={a.id} className="relative pb-5">
                  <span className={`absolute -left-6 top-[6px] size-[11px] rounded-full border-2 border-bg ${a.actor === 'user' ? 'bg-text' : 'bg-brand'}`} />
                  <p className="text-[14px] leading-snug">{a.summary}</p>
                  <p className="text-[12px] text-text-3 mt-0.5">{a.project_name} · {a.actor === 'user' ? 'toi' : a.actor} · {ago(a.created_at)}</p>
                </li>
              ))}
            </ol>
            <p className="text-[12px] text-text-3 flex gap-4"><span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-text" /> toi</span><span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-brand" /> agent</span></p>
          </section>
        </div>
      </main>
    </div>
  );
}

function SectionTitle({ children, n }: { children: React.ReactNode; n?: number }) {
  return (
    <h2 className={`${display} text-[22px] font-extrabold tracking-[-0.02em] mb-5 flex items-baseline gap-3`}>
      {children}{n !== undefined && <span className="text-[14px] font-semibold text-text-3">{n}</span>}
    </h2>
  );
}

function Kpi({ value, label, hot }: { value: React.ReactNode; label: string; hot?: boolean }) {
  return (
    <div className="bg-surface p-5">
      <div className={`${display} text-[34px] font-extrabold leading-none tracking-[-0.03em] ${hot ? 'text-brand' : ''}`}>{value}</div>
      <div className="text-[12px] text-text-2 mt-2 leading-tight">{label}</div>
    </div>
  );
}

/** Anneau de progression. */
function Ring({ value, size = 92 }: { value: number; size?: number }) {
  const r = (size - 10) / 2, c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} className="shrink-0" role="img" aria-label={`${value} % des tâches terminées`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth="8" />
      {value > 0 && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--text)" strokeWidth="8" strokeLinecap="round"
        strokeDasharray={`${(c * value) / 100} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />}
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" className={display} style={{ fontSize: 22, fontWeight: 800, fill: 'var(--text)' }}>{value}%</text>
    </svg>
  );
}

function ProjectCard({ p }: { p: any }) {
  const s = p.summary, f = s.features, h = HEALTH[s.health as keyof typeof HEALTH];
  const parts = [
    { n: f.validated, color: 'var(--ok)', label: 'validées' },
    { n: f.to_verify, color: 'var(--brand)', label: 'à vérifier' },
    { n: f.broken, color: 'var(--bad)', label: 'cassées' },
    { n: Math.max(0, f.total - f.validated - f.to_verify - f.broken), color: 'var(--line-strong)', label: 'à faire' },
  ].filter((x) => x.n > 0);
  const blockers = s.maturity?.blockers?.length ?? 0;
  return (
    <Link to={`/p/${p.id}`} className="group relative block rounded-2xl border border-line bg-surface p-6 hover:border-text transition-colors">
      {s.health === 'attention' && <span className="absolute left-0 top-6 bottom-6 w-1 rounded-r bg-brand" />}
      <div className="flex items-start gap-5">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 text-[12px] text-text-3 mb-1.5">
            <span className="size-2 rounded-full" style={{ background: HEALTH_COLOR[s.health] }} />
            {h.label} · {label(PROJECT_STATUS, p.status)}{p.version ? ` · v${p.version}` : ''}
          </div>
          <h3 className={`${display} text-[24px] font-extrabold tracking-[-0.025em] leading-tight truncate`}>{p.name}</h3>
          {p.goal && <p className="text-[13px] text-text-2 mt-1.5 line-clamp-2">{p.goal}</p>}
        </div>
        <Ring value={s.progress} />
      </div>

      <div className="mt-6">
        <div className="flex justify-between text-[12px] mb-1.5"><span className="font-semibold">Fonctionnalités</span><span className="text-text-3">{f.validated}/{f.total} validées</span></div>
        <div className="flex h-2.5 rounded-full overflow-hidden gap-[2px] bg-sunken">
          {parts.map((x) => <span key={x.label} style={{ flex: x.n, background: x.color }} title={`${x.n} ${x.label}`} />)}
        </div>
        <div className="flex gap-4 mt-2 text-[11.5px] text-text-2 flex-wrap">
          {parts.map((x) => <span key={x.label} className="flex items-center gap-1.5"><span className="size-2 rounded-sm" style={{ background: x.color }} />{x.n} {x.label}</span>)}
        </div>
      </div>

      <dl className="grid grid-cols-3 gap-4 mt-6 pt-5 border-t border-line">
        <Stat label="Phase" value={s.current_phase?.name ?? '—'} />
        <Stat label="Problèmes" value={s.issues.open} hot={s.issues.critical > 0} />
        <Stat label="Publication" value={blockers ? `${blockers} bloquant${blockers > 1 ? 's' : ''}` : label(RELEASE_STAGE, p.release_stage)} />
      </dl>

      {s.next_step && (
        <div className="mt-5 rounded-xl bg-sunken px-4 py-3 flex items-center gap-3">
          <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-brand shrink-0">Ensuite</span>
          <span className="text-[13.5px] font-medium truncate">{s.next_step.title}</span>
        </div>
      )}
      <p className="text-[11.5px] text-text-3 mt-4">Dernière activité {ago(s.last_activity?.created_at)}</p>
    </Link>
  );
}

function Stat({ label, value, hot }: { label: string; value: React.ReactNode; hot?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] uppercase tracking-[0.1em] text-text-3">{label}</dt>
      <dd className={`text-[13.5px] font-semibold mt-1 truncate ${hot ? 'text-brand' : ''}`}>{value}</dd>
    </div>
  );
}
