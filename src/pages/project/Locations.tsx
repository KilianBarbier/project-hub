import { useState } from 'react';
import { api, ApiError } from '../../lib/api';
import { useQuery, invalidate } from '../../lib/hooks';
import { ago } from '../../lib/format';
import { Status, Pill, Empty, ErrorState, Skeleton, Modal, Field, useToast } from '../../components/ui';
import { ActivityList } from '../../components/ActivityList';

const STATUS: Record<string, [string, 'ok' | 'warn' | 'bad' | 'muted' | 'accent']> = {
  active: ['Actif', 'accent'], temporary: ['Temporaire', 'warn'], archived: ['Archivé', 'muted'], inaccessible: ['Inaccessible', 'bad'],
};
const ROLE_EXAMPLES = ['source principale', 'copie de travail', 'sauvegarde', 'staging', 'corpus', 'outils', 'benchmarks', 'documentation', 'archives'];

export function Locations({ pid }: { pid: number }) {
  const { data, error, reload } = useQuery<any[]>(`/projects/${pid}/locations?removed=1`);
  const { data: reports } = useQuery<any[]>(`/projects/${pid}/location-reports`);
  const [edit, setEdit] = useState<any | null>(null);
  const [history, setHistory] = useState<any | null>(null);
  const [comparing, setComparing] = useState(false);
  const [report, setReport] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <Skeleton />;
  const live = data.filter((l) => !l.removed_at);
  const removed = data.filter((l) => l.removed_at);
  const proposed = live.filter((l) => l.role_state === 'proposed');

  async function act(url: string, ok: string, body?: unknown) {
    setBusy(true);
    try { await api.post(url, body); toast(ok); invalidate(); }
    catch (e: any) { toast(e.message, 'bad'); } finally { setBusy(false); }
  }

  return (
    <div className="max-w-[1040px]">
      <div className="flex items-start justify-between gap-3 mb-4 flex-wrap">
        <p className="text-[13px] text-text-2 max-w-[560px]">Dossiers locaux associés au projet. Leurs rôles ne sont jamais attribués automatiquement : Claude peut en proposer, vous les confirmez. Aucun fichier n'est jamais modifié depuis Project Hub.</p>
        <div className="flex gap-2">
          {live.length > 0 && <button className="btn" disabled={busy} onClick={() => act(`/projects/${pid}/locations/check`, 'Emplacements vérifiés')}>Vérifier tout</button>}
          {live.filter((l) => l.status !== 'inaccessible').length >= 2 && <button className="btn" onClick={() => setComparing(true)}>Comparer…</button>}
          <button className="btn btn-primary" onClick={() => setEdit({})}>Ajouter un emplacement</button>
        </div>
      </div>

      {proposed.length > 0 && (
        <div className="mb-4 px-4 py-2.5 rounded-md border border-line bg-accent-soft text-[13px]">
          Claude propose un rôle pour {proposed.length} emplacement(s). Vérifiez chaque proposition ci-dessous : <b>Confirmer</b> l'applique, <b>Modifier</b> permet de l'ajuster.
        </div>
      )}

      {!live.length ? (
        <div className="border border-line rounded-md bg-surface">
          <Empty title="Aucun emplacement" action={<button className="btn btn-primary" onClick={() => setEdit({})}>Ajouter un emplacement</button>}>
            Indiquez les dossiers où se trouve ce projet : code, copies, sauvegardes, données de test, outils… Un projet peut en avoir plusieurs.
          </Empty>
        </div>
      ) : (
        <ul className="border border-line rounded-md bg-surface divide-y divide-line">
          {live.map((l) => <LocationRow key={l.id} l={l} busy={busy} onEdit={() => setEdit(l)} onHistory={() => setHistory(l)}
            onConfirm={() => act(`/locations/${l.id}`, 'Rôle confirmé', undefined).then(() => {})}
            act={act} />)}
        </ul>
      )}

      {removed.length > 0 && (
        <details className="mt-4">
          <summary className="text-[12.5px] text-text-2 cursor-pointer select-none">Retirés du suivi ({removed.length})</summary>
          <ul className="mt-2 border border-line rounded-md bg-surface divide-y divide-line">
            {removed.map((l) => (
              <li key={l.id} className="flex items-center gap-3 px-4 py-2 text-[13px]">
                <span className="num text-[12.5px] text-text-3 flex-1 truncate">{l.path}</span>
                <span className="text-[12px] text-text-3">retiré {ago(l.removed_at)}</span>
                <button className="btn btn-sm" onClick={() => act(`/locations/${l.id}/restore`, 'Emplacement de nouveau suivi')}>Rétablir</button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <section className="mt-8">
        <h2 className="section-title mb-2.5">Rapports de comparaison</h2>
        {reports?.length ? (
          <ul className="border border-line rounded-md bg-surface divide-y divide-line">
            {reports.map((r) => (
              <li key={r.id}>
                <button className="w-full text-left px-4 py-2.5 hover:bg-hover flex items-center gap-3" onClick={() => setReport(r.id)}>
                  <span className="flex-1 text-[13.5px]">{r.title}</span>
                  <span className="text-[12px] text-text-3">{r.actor === 'claude' ? 'Claude' : 'Vous'} · {ago(r.created_at)}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="text-[13px] text-text-3">Aucune comparaison effectuée.</p>}
      </section>

      {edit && <LocationForm pid={pid} loc={edit} onClose={() => setEdit(null)} />}
      {history && <HistoryDialog l={history} onClose={() => setHistory(null)} />}
      {comparing && <CompareDialog pid={pid} locs={live.filter((l) => l.status !== 'inaccessible')} onClose={() => setComparing(false)} onDone={(id) => { setComparing(false); setReport(id); }} />}
      {report && <ReportDialog id={report} onClose={() => setReport(null)} />}
    </div>
  );
}

function Roles({ roles, proposed }: { roles: string[]; proposed?: boolean }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      {roles.map((r) => proposed
        ? <span key={r} className="inline-flex items-center h-[20px] px-1.5 rounded-[4px] text-[12px] border border-dashed border-[var(--accent)] text-accent">{r}</span>
        : <Pill key={r} tone="accent">{r}</Pill>)}
    </span>
  );
}

function LocationRow({ l, busy, onEdit, onHistory, act }: { l: any; busy: boolean; onEdit: () => void; onHistory: () => void; onConfirm: () => void; act: (u: string, ok: string, b?: unknown) => Promise<void> }) {
  const toast = useToast();
  const [st, tone] = STATUS[l.status] ?? ['?', 'muted'];
  async function confirm() {
    try { await api.patch(`/locations/${l.id}`, { role_state: 'confirmed' }); toast('Rôle confirmé'); invalidate(); }
    catch (e: any) { toast(e.message, 'bad'); }
  }
  const g = l.git;
  return (
    <li className={`px-4 py-3 ${l.status === 'inaccessible' ? 'bg-bad-soft/40' : ''}`}>
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            {l.name && <span className="font-medium text-[13.5px]">{l.name}</span>}
            <span className={`num text-[12.5px] break-all ${l.name ? 'text-text-3' : 'text-text'}`}>{l.path}</span>
          </div>
          <div className="flex items-center gap-3 mt-1 flex-wrap">
            <Status tone={tone}>{st}</Status>
            {l.role_state === 'confirmed' && l.roles.length > 0 && <Roles roles={l.roles} />}
            {l.role_state === 'unidentified' && <span className="text-[12.5px] text-text-3">Rôle non identifié</span>}
          </div>
          {l.description && <p className="text-[13px] text-text-2 mt-1.5">{l.description}</p>}
          {l.proposed_roles.length > 0 && (
            <div className="mt-2 px-3 py-2 rounded-md border border-dashed border-line-strong">
              <div className="flex items-center gap-2 flex-wrap text-[12.5px]">
                <span className="text-text-2">{l.role_state === 'confirmed' ? 'Claude propose de changer le rôle en' : 'Rôle proposé par Claude :'}</span>
                <Roles roles={l.proposed_roles} proposed />
                <span className="flex-1" />
                <button className="btn btn-sm btn-primary" onClick={confirm}>Confirmer</button>
                <button className="btn btn-sm" onClick={onEdit}>Modifier</button>
                <button className="btn btn-sm btn-ghost" onClick={async () => { await api.patch(`/locations/${l.id}`, { proposed_roles: [], role_state: l.roles.length ? 'confirmed' : 'unidentified', reason: 'Proposition écartée' }); toast('Proposition écartée'); invalidate(); }}>Écarter</button>
              </div>
              {l.proposal_note && <p className="text-[12.5px] text-text-2 mt-1.5 whitespace-pre-wrap">{l.proposal_note}</p>}
            </div>
          )}
          <div className="text-[12px] text-text-3 mt-1.5 flex flex-wrap gap-x-3">
            {g && !g.error && <span>Git : {g.commits} commits · dernier {g.head_date ? ago(g.head_date.replace('T', ' ').slice(0, 19)) : '—'}{g.uncommitted ? ` · ${g.uncommitted} modif. non commitée(s)` : ''}{g.untracked ? ` · ${g.untracked} non suivi(s)` : ''}</span>}
            {g?.error && <span className="text-warn">{g.error}</span>}
            {l.has_git === false && <span>Pas d'historique Git</span>}
            {l.last_modified && <span>Dernière modification de fichier : {ago(l.last_modified)}</span>}
            <span>Vérifié {l.checked_at ? ago(l.checked_at) : 'jamais'}</span>
          </div>
        </div>
        <div className="flex gap-1 shrink-0">
          <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => act(`/locations/${l.id}/check`, 'Emplacement vérifié')}>Vérifier</button>
          <button className="btn btn-sm btn-ghost" onClick={onHistory}>Historique</button>
          <button className="btn btn-sm" onClick={onEdit}>Modifier</button>
        </div>
      </div>
    </li>
  );
}

function RoleInput({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [txt, setTxt] = useState('');
  const add = (r: string) => { const t = r.trim().toLowerCase(); if (t && !value.includes(t)) onChange([...value, t]); setTxt(''); };
  return (
    <div>
      <div className="flex flex-wrap gap-1.5 mb-2">
        {value.map((r) => (
          <span key={r} className="inline-flex items-center gap-1 h-[24px] pl-2 pr-1 rounded-[4px] bg-accent-soft text-accent text-[12.5px]">
            {r}<button type="button" aria-label={`Retirer ${r}`} className="px-1 hover:text-text" onClick={() => onChange(value.filter((x) => x !== r))}>×</button>
          </span>
        ))}
        {!value.length && <span className="text-[12.5px] text-text-3">Aucun rôle : l'emplacement restera « non identifié ».</span>}
      </div>
      <input className="input" list="role-examples" value={txt} onChange={(e) => setTxt(e.target.value)} placeholder="Ajouter un rôle (Entrée) — texte libre"
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(txt); } }} onBlur={() => txt && add(txt)} />
      <datalist id="role-examples">{ROLE_EXAMPLES.map((r) => <option key={r} value={r} />)}</datalist>
    </div>
  );
}

function LocationForm({ pid, loc, onClose }: { pid: number; loc: any; onClose: () => void }) {
  const isNew = !loc.id;
  const initialRoles = isNew ? [] : loc.role_state === 'confirmed' ? loc.roles : loc.proposed_roles;
  const [f, setF] = useState({ path: loc.path ?? '', name: loc.name ?? '', description: loc.description ?? '', status: loc.status === 'inaccessible' ? (loc.prev_status ?? 'active') : loc.status ?? 'active', roles: initialRoles as string[], reason: '' });
  const [err, setErr] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const toast = useToast();
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });

  async function save() {
    setErr(null);
    try {
      if (isNew) await api.post(`/projects/${pid}/locations`, { path: f.path, name: f.name, description: f.description, status: f.status, roles: f.roles });
      else await api.patch(`/locations/${loc.id}`, { path: f.path, name: f.name, description: f.description, status: f.status, roles: f.roles, ...(f.reason ? { reason: f.reason } : {}) });
      toast(isNew ? 'Emplacement ajouté' : 'Emplacement mis à jour'); invalidate(); onClose();
    } catch (e) { setErr(e instanceof ApiError ? e.message : String(e)); }
  }
  async function remove() {
    try { await api.post(`/locations/${loc.id}/remove`, { reason: f.reason || undefined }); toast('Emplacement retiré du suivi'); invalidate(); onClose(); }
    catch (e: any) { setErr(e.message); }
  }
  return (
    <Modal open onClose={onClose} title={isNew ? 'Ajouter un emplacement' : 'Modifier l’emplacement'} width={600}
      footer={<>
        {!isNew && (confirmRemove
          ? <span className="mr-auto flex items-center gap-2 text-[13px]">Retirer du suivi ? Aucun fichier ne sera supprimé.<button className="btn btn-sm btn-danger" onClick={remove}>Retirer</button><button className="btn btn-sm btn-ghost" onClick={() => setConfirmRemove(false)}>Non</button></span>
          : <button className="btn btn-ghost btn-danger mr-auto" onClick={() => setConfirmRemove(true)}>Retirer du suivi</button>)}
        <button className="btn" onClick={onClose}>Annuler</button>
        <button className="btn btn-primary" onClick={save}>Enregistrer</button>
      </>}>
      <Field label="Chemin absolu"><input className="input num !text-[12.5px]" value={f.path} onChange={set('path')} placeholder="C:\Users\…\dossier" /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Nom"><input className="input" value={f.name} onChange={set('name')} placeholder="Facultatif" /></Field>
        <Field label="Statut">
          <select className="select" value={f.status} onChange={set('status')}>
            <option value="active">Actif</option><option value="temporary">Temporaire</option><option value="archived">Archivé</option>
          </select>
        </Field>
      </div>
      <Field label="Description"><textarea className="textarea !min-h-[60px]" rows={2} value={f.description} onChange={set('description')} placeholder="Ce que contient ce dossier" /></Field>
      <div className="mb-3.5">
        <span className="label">Rôles {(!isNew && loc.role_state !== 'confirmed' && loc.proposed_roles.length > 0) && <span className="text-text-3 font-normal">— pré-remplis avec la proposition de Claude</span>}</span>
        <RoleInput value={f.roles} onChange={(roles) => setF({ ...f, roles })} />
        <span className="block mt-1 text-[12px] text-text-3">Enregistrer confirme ces rôles. Un emplacement peut en avoir plusieurs.</span>
      </div>
      {!isNew && <Field label="Raison du changement" hint="Facultatif, conservé dans l'historique."><input className="input" value={f.reason} onChange={set('reason')} /></Field>}
      {err && <div className="text-[13px] text-bad">{err}</div>}
    </Modal>
  );
}

function HistoryDialog({ l, onClose }: { l: any; onClose: () => void }) {
  const { data } = useQuery<any[]>(`/locations/${l.id}/history`);
  return (
    <Modal open onClose={onClose} title={`Historique — ${l.name || l.path}`} width={560} footer={<button className="btn" onClick={onClose}>Fermer</button>}>
      {data ? <ActivityList items={data} compact /> : <Skeleton rows={3} />}
    </Modal>
  );
}

function CompareDialog({ pid, locs, onClose, onDone }: { pid: number; locs: any[]; onClose: () => void; onDone: (id: number) => void }) {
  const [sel, setSel] = useState<number[]>(locs.slice(0, 2).map((l) => l.id));
  const [subpath, setSubpath] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function go() {
    setBusy(true); setErr(null);
    try { const r = await api.post(`/projects/${pid}/locations/compare`, { location_ids: sel, subpath }); invalidate(); onDone(r.id); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Modal open onClose={onClose} title="Comparer des emplacements" width={560}
      footer={<><button className="btn" onClick={onClose}>Annuler</button><button className="btn btn-primary" disabled={busy || sel.length < 2} onClick={go}>{busy ? 'Comparaison en cours…' : 'Comparer'}</button></>}>
      <p className="text-[13px] text-text-2 mb-3">Lecture seule : inventaire, empreintes SHA-256 des fichiers communs, historique Git. Les gros dossiers peuvent prendre quelques minutes.</p>
      <div className="border border-line-strong rounded-md divide-y divide-line mb-3">
        {locs.map((l) => (
          <label key={l.id} className="flex items-center gap-2 px-3 py-2 text-[13px] hover:bg-hover cursor-pointer">
            <input type="checkbox" className="accent-[var(--accent)]" checked={sel.includes(l.id)} onChange={(e) => setSel(e.target.checked ? [...sel, l.id] : sel.filter((x) => x !== l.id))} />
            <span className="flex-1 min-w-0 truncate">{l.name || l.path}</span>
            {l.roles.length > 0 && <Roles roles={l.roles} />}
          </label>
        ))}
      </div>
      <Field label="Sous-dossier (facultatif)" hint="Pour limiter la comparaison, ex. src"><input className="input num !text-[12.5px]" value={subpath} onChange={(e) => setSubpath(e.target.value)} /></Field>
      {err && <div className="text-[13px] text-bad">{err}</div>}
    </Modal>
  );
}

function ReportDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const { data } = useQuery<any>(`/location-reports/${id}`);
  const r = data?.report;
  const name = (lid: number) => { const l = r?.locations?.find((x: any) => x.id === lid); return l ? (l.name || l.path.split(/[\\/]/).pop()) : `#${lid}`; };
  return (
    <Modal open onClose={onClose} title={data?.title ?? 'Rapport'} width={860} footer={<button className="btn" onClick={onClose}>Fermer</button>}>
      {!r ? <Skeleton /> : r.totals ? (
        <div className="space-y-5 text-[13px]">
          <table className="w-full text-left">
            <thead><tr className="text-[12px] text-text-3 border-b border-line"><th className="py-1.5 font-medium">Emplacement</th><th className="font-medium pr-3">Fichiers</th><th className="font-medium pr-3">Seulement ici</th><th className="font-medium pr-3">Git</th><th className="font-medium">Fichier le plus récent*</th></tr></thead>
            <tbody className="divide-y divide-line">
              {r.locations.map((l: any) => (
                <tr key={l.id}>
                  <td className="py-1.5 pr-2"><div>{l.name || '—'}</div><div className="num text-[11.5px] text-text-3 break-all">{l.path}</div></td>
                  <td className="num">{l.files}{l.truncated ? '+' : ''}</td>
                  <td className="num">{r.only_in.find((o: any) => o.location_id === l.id)?.count ?? 0}</td>
                  <td className="text-[12px] text-text-2">{l.git && !l.git.error ? `${l.git.commits} commits · ${l.git.head_date?.slice(0, 10)}${l.git.uncommitted ? ` · ${l.git.uncommitted} non commitées` : ''}` : '—'}</td>
                  <td className="num text-[12px] text-text-2">{l.newest_file_mtime ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <dl className="grid grid-cols-4 gap-px bg-line border border-line rounded-md overflow-hidden">
            {[['Fichiers (union)', r.totals.union], ['Communs à tous', r.totals.common_all], ['Identiques (SHA-256)', r.totals.identical_all], ['Différents', r.totals.differing]].map(([k, v]) => (
              <div key={k as string} className="bg-surface px-3 py-2"><dt className="text-[12px] text-text-2">{k}</dt><dd className="num text-[18px]">{v}</dd></div>
            ))}
          </dl>
          {r.differing.length > 0 && (
            <section>
              <h3 className="section-title mb-1.5">Fichiers différents ({r.totals.differing}{r.differing.length < r.totals.differing ? `, ${r.differing.length} affichés` : ''})</h3>
              <ul className="max-h-[220px] overflow-y-auto border border-line rounded-md divide-y divide-line">
                {r.differing.map((d: any) => (
                  <li key={d.path} className="px-3 py-1.5">
                    <div className="num text-[12px] break-all">{d.path}</div>
                    <div className="text-[11.5px] text-text-3">{d.versions.map((v: any) => `${name(v.location_id)} : ${v.size} o · ${v.sha256 ?? 'non haché'}`).join('  |  ')}</div>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {r.only_in.filter((o: any) => o.count).map((o: any) => (
            <section key={o.location_id}>
              <h3 className="section-title mb-1.5">Présents uniquement dans {name(o.location_id)} ({o.count})</h3>
              <ul className="max-h-[160px] overflow-y-auto border border-line rounded-md px-3 py-1.5 num text-[12px] text-text-2">
                {o.files.map((f: any) => <li key={f.path} className="break-all">{f.path}</li>)}
              </ul>
            </section>
          ))}
          <ul className="text-[12px] text-text-3 space-y-0.5">{r.notes.map((n: string) => <li key={n}>* {n}</li>)}</ul>
        </div>
      ) : <pre className="text-[12px] whitespace-pre-wrap">{JSON.stringify(r, null, 2)}</pre>}
    </Modal>
  );
}
