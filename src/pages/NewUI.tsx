import { Link } from 'react-router-dom';
import { useQuery } from '../lib/hooks';
import { ago } from '../lib/format';
import { HEALTH, RELEASE_STAGE, PROJECT_STATUS, label } from '../lib/status';
import { ErrorState, Skeleton } from '../components/ui';
import { KabeLogo } from '../components/KabeLogo';

/* Proposition d'interface — /new-ui.
   Grille de tuiles de tailles variées (bento) : gros titres et anneaux, mais sans
   bandeau, sans liseré latéral, sans ombre. Une seule surface par tuile, bordure fine.
   Le rouge Kabé ne marque que ce qui demande une action. */

const HEALTH_COLOR: Record<string, string> = { good: 'var(--ok)', watch: 'var(--warn)', attention: 'var(--brand)', idle: 'var(--text-3)' };
export const display = 'font-[family-name:var(--font-display)]';
export const tile = 'rounded-2xl border border-line bg-[var(--tile)]';

export function NewUI({ embedded, actions }: { embedded?: boolean; actions?: React.ReactNode } = {}) {
  const { data, error, reload } = useQuery<any>('/dashboard');
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <div className="p-10"><Skeleton rows={8} /></div>;
  const { counts, projects, upcoming, activity, tasks } = data;
  const toVerify = projects.reduce((n: number, p: any) => n + p.summary.features.to_verify, 0);
  const featTotal = projects.reduce((n: number, p: any) => n + p.summary.features.total, 0);
  const featOk = projects.reduce((n: number, p: any) => n + p.summary.features.validated, 0);
  const openIssues = projects.reduce((n: number, p: any) => n + p.summary.issues.open, 0);
  const critical = projects.reduce((n: number, p: any) => n + p.summary.issues.critical, 0);
  const taskPct = tasks.total ? Math.round((tasks.done / tasks.total) * 100) : 0;
  const featPct = featTotal ? Math.round((featOk / featTotal) * 100) : 0;

  return (
    <div className="min-h-full bg-bg anim-in">
      {!embedded && <header className="border-b border-line">
        <div className="max-w-[1320px] mx-auto px-6 h-12 flex items-center gap-3">
          <KabeLogo height={14} />
          <span className="text-text-3">/</span>
          <span className="text-[13.5px] font-semibold">Project Hub</span>
          <span className="text-[11px] font-medium text-text-3 border border-line rounded px-1.5">aperçu</span>
          <span className="flex-1" />
          <Link to="/" className="text-[13px] text-text-2 hover:text-text">Interface actuelle</Link>
        </div>
      </header>}

      <main className="max-w-[1320px] mx-auto px-6 pt-10 pb-16 max-[900px]:px-4 max-[900px]:pt-6">
        <div className="flex items-start justify-between gap-4 flex-wrap">
        <h1 className={`${display} text-[44px] leading-none font-extrabold tracking-[-0.035em] max-[700px]:text-[32px]`}>Vue d'ensemble</h1>
        {actions && <div className="flex gap-2">{actions}</div>}
        </div>
        <p className="text-[14px] text-text-2 mt-3 mb-8">
          {counts.active} projet{counts.active > 1 ? 's' : ''} en cours{counts.paused ? ` · ${counts.paused} en pause` : ''}
          {counts.attention ? <> · <span className="text-brand font-medium">{counts.attention} à débloquer</span></> : ' · rien ne bloque'}
        </p>

        {/* Bento : une grande tuile, des petites, la prochaine action */}
        <section className="grid grid-cols-4 grid-rows-[auto_auto] gap-4 mb-12 max-[1000px]:grid-cols-2">
          <div className={`${tile} p-6 row-span-2 col-span-2 flex items-center gap-8 max-[700px]:col-span-2 max-[700px]:flex-col max-[700px]:items-start`}>
            <Ring value={taskPct} size={168} stroke={14} />
            <div className="min-w-0">
              <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-text-3">Avancement global</p>
              <p className={`${display} text-[30px] font-extrabold tracking-[-0.03em] mt-2`}>{tasks.done}<span className="text-text-3">/{tasks.total}</span> tâches</p>
              <div className="mt-5 flex items-center gap-4">
                <Ring value={featPct} size={56} stroke={6} small />
                <div className="text-[13px]">
                  <p className="font-semibold">{featOk}/{featTotal} fonctionnalités validées</p>
                  <p className="text-text-3">{toVerify} en attente de vérification</p>
                </div>
              </div>
            </div>
          </div>
          <Kpi label="À vérifier" value={toVerify} hint="fonctionnalités codées, pas encore validées" alert={toVerify > 0} />
          <Kpi label="Problèmes ouverts" value={openIssues} hint={critical ? `${critical} critique${critical > 1 ? 's' : ''}` : 'aucun critique'} alert={critical > 0} />
          {upcoming[0] ? (
            <Link to={`/p/${upcoming[0].project_id}/roadmap`} className={`${tile} p-5 col-span-2 group hover:border-line-strong transition-colors flex flex-col justify-between gap-4`}>
              <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-text-3 flex justify-between">
                Prochaine action <span className="normal-case tracking-normal font-normal">{upcoming[0].project_name}</span>
              </p>
              <p className={`${display} text-[20px] font-bold tracking-[-0.02em] leading-snug flex items-end justify-between gap-4`}>
                {upcoming[0].title}<span className="text-text-3 transition-transform group-hover:translate-x-1 shrink-0">→</span>
              </p>
            </Link>
          ) : <Kpi label="Prochaine action" value="—" hint="aucune tâche planifiée" />}
        </section>

        <SectionTitle n={projects.length}>Projets</SectionTitle>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(380px,1fr))] gap-4 mb-12 max-[700px]:grid-cols-1">
          {projects.map((p: any) => <ProjectCard key={p.id} p={p} />)}
        </div>

        <div className="grid grid-cols-[1.3fr_1fr] gap-4 max-[1000px]:grid-cols-1">
          <section className={`${tile} p-6 min-w-0`}>
            <SectionTitle n={upcoming.length} small>Prochaines étapes</SectionTitle>
            <ol>
              {upcoming.slice(0, 8).map((t: any, i: number) => (
                <li key={t.id}>
                  <Link to={`/p/${t.project_id}/roadmap`} className="flex items-baseline gap-4 py-2.5 px-3 -mx-3 rounded-lg hover:bg-hover">
                    <span className={`${display} text-[18px] font-extrabold w-7 ${i === 0 ? '' : 'text-text-3'}`}>{String(i + 1).padStart(2, '0')}</span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-[14px] font-medium truncate">{t.title}</span>
                      <span className="block text-[12px] text-text-3">{t.project_name}{t.phase_name ? ` · ${t.phase_name}` : ''}</span>
                    </span>
                    {(t.priority === 'high' || t.priority === 'critical') && <span className="text-[11.5px] font-semibold text-brand">{t.priority === 'critical' ? 'critique' : 'haute'}</span>}
                  </Link>
                </li>
              ))}
            </ol>
          </section>
          <section className={`${tile} p-6 min-w-0`}>
            <SectionTitle small>Activité</SectionTitle>
            <ol>
              {activity.slice(0, 7).map((a: any) => (
                <li key={a.id} className="flex gap-3 py-2">
                  <span className={`mt-[7px] size-[7px] rounded-full shrink-0 ${a.actor === 'user' ? 'bg-text' : 'bg-text-3'}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] truncate">{a.summary}</span>
                    <span className="text-[12px] text-text-3">{a.project_name} · {a.actor === 'user' ? 'toi' : a.actor} · {ago(a.created_at)}</span>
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

function SectionTitle({ children, n, small }: { children: React.ReactNode; n?: number; small?: boolean }) {
  return (
    <h2 className={`${display} ${small ? 'text-[17px] mb-3' : 'text-[24px] mb-4'} font-extrabold tracking-[-0.025em] flex items-baseline gap-2.5`}>
      {children}{n !== undefined && <span className="text-[13px] font-semibold text-text-3">{n}</span>}
    </h2>
  );
}

function Kpi({ label, value, hint, alert }: { label: string; value: React.ReactNode; hint: string; alert?: boolean }) {
  return (
    <div className={`${tile} p-5 flex flex-col justify-between gap-4`}>
      <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-text-3">{label}</p>
      <div>
        <p className={`${display} text-[44px] font-extrabold leading-none tracking-[-0.04em] ${alert ? 'text-brand' : ''}`}>{value}</p>
        <p className="text-[12.5px] text-text-3 mt-2">{hint}</p>
      </div>
    </div>
  );
}

/** Anneau de progression (aucun arc à 0 %). */
export function Ring({ value, size = 88, stroke = 8, small }: { value: number; size?: number; stroke?: number; small?: boolean }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, m = size / 2;
  return (
    <svg width={size} height={size} className="shrink-0" role="img" aria-label={`${value} %`}>
      <circle cx={m} cy={m} r={r} fill="none" stroke="var(--line-strong)" strokeWidth={stroke} />
      {value > 0 && <circle cx={m} cy={m} r={r} fill="none" stroke="var(--text)" strokeWidth={stroke} strokeLinecap="round"
        strokeDasharray={`${(c * value) / 100} ${c}`} transform={`rotate(-90 ${m} ${m})`} />}
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" className={display}
        style={{ fontSize: small ? 14 : size / 4.6, fontWeight: 800, fill: 'var(--text)', letterSpacing: '-0.03em' }}>{value}%</text>
    </svg>
  );
}

function ProjectCard({ p }: { p: any }) {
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
    <Link to={`/p/${p.id}`} className={`${tile} p-6 hover:border-line-strong transition-colors flex flex-col`}>
      <div className="flex items-start gap-5">
        <div className="flex-1 min-w-0">
          <p className="flex items-center gap-2 text-[12px] text-text-3">
            <span className="size-[7px] rounded-full" style={{ background: HEALTH_COLOR[s.health] }} />
            {h.label} · {label(PROJECT_STATUS, p.status)}{p.version ? ` · v${p.version}` : ''}
          </p>
          <h3 className={`${display} text-[26px] font-extrabold tracking-[-0.03em] leading-tight mt-1.5 truncate`}>{p.name}</h3>
          {p.goal && <p className="text-[13px] text-text-2 mt-1.5 line-clamp-2">{p.goal}</p>}
        </div>
        <Ring value={s.progress} size={84} stroke={8} />
      </div>

      <div className="mt-6">
        <div className="flex justify-between text-[12px] mb-2"><span className="font-semibold">Fonctionnalités</span><span className="text-text-3">{f.validated}/{f.total} validées</span></div>
        <div className="flex h-2 rounded-full overflow-hidden gap-[2px] bg-line">
          {parts.map((x) => <span key={x.label} style={{ flex: x.n, background: x.color }} title={`${x.n} ${x.label}`} />)}
        </div>
      </div>

      <dl className="grid grid-cols-3 gap-4 mt-6">
        <Stat label="Phase" value={s.current_phase?.name ?? '—'} />
        <Stat label="Problèmes" value={s.issues.open} alert={s.issues.critical > 0} />
        <Stat label="Publication" value={blockers ? `${blockers} bloquant${blockers > 1 ? 's' : ''}` : label(RELEASE_STAGE, p.release_stage)} />
      </dl>

      <div className="mt-auto pt-5">
        {s.next_step
          ? <p className="text-[13px] rounded-lg bg-line/60 px-3.5 py-2.5 truncate"><span className="text-text-3">Ensuite · </span><span className="font-medium">{s.next_step.title}</span></p>
          : <p className="text-[12px] text-text-3">Aucune étape planifiée</p>}
      </div>
    </Link>
  );
}

function Stat({ label, value, alert }: { label: string; value: React.ReactNode; alert?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] uppercase tracking-[0.1em] text-text-3">{label}</dt>
      <dd className={`text-[13.5px] font-semibold mt-1 truncate ${alert ? 'text-brand' : ''}`}>{value}</dd>
    </div>
  );
}
