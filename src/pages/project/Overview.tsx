import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { invalidate, useQuery } from '../../lib/hooks';
import { date } from '../../lib/format';
import { FEATURE_STATUS, TASK_STATUS, taskTone, label } from '../../lib/status';
import { Progress, SegmentBar, Status, useToast } from '../../components/ui';
import { ActivityList } from '../../components/ActivityList';

export const FEATURE_COLORS: Record<string, string> = {
  validated: 'var(--ok)', tested: 'color-mix(in srgb, var(--ok) 55%, var(--line))', implemented: 'var(--warn)', to_test: 'color-mix(in srgb, var(--warn) 60%, var(--line))',
  partial: 'color-mix(in srgb, var(--bad) 45%, var(--warn))', broken: 'var(--bad)', in_progress: 'var(--accent)', not_started: 'var(--line-strong)',
};

export function Overview({ p }: { p: any }) {
  const s = p.summary;
  const { data: activity } = useQuery<any[]>(`/projects/${p.id}/activity?limit=8`);
  const m = s.maturity;

  return (
    <div className="grid grid-cols-[1fr_320px] gap-10 max-[1100px]:grid-cols-1">
      <div className="min-w-0 space-y-8">
        <section>
          <h2 className="section-title mb-2">État général</h2>
          <p className="text-[15px] leading-relaxed max-w-[680px]">{stateSentence(p)}</p>
        </section>

        <section className="grid grid-cols-2 max-[700px]:grid-cols-1 border border-line rounded-md bg-surface divide-x divide-line max-[700px]:divide-x-0 max-[700px]:divide-y">
          <div className="p-4">
            <div className="text-[12.5px] text-text-2 mb-1.5">Prochaine étape</div>
            {s.next_step ? (
              <div className="flex items-center gap-2">
                <Status tone={taskTone[s.next_step.status as keyof typeof taskTone]} hollow={s.next_step.status === 'todo'}><span className="sr-only">{label(TASK_STATUS, s.next_step.status)}</span></Status>
                <span className="font-medium">{s.next_step.title}</span>
              </div>
            ) : <div className="text-text-3 text-[13.5px]">Aucune tâche planifiée</div>}
            {s.current_phase && <div className="text-[12.5px] text-text-3 mt-1">Phase en cours : {s.current_phase.name}</div>}
          </div>
          <div className="p-4">
            <div className="text-[12.5px] text-text-2 mb-1.5">Avancement des tâches</div>
            {s.tasks.total ? (
              <>
                <Progress value={s.progress} width={160} />
                <div className="text-[12.5px] text-text-3 mt-1">
                  {s.tasks.done} terminées sur {s.tasks.total}{s.tasks.blocked ? ` · ${s.tasks.blocked} bloquée(s)` : ''}
                </div>
              </>
            ) : <div className="text-text-3 text-[13.5px]">Roadmap non définie</div>}
          </div>
        </section>

        {s.signals.length > 0 && (
          <section>
            <h2 className="section-title mb-2">Points d'attention</h2>
            <ul className="space-y-1.5">
              {s.signals.map((sig: any) => (
                <li key={sig.text} className="flex items-center gap-2.5 text-[13.5px]">
                  <span className="size-[7px] rounded-full shrink-0" style={{ background: sig.level === 'attention' ? 'var(--bad)' : 'var(--warn)' }} />
                  {sig.text}
                </li>
              ))}
            </ul>
          </section>
        )}

        <section>
          <div className="flex items-baseline justify-between mb-2">
            <h2 className="section-title">Fonctionnalités</h2>
            <span className="text-[12.5px] text-text-3">{s.features.validated} validée(s) sur {s.features.total}</span>
          </div>
          {s.features.total ? (
            <>
              <SegmentBar parts={Object.keys(FEATURE_STATUS).map((k) => ({ value: s.features.byStatus[k] ?? 0, color: FEATURE_COLORS[k], label: label(FEATURE_STATUS, k) }))} />
              <ul className="flex flex-wrap gap-x-5 gap-y-1 mt-2.5">
                {Object.keys(FEATURE_STATUS).filter((k) => s.features.byStatus[k]).map((k) => (
                  <li key={k} className="flex items-center gap-1.5 text-[12.5px] text-text-2">
                    <span className="size-[8px] rounded-[2px]" style={{ background: FEATURE_COLORS[k] }} />
                    {label(FEATURE_STATUS, k)} <span className="num text-text-3">{s.features.byStatus[k]}</span>
                  </li>
                ))}
              </ul>
              {s.features.to_verify > 0 && <p className="text-[12.5px] text-text-3 mt-2">Une fonctionnalité implémentée n'est pas une fonctionnalité validée : {s.features.to_verify} reste(nt) à vérifier.</p>}
            </>
          ) : <p className="text-[13px] text-text-3">Aucune fonctionnalité enregistrée.</p>}
        </section>

        <section>
          <div className="flex items-baseline justify-between mb-2">
            <h2 className="section-title">Préparation à la publication</h2>
            <span className="text-[12.5px] text-text-3">{m.validated} critère(s) validé(s) sur {m.applicable}</span>
          </div>
          {m.ready ? (
            <p className="text-[13.5px]"><Status tone="ok">Aucun critère bloquant ouvert</Status></p>
          ) : (
            <>
              <p className="text-[13.5px] text-text-2 mb-2">Le projet n'est pas prêt à être publié. {m.blockers.length} élément(s) bloquant(s) :</p>
              <ul className="text-[13px] space-y-1">
                {m.blockers.slice(0, 5).map((b: string) => <li key={b} className="flex gap-2"><span className="text-bad">—</span>{b}</li>)}
                {m.blockers.length > 5 && <li className="text-text-3">et {m.blockers.length - 5} autre(s)</li>}
              </ul>
            </>
          )}
        </section>

        <Notes p={p} />
      </div>

      <aside className="space-y-8 min-w-0">
        <section>
          <h2 className="section-title mb-2.5">Informations</h2>
          <dl className="text-[13px] space-y-2">
            <Info k="Objectif" v={p.goal || '—'} />
            <Info k="Créé le" v={date(p.created_at)} />
            <Info k="Mis à jour" v={date(p.updated_at)} />
            <Info k="Catégorie" v={p.category || '—'} />
            <Info k="Emplacements" v={<Link to={`/p/${p.id}/locations`} className="hover:underline">{p.locations_count ? `${p.locations_count} suivi(s)${p.locations_unconfirmed ? ` · ${p.locations_unconfirmed} à confirmer` : ''}` : 'Aucun'}</Link>} />
            <Info k="Problèmes ouverts" v={<span className="num">{s.issues.open}</span>} />
          </dl>
        </section>
        <section>
          <div className="flex items-baseline justify-between mb-2.5">
            <h2 className="section-title">Activité récente</h2>
            <Link to="history" className="text-[12.5px] text-text-3 hover:text-text">Tout voir</Link>
          </div>
          <ActivityList items={activity ?? []} compact />
        </section>
      </aside>
    </div>
  );
}

function Info({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="grid grid-cols-[110px_1fr] gap-2"><dt className="text-text-3">{k}</dt><dd className="text-text-2 min-w-0">{v}</dd></div>;
}

export function stateSentence(p: any) {
  const s = p.summary;
  if (p.status === 'archived') return 'Ce projet est archivé.';
  if (p.status === 'paused') return `Projet en pause${s.tasks.total ? `, à ${s.progress} % des tâches prévues` : ''}.`;
  if (p.status === 'done') return 'Projet terminé.';
  if (!s.tasks.total && !s.features.total) return "Ce projet n'a pas encore de roadmap ni de fonctionnalités. Définissez les phases et les tâches, ou laissez Claude analyser le dossier du projet pour proposer une organisation.";
  const bits: string[] = [];
  bits.push(s.tasks.total ? `${s.progress} % des tâches prévues sont terminées` : 'Aucune tâche planifiée');
  if (s.current_phase) bits.push(`la phase en cours est « ${s.current_phase.name} »`);
  let out = bits.join(' et ') + '.';
  if (s.features.total) out += ` ${s.features.validated} fonctionnalité(s) sur ${s.features.total} ont été vérifiées et validées.`;
  if (s.health === 'attention') out += ' Certains points demandent une intervention (voir ci-dessous).';
  else if (s.health === 'good') out += ' Aucun problème bloquant identifié.';
  return out;
}

export function Notes({ p }: { p: any }) {
  const [v, setV] = useState(p.notes);
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  useEffect(() => setV(p.notes), [p.notes]);
  const dirty = v !== p.notes;
  async function save() {
    setSaving(true);
    try { await api.patch(`/projects/${p.id}`, { notes: v }); toast('Notes enregistrées'); invalidate(); }
    catch (e: any) { toast(e.message, 'bad'); }
    finally { setSaving(false); }
  }
  return (
    <section>
      <h2 className="section-title mb-2">Notes générales</h2>
      <textarea className="textarea" value={v} onChange={(e) => setV(e.target.value)} placeholder="Contexte, décisions, liens utiles…" rows={4}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && dirty) save(); }} />
      {dirty && (
        <div className="flex gap-2 mt-2">
          <button className="btn btn-primary btn-sm" onClick={save} disabled={saving}>Enregistrer</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setV(p.notes)}>Annuler</button>
          <span className="text-[12px] text-text-3 self-center ml-1"><span className="kbd">Ctrl</span> + <span className="kbd">Entrée</span></span>
        </div>
      )}
    </section>
  );
}
