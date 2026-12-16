import { useState } from 'react';
import { api } from '../lib/api';
import { useQuery, invalidate } from '../lib/hooks';
import { ago } from '../lib/format';
import { Modal, Status, useToast } from './ui';

/** Réglages → Intégration Claude Code : installe le skill project-hub dans ~/.claude/skills. */
export function SkillIntegration({ settings }: { settings: any }) {
  const { data: s } = useQuery<any>('/skill');
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState<string[] | null>(null);
  const [confirmOff, setConfirmOff] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const toast = useToast();

  async function run(url: string, body: unknown, ok: string) {
    setBusy(true);
    try { await api.post(url, body); toast(ok); setConflict(null); setConfirmOff(false); setRestoreOpen(false); invalidate(); }
    catch (e: any) {
      if (e.status === 409 && s?.modified?.length) setConflict(s.modified);
      else toast(e.message, 'bad');
    } finally { setBusy(false); }
  }
  const install = (mode = 'auto') => run('/skill/install', { mode }, s?.installed ? 'Skill mis à jour' : 'Skill installé');

  const state: [string, any] = !s ? ['…', 'muted']
    : !s.installed ? ['Non installé', 'muted']
    : !s.managed ? ['Présent, non géré par Project Hub', 'warn']
    : s.update_available ? ['Mise à jour disponible', 'accent']
    : s.modified.length ? ['Installé, personnalisé', 'ok'] : ['Installé', 'ok'];

  return (
    <section>
      <h2 className="section-title mb-3">Intégration Claude Code</h2>
      <div className="border border-line rounded-md bg-surface p-4 text-[13px] space-y-3">
        <p className="text-text-2">Le skill <span className="num">project-hub</span> apprend à Claude Code à retrouver Project Hub, lire le contexte de vos projets en début de session et déclarer son travail en fin de session. Aucun réglage ni jeton à copier.</p>
        {s && (
          <>
            <div className="flex items-center gap-3 flex-wrap">
              <Status tone={state[1]}>{state[0]}</Status>
              {s.installed && <span className="text-text-2">Version installée : <span className="num">{s.installed_version ?? '?'}</span></span>}
              <span className="text-text-2">Version disponible : <span className="num">{s.available_version ?? '?'}</span></span>
              <span className="flex-1" />
              {!s.installed && <button className="btn btn-primary" disabled={busy || !s.claude_dir_exists} onClick={() => install()}>Installer</button>}
              {s.installed && !s.managed && <button className="btn" disabled={busy} onClick={() => install('replace')}>Remplacer (une copie est gardée)</button>}
              {s.installed && s.managed && <button className={`btn ${s.update_available ? 'btn-primary' : ''}`} disabled={busy} onClick={() => install()}>{s.update_available ? 'Mettre à jour' : 'Réinstaller'}</button>}
              {s.managed && (confirmOff
                ? <span className="flex items-center gap-1.5 text-[12.5px]">Désinstaller ? Les données de Project Hub ne sont pas touchées.<button className="btn btn-sm btn-danger" disabled={busy} onClick={() => run('/skill/uninstall', {}, 'Skill désinstallé')}>Désinstaller</button><button className="btn btn-sm btn-ghost" onClick={() => setConfirmOff(false)}>Non</button></span>
                : <button className="btn btn-ghost" onClick={() => setConfirmOff(true)}>Désinstaller</button>)}
            </div>
            <dl className="grid grid-cols-[170px_1fr] gap-y-1.5">
              <dt className="text-text-3">Emplacement</dt><dd className="num text-[12.5px] break-all">{s.target}</dd>
              <dt className="text-text-3">Compatibilité</dt>
              <dd>{s.compatibility.ok
                ? <span className="text-ok">Compatible · API {s.compatibility.api_version} · {s.compatibility.python}</span>
                : <span className="text-bad">{s.compatibility.problems.join(' ')}</span>}</dd>
              {s.installed_at && <><dt className="text-text-3">Installé</dt><dd>{ago(s.installed_at.replace('T', ' ').slice(0, 19))}</dd></>}
              {s.modified.length > 0 && <><dt className="text-text-3">Fichiers personnalisés</dt><dd className="num text-[12.5px]">{s.modified.join(', ')}</dd></>}
              {s.extra.length > 0 && <><dt className="text-text-3">Fichiers ajoutés par vous</dt><dd className="num text-[12.5px]">{s.extra.join(', ')} <span className="text-text-3 font-sans">(jamais supprimés)</span></dd></>}
              {!s.claude_dir_exists && <><dt className="text-text-3">Claude Code</dt><dd className="text-warn">Dossier {s.claude_dir} introuvable : Claude Code est-il installé ?</dd></>}
            </dl>
            {s.backups.length > 0 && <button className="btn btn-sm btn-ghost" onClick={() => setRestoreOpen(true)}>Restaurer une version précédente ({s.backups.length})</button>}
          </>
        )}
        <details className="text-[12.5px] text-text-3">
          <summary className="cursor-pointer select-none">Détails techniques</summary>
          <dl className="grid grid-cols-[170px_1fr] gap-y-1.5 mt-2">
            <dt>Adresse de l'API</dt><dd className="num">{settings?.api ?? '…'}</dd>
            <dt>Fichier du jeton</dt><dd className="num break-all">{settings?.token_path ?? '…'}</dd>
            <dt>Documentation</dt><dd><a className="underline underline-offset-2" href="/api/ai/help" target="_blank" rel="noreferrer">/api/ai/help</a></dd>
          </dl>
          <p className="mt-2">Le jeton n'est jamais affiché : le skill le lit directement dans ce fichier. Supprimez-le et redémarrez Project Hub pour en générer un nouveau.</p>
        </details>
      </div>

      <Modal open={!!conflict} onClose={() => setConflict(null)} title="Vous avez modifié le skill" width={520}
        footer={<><button className="btn" onClick={() => setConflict(null)}>Annuler</button>
          <button className="btn" disabled={busy} onClick={() => install('replace')}>Tout remplacer</button>
          <button className="btn btn-primary" disabled={busy} onClick={() => install('keep')}>Garder mes modifications</button></>}>
        <p className="text-[13.5px] text-text-2 mb-2">Ces fichiers ont été modifiés depuis l'installation :</p>
        <ul className="num text-[12.5px] mb-3">{conflict?.map((f) => <li key={f}>{f}</li>)}</ul>
        <p className="text-[13px] text-text-2">« Garder mes modifications » met à jour tout le reste. « Tout remplacer » installe la nouvelle version complète. Dans les deux cas, une copie de l'état actuel est conservée et restaurable.</p>
      </Modal>

      <Modal open={restoreOpen} onClose={() => setRestoreOpen(false)} title="Restaurer une version du skill" width={520} footer={<button className="btn" onClick={() => setRestoreOpen(false)}>Fermer</button>}>
        <ul className="border border-line rounded-md divide-y divide-line">
          {s?.backups.map((b: any) => (
            <li key={b.name} className="flex items-center gap-3 px-3 py-2 text-[13px]">
              <span className="num text-[12px] flex-1 truncate">{b.name}</span>
              <span className="text-text-3">v{b.version ?? '?'}</span>
              <button className="btn btn-sm" disabled={busy} onClick={() => run('/skill/restore', { name: b.name }, 'Skill restauré')}>Restaurer</button>
            </li>
          ))}
        </ul>
      </Modal>
    </section>
  );
}
