import { useState } from 'react';
import { api, ApiError } from '../../lib/api';
import { useQuery, invalidate } from '../../lib/hooks';
import { MATURITY_STATUS, RELEASE_STAGE, maturityTone, label } from '../../lib/status';
import { Status, ErrorState, Skeleton, Modal, useToast } from '../../components/ui';

const STAGES = ['development', 'dev_complete', 'verifying', 'ready', 'released'] as const;

export function Maturity({ p }: { p: any }) {
  const { data: m, error, reload } = useQuery<any>(`/projects/${p.id}/maturity`);
  const [refused, setRefused] = useState<string[] | null>(null);
  const toast = useToast();
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!m) return <Skeleton />;

  async function setDim(key: string, body: any) {
    try { await api.put(`/projects/${p.id}/maturity/${key}`, body); invalidate(); }
    catch (e: any) { toast(e.message, 'bad'); }
  }
  async function setStage(stage: string) {
    try { await api.patch(`/projects/${p.id}`, { release_stage: stage }); toast(`Étape : ${label(RELEASE_STAGE, stage)}`); invalidate(); }
    catch (e) { if (e instanceof ApiError && e.status === 409) setRefused(e.details ?? [e.message]); else toast((e as Error).message, 'bad'); }
  }
  const idx = STAGES.indexOf(p.release_stage);

  return (
    <div className="grid grid-cols-[1fr_320px] gap-10 max-[1100px]:grid-cols-1">
      <div className="min-w-0">
        <section className="mb-8">
          <h2 className="section-title mb-3">Étape de publication</h2>
          <ol className="flex items-stretch border border-line rounded-md bg-surface overflow-hidden max-[700px]:flex-col">
            {STAGES.map((s, i) => {
              const cur = i === idx, past = i < idx;
              return (
                <li key={s} className="flex-1 border-r border-line last:border-r-0 max-[700px]:border-r-0 max-[700px]:border-b">
                  <button onClick={() => !cur && setStage(s)} aria-current={cur ? 'step' : undefined}
                    className={`w-full h-full text-left px-3 py-2.5 transition-colors ${cur ? 'bg-accent-soft' : 'hover:bg-hover'}`}>
                    <div className="num text-[11px] text-text-3">{String(i + 1).padStart(2, '0')}</div>
                    <div className={`text-[13px] ${cur ? 'font-semibold text-accent' : past ? 'text-text-2' : 'text-text-3'}`}>{label(RELEASE_STAGE, s)}</div>
                  </button>
                </li>
              );
            })}
          </ol>
          <p className="text-[12.5px] text-text-3 mt-2">« Prêt pour publication » et « Publié » sont refusés tant qu'un critère bloquant reste ouvert.</p>
        </section>

        <section>
          <div className="flex items-baseline justify-between mb-3">
            <h2 className="section-title">Critères</h2>
            <span className="text-[12.5px] text-text-3">{m.validated} validé(s) sur {m.applicable} applicable(s)</span>
          </div>
          <div className="border border-line rounded-md bg-surface divide-y divide-line">
            {m.dimensions.map((d: any) => <DimRow key={d.key} d={d} onChange={(body) => setDim(d.key, body)} />)}
          </div>
        </section>
      </div>

      <aside className="min-w-0">
        <div className={`rounded-md border p-4 ${m.ready ? 'border-[color-mix(in_srgb,var(--ok)_35%,transparent)] bg-ok-soft' : 'border-line bg-surface'}`}>
          <div className="font-semibold text-[14px]" style={{ color: m.ready ? 'var(--ok)' : undefined }}>
            {m.ready ? 'Aucun critère bloquant' : 'Pas prêt à être publié'}
          </div>
          {m.ready
            ? <p className="text-[13px] text-text-2 mt-1">Tous les critères bloquants sont validés ou non applicables, et aucun problème grave ou de sécurité n'est ouvert.</p>
            : <>
                <p className="text-[13px] text-text-2 mt-1 mb-3">{m.blockers.length} élément(s) empêchent la publication :</p>
                <ul className="text-[13px] space-y-1.5">{m.blockers.map((b: string) => <li key={b} className="flex gap-2"><span className="text-bad shrink-0">—</span><span>{b}</span></li>)}</ul>
              </>}
        </div>
        <p className="text-[12.5px] text-text-3 mt-3">Les critères marqués « Bloquant » doivent être validés (ou non applicables). Les problèmes de sécurité et critiques, ainsi que les fonctionnalités prioritaires non validées, bloquent aussi la publication.</p>
      </aside>

      <Modal open={!!refused} onClose={() => setRefused(null)} title="Publication refusée" width={480}
        footer={<button className="btn btn-primary" onClick={() => setRefused(null)}>Compris</button>}>
        <p className="text-[13.5px] text-text-2 mb-3">Ce projet ne peut pas encore être déclaré prêt. Points à régler :</p>
        <ul className="text-[13px] space-y-1">{refused?.map((b) => <li key={b} className="flex gap-2"><span className="text-bad">—</span>{b}</li>)}</ul>
      </Modal>
    </div>
  );
}

function DimRow({ d, onChange }: { d: any; onChange: (b: any) => void }) {
  const [note, setNote] = useState(d.note);
  const [editing, setEditing] = useState(false);
  return (
    <div className="px-4 py-2.5">
      <div className="flex items-center gap-3">
        <div className="flex-1 min-w-0">
          <span className={`text-[13.5px] ${d.status === 'na' ? 'text-text-3' : ''}`}>{d.label}</span>
          {d.blocking && <span className="ml-2 text-[11.5px] text-text-3 uppercase tracking-wide">Bloquant</span>}
        </div>
        <button className="text-[12.5px] text-text-3 hover:text-text" onClick={() => setEditing(!editing)}>{d.note ? 'Note' : '+ Note'}</button>
        <span className="relative inline-flex items-center">
          <Status tone={maturityTone[d.status as keyof typeof maturityTone]}><span className="sr-only">{label(MATURITY_STATUS, d.status)}</span></Status>
          <select className="select !h-[28px] !w-[150px] !text-[13px] ml-1" value={d.status} onChange={(e) => onChange({ status: e.target.value })} aria-label={`Statut : ${d.label}`}>
            {Object.entries(MATURITY_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </span>
      </div>
      {!editing && d.note && <div className="text-[12.5px] text-text-2 mt-1">{d.note}</div>}
      {editing && (
        <div className="flex gap-2 mt-2">
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ce qui a été vérifié, ce qui manque…" autoFocus
            onKeyDown={(e) => { if (e.key === 'Enter') { onChange({ status: d.status, note }); setEditing(false); } }} />
          <button className="btn btn-sm !h-[32px]" onClick={() => { onChange({ status: d.status, note }); setEditing(false); }}>Enregistrer</button>
        </div>
      )}
    </div>
  );
}
