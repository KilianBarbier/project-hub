import { useState } from 'react';
import { api, ApiError } from '../../lib/api';
import { useQuery, invalidate } from '../../lib/hooks';
import { ago, date } from '../../lib/format';
import { Pill, Status, Empty, ErrorState, Skeleton, Modal, useToast } from '../../components/ui';
import { EntityForm, opts, Segmented } from '../../components/forms';

/* Libellés : on doit voir d'un coup d'œil ce qui est vérifié, supposé, ou à trancher. */
export const KIND: Record<string, string> = { decision: 'Décision', knowledge: 'Connaissance', project: 'Projet' };
const SOURCE: Record<string, string> = { user: "Dit par l'utilisateur", code: 'Lu dans le code', inference: "Déduit par l'agent", test: 'Résultat de test' };
const TRUST: Record<string, [string, 'ok' | 'accent' | 'neutral' | 'warn']> = {
  validated: ['Validé', 'ok'], tested: ['Testé', 'ok'], observed: ['Lu dans le code', 'accent'], stated: ["Dit par l'utilisateur", 'neutral'], inferred: ['Supposé', 'warn'],
};
const CONF: Record<string, string> = { low: 'faible', medium: 'moyenne', high: 'élevée' };
const ACTION: Record<string, string> = { create: 'Créée', update: 'Corrigée', verify: 'Revérifiée', validate: 'Validée', unvalidate: 'Validation retirée', invalidate: 'Invalidée', restore: 'Rétablie', supersede: 'Remplacée', conflict: 'Contradiction', delete: 'Supprimée' };

type View = 'live' | 'review' | 'verified' | 'assumed' | 'sessions' | 'archive';

