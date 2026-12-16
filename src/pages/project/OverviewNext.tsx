import { Link } from 'react-router-dom';
import { useQuery } from '../../lib/hooks';
import { date } from '../../lib/format';
import { FEATURE_STATUS, label } from '../../lib/status';
import { ActivityList } from '../../components/ActivityList';
import { display, tile, Ring } from '../NewUI';
import { FEATURE_COLORS, Notes, stateSentence } from './Overview';

/* Proposition — vue d'ensemble d'un projet en tuiles (même langage que l'accueil). */
const eyebrow = 'text-[12px] font-semibold uppercase tracking-[0.12em] text-text-3';

export function OverviewNext({ p }: { p: any }) {
  const s = p.summary, m = s.maturity, f = s.features;
  const { data: activity } = useQuery<any[]>(`/projects/${p.id}/activity?limit=8`);
  const featPct = f.total ? Math.round((f.validated / f.total) * 100) : 0;
  const pubPct = m.applicable ? Math.round((m.validated / m.applicable) * 100) : 0;
  const statuses = Object.keys(FEATURE_STATUS).filter((k) => f.byStatus[k]);

  return (
    <div className="space-y-4">
      <p className="text-[15px] leading-relaxed text-text-2 max-w-[760px] mb-6">{stateSentence(p)}</p>

      <section className="grid grid-cols-4 gap-4 max-[1100px]:grid-cols-2 max-[640px]:grid-cols-1">
        <div className={`${tile} p-6 col-span-2 max-[640px]:col-span-1 flex items-center gap-7 max-[640px]:flex-col max-[640px]:items-start`}>
          <Ring value={s.progress} size={148} stroke={13} />
          <div className="min-w-0">
            <p className={eyebrow}>Tâches</p>
            <p className={`${display} text-[30px] font-extrabold tracking-[-0.03em] mt-2`}>{s.tasks.done}<span className="text-text-3">/{s.tasks.total}</span> terminées</p>
            <p className="text-[13px] text-text-3 mt-1">
              {s.current_phase ? <>Phase : <span className="text-text-2">{s.current_phase.name}</span></> : 'Aucune phase en cours'}
              {s.tasks.blocked ? <> · <span className="text-brand">{s.tasks.blocked} bloquée{s.tasks.blocked > 1 ? 's' : ''}</span></> : ''}
            </p>
          </div>
        </div>

        <Link to={`/p/${p.id}/roadmap`} className={`${tile} p-5 col-span-2 max-[640px]:col-span-1 group hover:border-line-strong transition-colors flex flex-col justify-between gap-4`}>
          <p className={eyebrow}>Prochaine étape</p>
          <p className={`${display} text-[22px] font-bold tracking-[-0.02em] leading-snug flex items-end justify-between gap-4`}>
            {s.next_step?.title ?? 'Aucune tâche planifiée'}
            <span className="text-text-3 transition-transform group-hover:translate-x-1 shrink-0">→</span>
          </p>
        </Link>

        <Link to={`/p/${p.id}/features`} className={`${tile} p-5 col-span-2 max-[640px]:col-span-1 hover:border-line-strong transition-colors`}>
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className={eyebrow}>Fonctionnalités</p>
              <p className={`${display} text-[26px] font-extrabold tracking-[-0.03em] mt-2`}>{f.validated}<span className="text-text-3">/{f.total}</span> validées</p>
              {f.to_verify > 0 && <p className="text-[13px] text-brand mt-0.5">{f.to_verify} à vérifier par toi</p>}
            </div>
            <Ring value={featPct} size={64} stroke={7} small />
          </div>
          {f.total > 0 && <>
            <div className="flex h-2 rounded-full overflow-hidden gap-[2px] bg-line mt-5">
              {statuses.map((k) => <span key={k} style={{ flex: f.byStatus[k], background: FEATURE_COLORS[k] }} title={`${f.byStatus[k]} ${label(FEATURE_STATUS, k)}`} />)}
            </div>
            <ul className="flex flex-wrap gap-x-4 gap-y-1 mt-3">
              {statuses.map((k) => (
                <li key={k} className="flex items-center gap-1.5 text-[12px] text-text-2">
                  <span className="size-[8px] rounded-full" style={{ background: FEATURE_COLORS[k] }} />{label(FEATURE_STATUS, k)} <span className="num text-text-3">{f.byStatus[k]}</span>
                </li>
              ))}
            </ul>
          </>}
        </Link>

        <Link to={`/p/${p.id}/maturity`} className={`${tile} p-5 hover:border-line-strong transition-colors flex flex-col justify-between gap-3`}>
          <p className={eyebrow}>Publication</p>
          <div className="flex items-end justify-between gap-2">
            <div>
              <p className={`${display} text-[40px] font-extrabold leading-none tracking-[-0.04em] ${m.blockers.length ? 'text-brand' : ''}`}>{m.blockers.length}</p>
              <p className="text-[12.5px] text-text-3 mt-2">{m.ready ? 'prêt à publier' : `bloquant${m.blockers.length > 1 ? 's' : ''}`}</p>
            </div>
            <Ring value={pubPct} size={52} stroke={6} small />
          </div>
        </Link>

        <Link to={`/p/${p.id}/issues`} className={`${tile} p-5 hover:border-line-strong transition-colors flex flex-col justify-between gap-3`}>
          <p className={eyebrow}>Problèmes</p>
          <div>
            <p className={`${display} text-[40px] font-extrabold leading-none tracking-[-0.04em] ${s.issues.critical ? 'text-brand' : ''}`}>{s.issues.open}</p>
            <p className="text-[12.5px] text-text-3 mt-2">{s.issues.critical ? `dont ${s.issues.critical} critique${s.issues.critical > 1 ? 's' : ''}` : 'ouverts'}</p>
          </div>
        </Link>
      </section>

      {s.signals.length > 0 && (
        <section className={`${tile} p-5`}>
          <p className={`${eyebrow} mb-3`}>Points d'attention</p>
          <ul className="grid grid-cols-2 gap-x-8 gap-y-2 max-[900px]:grid-cols-1">
            {s.signals.map((sig: any) => (
              <li key={sig.text} className="flex items-start gap-2.5 text-[13.5px]">
                <span className="mt-[7px] size-[7px] rounded-full shrink-0" style={{ background: sig.level === 'attention' ? 'var(--brand)' : 'var(--warn)' }} />{sig.text}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid grid-cols-[1.4fr_1fr] gap-4 max-[1100px]:grid-cols-1">
        <div className="space-y-4 min-w-0">
          {!m.ready && m.blockers.length > 0 && (
            <section className={`${tile} p-5`}>
              <p className={`${eyebrow} mb-3`}>Avant de publier</p>
              <ol className="space-y-2">
                {m.blockers.slice(0, 6).map((b: string, i: number) => (
                  <li key={b} className="flex gap-3 text-[13.5px]"><span className={`${display} font-extrabold text-text-3 w-6`}>{String(i + 1).padStart(2, '0')}</span>{b}</li>
                ))}
                {m.blockers.length > 6 && <li className="text-[12.5px] text-text-3 pl-9">et {m.blockers.length - 6} autre(s)</li>}
              </ol>
            </section>
          )}
          <section className={`${tile} p-5`}><Notes p={p} /></section>
        </div>
        <div className="space-y-4 min-w-0">
          <section className={`${tile} p-5`}>
            <div className="flex items-baseline justify-between mb-3">
              <p className={eyebrow}>Activité</p>
              <Link to={`/p/${p.id}/history`} className="text-[12.5px] text-text-3 hover:text-text">Tout voir</Link>
            </div>
            <ActivityList items={activity ?? []} compact />
          </section>
          <section className={`${tile} p-5`}>
            <p className={`${eyebrow} mb-3`}>Informations</p>
            <dl className="text-[13px] space-y-2">
              {([['Objectif', p.goal || '—'], ['Catégorie', p.category || '—'], ['Créé le', date(p.created_at)], ['Mis à jour', date(p.updated_at)],
                ['Emplacements', <Link key="l" to={`/p/${p.id}/locations`} className="hover:underline">{p.locations_count ? `${p.locations_count} suivi(s)${p.locations_unconfirmed ? ` · ${p.locations_unconfirmed} à confirmer` : ''}` : 'Aucun'}</Link>]] as [string, React.ReactNode][])
                .map(([k, v]) => <div key={k} className="grid grid-cols-[100px_1fr] gap-2"><dt className="text-text-3">{k}</dt><dd className="text-text-2 min-w-0">{v}</dd></div>)}
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}
