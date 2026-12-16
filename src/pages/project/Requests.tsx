import { useState } from 'react';
import { api } from '../../lib/api';
import { useQuery, invalidate } from '../../lib/hooks';
import { ago, date } from '../../lib/format';
import { REQUEST_STATUS, PRIORITY, requestTone, taskTone, TASK_STATUS, label } from '../../lib/status';
import { Status, Empty, ErrorState, Skeleton, Modal, Field, useToast } from '../../components/ui';
import { Segmented } from '../../components/forms';
import { ActivityList } from '../../components/ActivityList';

const PENDING = ['new', 'to_analyze', 'to_validate'];
const ACTIVE = ['accepted', 'planned', 'in_progress'];

export function Requests({ pid }: { pid: number }) {
  const { data, error, reload } = useQuery<any[]>(`/projects/${pid}/requests`);
  const [filter, setFilter] = useState<'pending' | 'active' | 'closed'>('pending');
  const [openId, setOpenId] = useState<number | null>(null);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <Skeleton />;
  const groups = { pending: data.filter((r) => PENDING.includes(r.status)), active: data.filter((r) => ACTIVE.includes(r.status)), closed: data.filter((r) => ['done', 'rejected'].includes(r.status)) };
  const shown = groups[filter];
  const current = data.find((r) => r.id === openId);

  return (
    <div className="max-w-[920px]">
      <QuickAdd pid={pid} />
      <div className="flex items-center justify-between mt-6 mb-3">
        <Segmented value={filter} onChange={setFilter} items={[['pending', 'À traiter', groups.pending.length], ['active', 'Acceptées', groups.active.length], ['closed', 'Terminées ou refusées', groups.closed.length]]} />
      </div>
      {shown.length ? (
        <ul className="border border-line rounded-md bg-surface divide-y divide-line">
          {shown.map((r) => (
            <li key={r.id}>
              <button className="w-full text-left flex items-start gap-3 px-4 py-3 hover:bg-hover transition-colors" onClick={() => setOpenId(r.id)}>
                <div className="flex-1 min-w-0">
                  <div className="text-[13.5px] font-medium">{r.title}</div>
                  {r.description && <div className="text-[13px] text-text-2 line-clamp-1">{r.description}</div>}
                  <div className="text-[12px] text-text-3 mt-0.5">
                    Ajoutée {ago(r.created_at)}{r.analysis ? ' · Analysée par Claude' : ''}{r.tasks.length ? ` · ${r.tasks.length} tâche(s) liée(s)` : ''}
                  </div>
                </div>
                <Status tone={requestTone[r.status as keyof typeof requestTone]}>{label(REQUEST_STATUS, r.status)}</Status>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-text-3 py-6">{filter === 'pending' ? 'Aucune demande en attente. Ajoutez une idée ci-dessus : inutile de savoir comment la développer.' : 'Rien ici pour le moment.'}</p>
      )}
      {current && <RequestDetail r={current} pid={pid} onClose={() => setOpenId(null)} />}
    </div>
  );
}

export function QuickAdd({ pid, onDone, autoFocus }: { pid: number | null; onDone?: () => void; autoFocus?: boolean }) {
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [more, setMore] = useState(false);
  const toast = useToast();
  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !pid) return;
    try {
      await api.post(`/projects/${pid}/requests`, { title, description: desc });
      setTitle(''); setDesc(''); setMore(false); toast('Demande ajoutée'); invalidate(); onDone?.();
    } catch (err: any) { toast(err.message, 'bad'); }
  }
  return (
    <form onSubmit={add} className="border border-line rounded-md bg-surface p-3">
      <div className="flex gap-2">
        <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus={autoFocus}
          placeholder="Une idée, un besoin, une amélioration… (Entrée pour ajouter)" aria-label="Titre de la demande" />
        <button className="btn btn-primary" disabled={!title.trim() || !pid}>Ajouter</button>
      </div>
      {more
        ? <textarea className="textarea mt-2" rows={3} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Décrivez librement, sans format particulier. Ex. « J'aimerais que les utilisateurs puissent récupérer leur compte s'ils perdent l'accès à leur e-mail. »" />
        : <button type="button" className="text-[12.5px] text-text-3 hover:text-text mt-1.5" onClick={() => setMore(true)}>+ Ajouter une description</button>}
    </form>
  );
}

function RequestDetail({ r, pid, onClose }: { r: any; pid: number; onClose: () => void }) {
  const { data: history } = useQuery<any[]>(`/requests/${r.id}/history`);
  const { data: phases } = useQuery<any[]>(`/projects/${pid}/phases`);
  const [planning, setPlanning] = useState(false);
  const toast = useToast();
  const a = r.analysis;

  async function setStatus(status: string) {
    try { await api.patch(`/requests/${r.id}`, { status }); toast(`Demande : ${label(REQUEST_STATUS, status)}`); invalidate(); }
    catch (e: any) { toast(e.message, 'bad'); }
  }

  return (
    <Modal open onClose={onClose} title={r.title} width={680}
      footer={<>
        {r.status !== 'rejected' && r.status !== 'done' && <button className="btn btn-ghost mr-auto" onClick={() => setStatus('rejected')}>Refuser</button>}
        {r.status === 'rejected' && <button className="btn btn-ghost mr-auto" onClick={() => setStatus('to_validate')}>Reconsidérer</button>}
        {r.status === 'new' && <button className="btn" onClick={() => setStatus('to_analyze')}>Demander une analyse</button>}
        {['planned', 'in_progress'].includes(r.status) && <button className="btn" onClick={() => setStatus('done')}>Marquer terminée</button>}
        {!['planned', 'in_progress', 'done', 'rejected'].includes(r.status) && <button className="btn btn-primary" onClick={() => setPlanning(true)}>Accepter et planifier…</button>}
        <button className="btn" onClick={onClose}>Fermer</button>
      </>}>
      <div className="flex items-center gap-3 mb-3 text-[12.5px] text-text-3">
        <Status tone={requestTone[r.status as keyof typeof requestTone]}>{label(REQUEST_STATUS, r.status)}</Status>
        <span>Créée le {date(r.created_at)}</span>
      </div>
      {r.description ? <p className="text-[13.5px] whitespace-pre-wrap mb-4">{r.description}</p> : <p className="text-[13px] text-text-3 mb-4">Pas de description.</p>}

      {a ? (
        <section className="border-t border-line pt-4">
          <h3 className="section-title mb-3">Analyse de Claude</h3>
          <dl className="space-y-3 text-[13px]">
            <A k="Compréhension du besoin" v={a.understanding} />
            <div className="grid grid-cols-2 gap-3">
              <A k="Difficulté estimée" v={a.difficulty} />
              {a.suggested_priority && <A k="Priorité recommandée" v={label(PRIORITY, a.suggested_priority)} />}
            </div>
            <A k="Faisabilité" v={a.feasibility} />
            <A k="Intérêt pour le projet" v={a.value} />
            <A k="Dépendances" v={a.dependencies} />
            <A k="Risques" v={a.risks} />
            <A k="Impacts techniques" v={a.impacts} />
            <A k="Conflits avec l'existant" v={a.conflicts} />
            <A k="Proposition de mise en œuvre" v={a.implementation} />
            <A k="Intégration dans la roadmap" v={a.roadmap} />
          </dl>
          {a.suggested_tasks?.length > 0 && (
            <div className="mt-3 text-[13px]">
              <div className="text-text-3 mb-1">Tâches proposées</div>
              <ul className="list-disc pl-5 space-y-0.5">{a.suggested_tasks.map((t: any, i: number) => <li key={i}>{t.title}</li>)}</ul>
            </div>
          )}
        </section>
      ) : (
        <p className="text-[13px] text-text-3 border-t border-line pt-4">Pas encore analysée. Claude peut l'analyser via l'API (faisabilité, risques, proposition de tâches). Vous gardez la décision finale.</p>
      )}

      {r.tasks.length > 0 && (
        <section className="border-t border-line pt-4 mt-4">
          <h3 className="section-title mb-2">Tâches créées dans la roadmap</h3>
          <ul className="space-y-1">{r.tasks.map((t: any) => <li key={t.id} className="flex items-center gap-2 text-[13px]"><Status tone={taskTone[t.status as keyof typeof taskTone]} hollow={t.status === 'todo'}>{label(TASK_STATUS, t.status)}</Status><span>{t.title}</span></li>)}</ul>
        </section>
      )}

      {history && history.length > 0 && (
        <details className="border-t border-line pt-3 mt-4">
          <summary className="text-[12.5px] text-text-2 cursor-pointer select-none">Historique ({history.length})</summary>
          <div className="mt-3"><ActivityList items={history} compact /></div>
        </details>
      )}
      {planning && <PlanDialog r={r} phases={phases ?? []} onClose={() => setPlanning(false)} />}
    </Modal>
  );
}

function A({ k, v }: { k: string; v?: string }) {
  if (!v) return null;
  return <div><dt className="text-text-3 text-[12.5px]">{k}</dt><dd className="whitespace-pre-wrap">{v}</dd></div>;
}

function PlanDialog({ r, phases, onClose }: { r: any; phases: any[]; onClose: () => void }) {
  const suggested = r.analysis?.suggested_tasks?.length ? r.analysis.suggested_tasks : [{ title: r.title, description: r.description, priority: r.priority || 'medium' }];
  const defPhase = r.analysis?.suggested_phase_id ?? phases.find((p) => p.status !== 'done')?.id ?? null;
  const defPrio = r.analysis?.suggested_priority ?? (r.priority || 'medium');
  const [rows, setRows] = useState<any[]>(suggested.map((t: any) => ({ ...t, priority: t.priority && t.priority !== 'medium' ? t.priority : defPrio, phase_id: defPhase })));
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const upd = (i: number, k: string, v: any) => setRows(rows.map((x, j) => (j === i ? { ...x, [k]: v } : x)));

  async function go() {
    setBusy(true);
    try {
      await api.post(`/requests/${r.id}/convert`, { tasks: rows.filter((x) => x.title.trim()) });
      toast('Demande acceptée : tâches ajoutées à la roadmap'); invalidate(); onClose();
    } catch (e: any) { toast(e.message, 'bad'); } finally { setBusy(false); }
  }

  return (
    <Modal open onClose={onClose} title="Accepter et planifier" width={640}
      footer={<><button className="btn" onClick={onClose}>Annuler</button><button className="btn btn-primary" disabled={busy || !rows.some((x) => x.title.trim())} onClick={go}>Créer {rows.length} tâche(s)</button></>}>
      <p className="text-[13px] text-text-2 mb-3">Vérifiez les tâches qui seront ajoutées à la roadmap. La demande restera conservée et liée à ces tâches.</p>
      <div className="space-y-2">
        {rows.map((t, i) => (
          <div key={i} className="grid grid-cols-[1fr_150px_120px_28px] gap-2 items-center">
            <input className="input" value={t.title} onChange={(e) => upd(i, 'title', e.target.value)} aria-label="Titre de la tâche" />
            <select className="select" value={t.phase_id ?? ''} onChange={(e) => upd(i, 'phase_id', e.target.value ? Number(e.target.value) : null)} aria-label="Phase">
              <option value="">Sans phase</option>{phases.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <select className="select" value={t.priority} onChange={(e) => upd(i, 'priority', e.target.value)} aria-label="Priorité">
              {Object.entries(PRIORITY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <button className="btn btn-ghost btn-sm !px-1" aria-label="Retirer" onClick={() => setRows(rows.filter((_, j) => j !== i))} disabled={rows.length === 1}>×</button>
          </div>
        ))}
      </div>
      <button className="btn btn-ghost btn-sm mt-2" onClick={() => setRows([...rows, { title: '', priority: 'medium', phase_id: defPhase }])}>+ Ajouter une tâche</button>
    </Modal>
  );
}
