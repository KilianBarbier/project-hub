import { useState } from 'react';
import { api } from '../lib/api';
import { useQuery, invalidate } from '../lib/hooks';
import { Status, useToast } from './ui';

export function AssistantSettings() {
  const { data: s } = useQuery<any>('/assistant');
  const { data: projects } = useQuery<any[]>('/projects');
  const [key, setKey] = useState('');
  const [editing, setEditing] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const toast = useToast();

  async function act(fn: () => Promise<unknown>, done: string) {
    setBusy(true); setErr(null);
    try { await fn(); toast(done); invalidate(); return true; }
    catch (e: any) { setErr(e.message); return false; }
    finally { setBusy(false); }
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (await act(() => api.put('/assistant/key', { key }), 'Clé vérifiée et enregistrée')) { setKey(''); setEditing(false); }
  }
  const toggle = (id: number, on: boolean) => act(
    () => api.patch('/assistant', { projects: on ? [...s.projects, id] : s.projects.filter((x: number) => x !== id) }),
    on ? 'Projet partagé avec l’assistant' : 'Projet retiré du partage');

  return (
    <section>
      <h2 className="section-title mb-3">Assistant (Gemini)</h2>
      <div className="border border-line rounded-md bg-surface p-4 text-[13px] space-y-4">
        <p className="text-text-2">Une secrétaire qui répond à partir de vos projets, enregistre vos demandes et les analyse, sans utiliser votre quota Claude. Elle ne change aucun statut et ne valide rien.</p>
        <div className="rounded-md px-3 py-2 text-[12.5px] space-y-1" style={{ background: 'var(--warn-soft)' }}>
          <p><b>Ce qui sort de votre PC :</b> vos messages et le contenu des projets cochés qu’il consulte sont envoyés à Google.</p>
          <p>Conditions de l’API Gemini : usage professionnel, 18 ans ou plus. En Europe, Google indique ne pas réutiliser ces données pour améliorer ses produits, même en gratuit ; et proposer l’outil à d’autres utilisateurs en Europe impose l’offre payante. <a className="underline" href="https://aistudio.google.com/docs/terms" target="_blank" rel="noreferrer">Lire les conditions</a></p>
        </div>

        {!s ? <p className="text-text-3">…</p> : s.configured && !editing ? (
          <div className="flex items-center gap-3 flex-wrap">
            <Status tone="ok">Clé enregistrée</Status>
            <label className="flex items-center gap-2">
              <span className="text-text-2">Modèle</span>
              <select className="select !w-auto" value={s.model} disabled={busy} onChange={(e) => act(() => api.patch('/assistant', { model: e.target.value }), 'Modèle changé')}>
                {s.models.map((m: string) => <option key={m}>{m}</option>)}
              </select>
            </label>
            <span className="flex-1" />
            <button className="btn btn-sm" onClick={() => { setEditing(true); setErr(null); }}>Changer la clé</button>
            <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => act(() => api.del('/assistant/key'), 'Clé supprimée')}>Supprimer la clé</button>
          </div>
        ) : (
          <form onSubmit={save} className="space-y-2">
            <label className="block">
              <span className="label">Clé d’API Gemini</span>
              <input className="input num !text-[12.5px]" type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value.trim())} />
            </label>
            <p className="text-[12px] text-text-3">Créez-la sur <a className="underline" href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">Google AI Studio</a> (sans activer la facturation), puis collez-la ici. Elle est chiffrée sur cet ordinateur et n’est jamais réaffichée.</p>
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-0.5" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
              <span>J’ai lu ce qui précède et j’accepte les conditions de l’API Gemini.</span>
            </label>
            <div className="flex gap-2">
              <button className="btn btn-primary" disabled={busy || !accepted || key.length < 20}>{busy ? 'Vérification…' : 'Enregistrer la clé'}</button>
              {editing && <button type="button" className="btn" onClick={() => { setEditing(false); setKey(''); setErr(null); }}>Annuler</button>}
            </div>
          </form>
        )}

        {s && (
          <fieldset>
            <legend className="label">Projets partagés avec l’assistant</legend>
            <p className="text-[12px] text-text-3 mb-2">Aucun par défaut. Ne cochez pas un projet qui contient des informations confidentielles ou personnelles.</p>
            <div className="space-y-1">
              {projects?.map((p) => (
                <label key={p.id} className="flex items-center gap-2">
                  <input type="checkbox" disabled={busy} checked={s.projects.includes(p.id)} onChange={(e) => toggle(p.id, e.target.checked)} />
                  <span>{p.name}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {err && <p role="alert" className="text-bad">{err}</p>}
      </div>
    </section>
  );
}
