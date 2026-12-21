import { useState } from 'react';
import { api } from '../lib/api';
import { useQuery, invalidate } from '../lib/hooks';
import { ago } from '../lib/format';
import { ErrorState, Skeleton, Modal, useToast } from '../components/ui';
import { GitHubAccount } from '../components/GitHubAccount';
import { SkillIntegration } from '../components/SkillIntegration';
import { AssistantSettings } from '../components/AssistantSettings';

export function Settings() {
  const { data: backups, error, reload } = useQuery<any[]>('/backups');
  const { data: settings } = useQuery<any>('/settings');
  const [restore, setRestore] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  if (error) return <ErrorState error={error} onRetry={reload} />;

  async function backup() {
    setBusy(true);
    try { const b = await api.post('/backups'); toast(`Sauvegarde créée : ${b.name}`); invalidate(); }
    catch (e: any) { toast(e.message, 'bad'); } finally { setBusy(false); }
  }
  async function doRestore() {
    if (!restore) return;
    setBusy(true);
    try { await api.post(`/backups/${restore}/restore`); toast('Données restaurées'); setRestore(null); invalidate(); }
    catch (e: any) { toast(e.message, 'bad'); } finally { setBusy(false); }
  }

  return (
    <div className="max-w-[920px] mx-auto px-8 py-7 max-[900px]:px-4 anim-in space-y-10">
      <header>
        <h1 className="text-[20px] font-semibold tracking-[-0.015em]">Données et intégration</h1>
        <p className="text-text-2 mt-0.5">Sauvegardes, export, GitHub, connexion avec Claude Code et assistant.</p>
      </header>

      <section>
        <div className="flex items-end justify-between mb-3 gap-3">
          <div>
            <h2 className="section-title">Sauvegardes</h2>
            <p className="text-[13px] text-text-2 mt-1">Une sauvegarde automatique est faite chaque jour au démarrage. Avant toute restauration, l'état actuel est sauvegardé.</p>
          </div>
          <div className="flex gap-2 shrink-0">
            <a className="btn" href="/api/backups/export.json">Exporter en JSON</a>
            <button className="btn btn-primary" onClick={backup} disabled={busy}>Sauvegarder maintenant</button>
          </div>
        </div>
        {!backups ? <Skeleton rows={3} /> : backups.length ? (
          <ul className="border border-line rounded-md bg-surface divide-y divide-line">
            {backups.map((b) => (
              <li key={b.name} className="flex items-center gap-3 px-4 py-2.5">
                <div className="flex-1 min-w-0">
                  <div className="num text-[12.5px] truncate">{b.name}</div>
                  <div className="text-[12px] text-text-3">{ago(b.created_at.replace('T', ' ').slice(0, 19))} · {(b.size / 1024).toFixed(0)} Ko · {kind(b.name)}</div>
                </div>
                <a className="btn btn-sm btn-ghost" href={`/api/backups/${b.name}/download`}>Télécharger</a>
                <button className="btn btn-sm" onClick={() => setRestore(b.name)}>Restaurer</button>
              </li>
            ))}
          </ul>
        ) : <p className="text-[13px] text-text-3 border border-line rounded-md bg-surface px-4 py-6 text-center">Aucune sauvegarde pour le moment.</p>}
      </section>

      <GitHubAccount />

      <SkillIntegration settings={settings} />

      <AssistantSettings />

      <section>
        <h2 className="section-title mb-3">À propos</h2>
        <div className="border border-line rounded-md bg-surface p-4 text-[13px] flex items-center gap-3 flex-wrap">
          <span>Project Hub <span className="num">{settings?.app_version ?? '…'}</span>{settings?.beta && <span className="text-text-3"> · version Beta</span>}</span>
          <span className="flex-1" />
          <button className="btn" onClick={() => window.dispatchEvent(new Event('ph:guide'))}>Relancer le guide de démarrage</button>
        </div>
      </section>

      <Modal open={!!restore} onClose={() => setRestore(null)} title="Restaurer cette sauvegarde ?" width={480}
        footer={<><button className="btn" onClick={() => setRestore(null)}>Annuler</button><button className="btn btn-primary" onClick={doRestore} disabled={busy}>Restaurer</button></>}>
        <p className="text-[13.5px] text-text-2">Toutes les données seront remplacées par celles de <span className="num text-[12.5px]">{restore}</span>. L'état actuel sera d'abord sauvegardé automatiquement : vous pourrez revenir en arrière.</p>
      </Modal>
    </div>
  );
}

const kind = (n: string) => (n.includes('-auto') ? 'Automatique' : n.includes('avant-restauration') ? 'Avant restauration' : 'Manuelle');
