import { useEffect, useState } from 'react';
import { api, ApiError } from '../lib/api';
import { invalidate } from '../lib/hooks';
import { Modal, Field, useToast } from './ui';
import { PROJECT_STATUS } from '../lib/status';

const EMPTY = { name: '', description: '', category: '', goal: '', version: '', path: '', status: 'active' };

export function ProjectForm({ open, onClose, project, onSaved }: { open: boolean; onClose: () => void; project?: any; onSaved?: (p: any) => void }) {
  const [f, setF] = useState<any>(EMPTY);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => { if (open) { setF(project ? { ...EMPTY, ...project } : EMPTY); setErr(null); } }, [open, project]);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });

  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    if (!f.name.trim()) return setErr('Le nom du projet est obligatoire.');
    setBusy(true);
    try {
      const body = { name: f.name, description: f.description, category: f.category, goal: f.goal, version: f.version, ...(project ? { status: f.status } : { path: f.path }) };
      const saved = project ? await api.patch(`/projects/${project.id}`, body) : await api.post('/projects', body);
      toast(project ? 'Projet mis à jour' : `Projet « ${saved.name} » créé`);
      invalidate();
      onClose();
      onSaved?.(saved);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : String(e));
    } finally { setBusy(false); }
  }

  return (
    <Modal open={open} onClose={onClose} title={project ? 'Modifier le projet' : 'Nouveau projet'}
      footer={<>
        <button className="btn" onClick={onClose}>Annuler</button>
        <button className="btn btn-primary" onClick={() => submit()} disabled={busy}>{project ? 'Enregistrer' : 'Créer le projet'}</button>
      </>}>
      <form onSubmit={submit}>
        <Field label="Nom"><input className="input" value={f.name} onChange={set('name')} placeholder="Ex. Application de réservation" /></Field>
        <Field label="Description courte"><input className="input" value={f.description} onChange={set('description')} placeholder="En une phrase, à quoi sert ce projet ?" /></Field>
        <Field label="Objectif principal"><textarea className="textarea !min-h-[64px]" value={f.goal} onChange={set('goal')} placeholder="Qu'est-ce qui doit être vrai quand le projet sera terminé ?" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Catégorie"><input className="input" value={f.category} onChange={set('category')} placeholder="Web, outil interne…" /></Field>
          <Field label="Version actuelle"><input className="input" value={f.version} onChange={set('version')} placeholder="Facultatif" /></Field>
        </div>
        {project && (
          <Field label="Statut">
            <select className="select" value={f.status} onChange={set('status')}>
              {Object.entries(PROJECT_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
        )}
        {!project && <Field label="Dossier du projet" hint="Facultatif. D'autres emplacements pourront être ajoutés dans l'onglet Emplacements."><input className="input num !text-[12.5px]" value={f.path} onChange={set('path')} placeholder="C:\Users\…\mon-projet" /></Field>}
        {err && <div className="text-[13px] text-bad">{err}</div>}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