export function Memory({ pid }: { pid: number }) {
  const [view, setView] = useState<View>('live');
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('');
  const [topic, setTopic] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const [edit, setEdit] = useState<any | null>(null);
  const status = view === 'archive' ? 'all' : '';
  const params = new URLSearchParams({ q, kind, topic, status }).toString();
  const { data, error, reload } = useQuery<any>(`/projects/${pid}/memory?${params}`);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <Skeleton />;
  const { items, counts, quality, topics } = data;
  const review = quality.disputed.length + quality.duplicates.length + quality.stale.length + quality.unverified.length;
  const verified = items.filter((m: any) => ['validated', 'tested'].includes(m.trust));
  const assumed = items.filter((m: any) => !['validated', 'tested'].includes(m.trust));
  const shown = view === 'verified' ? verified : view === 'assumed' ? assumed : view === 'archive' ? items.filter((m: any) => ['superseded', 'invalid'].includes(m.status)) : items;

  return (
    <div>
      <p className="text-[13px] text-text-2 mb-4 max-w-[760px]">
        Ce que les agents retiennent du projet : décisions et leurs raisons, connaissances techniques, contexte du projet. Chaque information garde sa provenance ;
        seules celles que vous validez font foi.
      </p>
      <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
        <Segmented value={view} onChange={setView} items={[
          ['live', 'En vigueur', counts.live], ['review', 'À trancher', review], ['verified', 'Vérifié', verified.length], ['assumed', 'Supposé', assumed.length],
          ['sessions', 'Sessions'], ['archive', 'Archives'],
        ]} />
        <button className="btn btn-primary" onClick={() => setEdit({})}>Ajouter</button>
      </div>
      {view !== 'sessions' && view !== 'review' && (
        <div className="flex items-center gap-2 mb-4 flex-wrap">
          <input className="input !w-[280px] !h-[30px]" placeholder="Rechercher (ex. authentification)…" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="select !w-auto !h-[30px]" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Catégorie">
            <option value="">Toutes catégories</option>{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}s</option>)}
          </select>
          <select className="select !w-auto !h-[30px]" value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="Sujet">
            <option value="">Tous les sujets</option>{topics.map((t: any) => <option key={t.topic} value={t.topic}>{t.topic} ({t.n})</option>)}
          </select>
        </div>
      )}

      {view === 'sessions' ? <Sessions pid={pid} />
        : view === 'review' ? <Review quality={quality} onOpen={setOpen} />
        : !counts.total ? (
          <div className="border border-line rounded-md bg-surface">
            <Empty title="Aucune information mémorisée" action={<button className="btn" onClick={() => setEdit({})}>Ajouter une information</button>}>
              Les agents y enregistrent les décisions prises, les pièges rencontrés et le contexte du projet, pour qu'une session suivante n'ait pas à tout redécouvrir.
            </Empty>
          </div>
        ) : shown.length ? (
          <ul className="border border-line rounded-md bg-surface divide-y divide-line">{shown.map((m: any) => <Row key={m.id} m={m} onOpen={setOpen} />)}</ul>
        ) : <p className="text-[13px] text-text-3 py-6">Rien dans cette vue.</p>}

      {open && <Detail id={open} onClose={() => setOpen(null)} onOpen={setOpen} onEdit={(m) => { setOpen(null); setEdit(m); }} />}
      {edit && <MemoryForm pid={pid} m={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function TrustLabel({ m }: { m: any }) {
  const [l, tone] = TRUST[m.trust] ?? ['?', 'neutral'];
  return <Status tone={tone} hollow={m.trust === 'inferred' || m.trust === 'stated'}>{l}</Status>;
}

function Flags({ m }: { m: any }) {
  return <>
    {m.status === 'disputed' && <Pill tone="bad">Contradiction</Pill>}
    {m.status === 'superseded' && <Pill tone="muted">Remplacée</Pill>}
    {m.status === 'invalid' && <Pill tone="muted">Invalidée</Pill>}
    {m.stale && <Pill tone="warn">À revérifier</Pill>}
  </>;
}

function Row({ m, onOpen }: { m: any; onOpen: (id: number) => void }) {
  const muted = ['superseded', 'invalid'].includes(m.status);
  return (
    <li>
      <button className="w-full text-left flex items-start gap-4 px-4 py-3 hover:bg-hover transition-colors" onClick={() => onOpen(m.id)}>
        <span className="w-[150px] shrink-0 pt-[1px]"><TrustLabel m={m} /></span>
        <span className="flex-1 min-w-0">
          <span className="flex items-center gap-2 flex-wrap">
            <span className={`text-[13.5px] font-medium ${muted ? 'text-text-3 line-through decoration-text-3/40' : ''}`}>{m.title}</span>
            <Flags m={m} />
          </span>
          {m.kind === 'decision' && m.rationale && <span className="block text-[13px] text-text-2 mt-0.5 line-clamp-2">Pourquoi : {m.rationale}</span>}
          {m.kind !== 'decision' && m.body && <span className="block text-[13px] text-text-2 mt-0.5 line-clamp-2">{m.body}</span>}
          <span className="block text-[12px] text-text-3 mt-0.5">{KIND[m.kind]}{m.topic ? ` · ${m.topic}` : ''} · {m.created_by === 'user' ? 'vous' : m.created_by} · {ago(m.created_at)}</span>
        </span>
      </button>
    </li>
  );
}

function Mini({ m, onOpen }: { m: any; onOpen: (id: number) => void }) {
  return (
    <button className="flex items-center gap-2 text-left text-[13px] hover:underline" onClick={() => onOpen(m.id)}>
      <span className="text-text-3 num">#{m.id}</span><span className="truncate">{m.title}</span><TrustLabel m={m} />
    </button>
  );
}

function Review({ quality, onOpen }: { quality: any; onOpen: (id: number) => void }) {
  const groups: [string, string, any[] | null, number[][] | null][] = [
    ['Contradictions', 'Deux informations se contredisent. Ouvrez-les, validez la bonne et invalidez l’autre.', quality.disputed, null],
    ['Doublons probables', 'Titres très proches. Gardez-en une, ou remplacez-les par une synthèse.', null, quality.duplicates],
    ['Supposées, jamais vérifiées', 'Déductions d’un agent. Validez-les si elles sont justes, sinon invalidez-les.', quality.unverified, null],
    ['À revérifier', 'Pas revérifiées depuis plus de six mois. Elles peuvent rester vraies : rien n’est retiré automatiquement.', quality.stale, null],
  ];
  const any = groups.some(([, , l, p]) => (l ?? p ?? []).length);
  if (!any) return <p className="text-[13px] text-text-3 py-6">Rien à trancher : aucune contradiction, aucun doublon probable, aucune supposition en attente.</p>;
  return (
    <div className="flex flex-col gap-5">
      {groups.filter(([, , l, p]) => (l ?? p ?? []).length).map(([t, help, list, pairs]) => (
        <section key={t}>
          <h3 className="text-[13px] font-semibold">{t} <span className="num text-text-3 font-normal">{(list ?? pairs)!.length}</span></h3>
          <p className="text-[12.5px] text-text-3 mb-2">{help}</p>
          <ul className="border border-line rounded-md bg-surface divide-y divide-line">
            {list?.map((m) => <li key={m.id} className="px-4 py-2.5"><Mini m={m} onOpen={onOpen} /></li>)}
            {pairs?.map(([a, b]) => (
              <li key={`${a}-${b}`} className="px-4 py-2.5 flex items-center gap-3 text-[13px]">
                <button className="hover:underline num" onClick={() => onOpen(a)}>#{a}</button><span className="text-text-3">≈</span>
                <button className="hover:underline num" onClick={() => onOpen(b)}>#{b}</button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Detail({ id, onClose, onOpen, onEdit }: { id: number; onClose: () => void; onOpen: (id: number) => void; onEdit: (m: any) => void }) {
  const { data: m, error } = useQuery<any>(`/memory/${id}`);
  const [mode, setMode] = useState<'' | 'invalidate' | 'delete'>('');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const toast = useToast();
  async function act(fn: () => Promise<any>, msg: string, close = false) {
    setErr(null);
    try { await fn(); toast(msg); invalidate(); setMode(''); setReason(''); if (close) onClose(); }
    catch (e) { setErr(e instanceof ApiError ? e.message : String(e)); }
  }
  const live = m && !['superseded', 'invalid'].includes(m.status);
  return (
    <Modal open onClose={onClose} title={m ? `${KIND[m.kind]} #${m.id}` : 'Information'} width={680}
      footer={m && (mode === 'invalidate' ? (
        <div className="flex items-center gap-2 w-full">
          <input className="input flex-1" autoFocus placeholder="Pourquoi n’est-elle plus juste ?" value={reason} onChange={(e) => setReason(e.target.value)} />
          <button className="btn" onClick={() => setMode('')}>Annuler</button>
          <button className="btn btn-primary" disabled={!reason.trim()} onClick={() => act(() => api.patch(`/memory/${id}`, { status: 'invalid', reason }), 'Information invalidée')}>Invalider</button>
        </div>
      ) : mode === 'delete' ? (
        <div className="flex items-center gap-2 w-full text-[13px]">
          <span className="mr-auto">Supprimer définitivement ? Son contenu restera lisible dans l’historique du projet.</span>
          <button className="btn" onClick={() => setMode('')}>Non</button>
          <button className="btn btn-danger" onClick={() => act(() => api.del(`/memory/${id}`), 'Information supprimée', true)}>Supprimer</button>
        </div>
      ) : (
        <>
          <button className="btn btn-ghost mr-auto text-bad" onClick={() => setMode('delete')}>Supprimer</button>
          {m.status === 'invalid'
            ? <button className="btn" onClick={() => act(() => api.patch(`/memory/${id}`, { status: 'active' }), 'Information rétablie')}>Rétablir</button>
            : live && <button className="btn" onClick={() => setMode('invalidate')}>Invalider</button>}
          {live && <button className="btn" onClick={() => onEdit(m)}>Corriger</button>}
          {live && <button className="btn" onClick={() => act(() => api.patch(`/memory/${id}`, { verified: true }), 'Marquée comme revérifiée')}>Revérifiée</button>}
          {live && (m.validated_at
            ? <button className="btn" onClick={() => act(() => api.post(`/memory/${id}/validate`, { on: false }), 'Validation retirée')}>Retirer la validation</button>
            : <button className="btn btn-primary" onClick={() => act(() => api.post(`/memory/${id}/validate`, {}), 'Information validée')}>Valider</button>)}
        </>
      ))}>
      {error ? <p className="text-bad text-[13px]">{error.message}</p> : !m ? <Skeleton rows={5} /> : (
        <div className="flex flex-col gap-4 text-[13.5px]">
          <div>
            <div className="flex items-center gap-2 flex-wrap mb-1"><TrustLabel m={m} /><Flags m={m} /></div>
            <h3 className="text-[16px] font-semibold leading-snug">{m.title}</h3>
            {m.body && <p className="text-text-2 mt-1.5 whitespace-pre-wrap">{m.body}</p>}
          </div>
          {m.rationale && <Block label="Pourquoi">{m.rationale}</Block>}
          {m.alternatives && <Block label="Options écartées">{m.alternatives}</Block>}
          <dl className="grid grid-cols-[160px_1fr] gap-x-4 gap-y-1.5 text-[13px] border-t border-line pt-3">
            <dt className="text-text-3">Provenance</dt><dd>{SOURCE[m.source]}{m.validated_at ? ' · validée par vous' : ''}</dd>
            <dt className="text-text-3">Confiance</dt><dd>{CONF[m.confidence]}</dd>
            <dt className="text-text-3">Enregistrée</dt><dd>{date(m.created_at)} par {m.created_by === 'user' ? 'vous' : m.created_by}{m.session ? ` (session #${m.session.id}${m.session.goal ? ` : ${m.session.goal}` : ''})` : ''}</dd>
            <dt className="text-text-3">Dernière vérification</dt><dd>{m.validated_at ? `validée ${ago(m.validated_at)}` : m.verified_at ? ago(m.verified_at) : 'jamais'}{m.stale ? ' — ancienne, à revérifier' : ''}</dd>
            {m.topic && <><dt className="text-text-3">Sujet</dt><dd>{m.topic}</dd></>}
            {m.files && <><dt className="text-text-3">Fichiers</dt><dd className="num text-[12.5px] break-all">{m.files}</dd></>}
            {m.feature && <><dt className="text-text-3">Fonctionnalité</dt><dd>{m.feature.name}</dd></>}
          </dl>
          {m.evidence && <Block label="Preuve">{m.evidence}</Block>}
          {m.conflicts.length > 0 && <Links label="Contredit" items={m.conflicts} onOpen={onOpen} />}
          {m.replaced_by && <Links label="Remplacée par" items={[m.replaced_by]} onOpen={onOpen} />}
          {m.sources.length > 0 && <Links label="Synthèse de" items={m.sources} onOpen={onOpen} />}
          <div>
            <div className="text-[12px] font-medium text-text-3 uppercase tracking-[0.04em] mb-1.5">Évolution</div>
            <ol className="flex flex-col gap-1 text-[12.5px]">
              {m.history.map((h: any, i: number) => (
                <li key={i} className="flex gap-3"><span className="text-text-3 w-[110px] shrink-0">{ago(h.created_at)}</span>
                  <span><b className="font-medium">{ACTION[h.action] ?? h.action}</b> <span className="text-text-3">({h.actor === 'user' ? 'vous' : h.actor})</span> — <span className="text-text-2">{h.reason && h.action !== 'delete' ? `${h.summary} · ${h.reason}` : h.summary}</span></span></li>
              ))}
            </ol>
          </div>
          {err && <p className="text-bad text-[13px]">{err}</p>}
        </div>
      )}
    </Modal>
  );
}

const Block = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div><div className="text-[12px] font-medium text-text-3 uppercase tracking-[0.04em] mb-1">{label}</div><p className="text-text-2 whitespace-pre-wrap">{children}</p></div>
);
const Links = ({ label, items, onOpen }: { label: string; items: any[]; onOpen: (id: number) => void }) => (
  <div><div className="text-[12px] font-medium text-text-3 uppercase tracking-[0.04em] mb-1">{label}</div><div className="flex flex-col gap-1">{items.map((x) => <Mini key={x.id} m={x} onOpen={onOpen} />)}</div></div>
);

function MemoryForm({ pid, m, onClose }: { pid: number; m: any; onClose: () => void }) {
  return (
    <EntityForm open onClose={onClose} title={m.id ? 'Corriger l’information' : 'Ajouter une information'}
      fields={[
        { key: 'kind', label: 'Catégorie', type: 'select', options: opts(KIND), half: true },
        { key: 'topic', label: 'Sujet / module', type: 'text', half: true, placeholder: 'Ex. auth, export' },
        { key: 'title', label: 'Information', type: 'text', placeholder: 'Une phrase qui se suffit à elle-même' },
        { key: 'body', label: 'Détail', type: 'textarea', rows: 3 },
        { key: 'rationale', label: 'Pourquoi (décisions)', type: 'textarea', rows: 2 },
        { key: 'alternatives', label: 'Options écartées', type: 'textarea', rows: 2 },
        { key: 'source', label: 'Provenance', type: 'select', options: opts(SOURCE), half: true },
        { key: 'confidence', label: 'Confiance', type: 'select', options: opts(CONF), half: true },
        { key: 'evidence', label: 'Preuve', type: 'textarea', rows: 2, hint: 'Ce qui a réellement été vérifié (obligatoire pour un résultat de test).' },
        { key: 'files', label: 'Fichiers concernés', type: 'mono', placeholder: 'server/auth.ts' },
      ]}
      initial={{ kind: 'knowledge', topic: '', title: '', body: '', rationale: '', alternatives: '', source: 'user', confidence: 'medium', evidence: '', files: '', ...m }}
      url={m.id ? `/memory/${m.id}` : `/projects/${pid}/memory`} method={m.id ? 'patch' : 'post'}
      successText={m.id ? 'Information corrigée' : 'Information ajoutée'} />
  );
}

function Sessions({ pid }: { pid: number }) {
  const { data } = useQuery<any[]>(`/projects/${pid}/sessions`);
  if (!data) return <Skeleton />;
  if (!data.length) return <p className="text-[13px] text-text-3 py-6">Aucune session d'agent enregistrée.</p>;
  const F = ({ l, v }: { l: string; v?: string }) => v ? <div className="flex gap-3"><span className="text-text-3 w-[120px] shrink-0">{l}</span><span className="text-text-2 whitespace-pre-wrap">{v}</span></div> : null;
  return (
    <ul className="border border-line rounded-md bg-surface divide-y divide-line">
      {data.map((s) => (
        <li key={s.id} className="px-4 py-3 text-[13px]">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className="font-medium">{s.goal || s.summary || `Session #${s.id}`}</span>
            {s.interrupted ? <Pill tone="warn">Interrompue</Pill> : <Pill tone="muted">Terminée</Pill>}
            <span className="text-[12px] text-text-3">{s.agent} · {ago(s.started_at)} · {s.ops_count} opération(s)</span>
          </div>
          <div className="flex flex-col gap-0.5">
            {s.goal && s.summary && <F l="Résumé" v={s.summary} />}
            <F l="Fait" v={s.done} /><F l="Reste à faire" v={s.remaining} /><F l="Prochaine action" v={s.next_action} />
            <F l="Tests" v={s.tests} /><F l="Fichiers" v={s.files} />
          </div>
        </li>
      ))}
    </ul>
  );
}
