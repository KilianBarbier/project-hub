import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Modal, useToast } from './ui';

const up = () => fetch('/api/ai/ping', { cache: 'no-store' }).then((r) => r.ok).catch(() => false);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Vérifie les mises à jour au démarrage puis toutes les heures ; l'installation se fait en un clic. */
export function UpdateBanner() {
  const [u, setU] = useState<any>(null);
  const [state, setState] = useState<'' | 'confirm' | 'running' | 'failed'>('');
  const toast = useToast();
  useEffect(() => {
    const check = () => api.get<any>('/update').then(setU, () => {});
    check();
    const t = setInterval(check, 3600_000);
    return () => clearInterval(t);
  }, []);
  async function go() {
    setState('running');
    try { await api.post('/update/apply'); }
    catch (e: any) { if (e.status) { toast(e.message, 'bad'); setState(''); return; } }
    let wentDown = false;
    for (let i = 0; i < 300; i++) {
      await sleep(1000);
      const ok = await up();
      if (!ok) wentDown = true; else if (wentDown) { location.reload(); return; }
    }
    setState('failed');
  }
  if (!u?.available) return null;
  return (
    <>
      <div className="flex items-center gap-3 px-4 py-2 text-[13px] bg-sunken border-b border-line">
        <span className="flex-1 min-w-0">Nouvelle version disponible{u.latest ? <> : <span className="num">{u.latest}</span></> : null}.{u.reason && <span className="text-text-3"> {u.reason}</span>}</span>
        <button className="btn btn-sm btn-primary" disabled={!u.can_apply} onClick={() => setState('confirm')}>Mettre à jour</button>
      </div>
      <Modal open={!!state} onClose={() => state !== 'running' && setState('')} title="Mettre à jour Project Hub" width={460}
        footer={state === 'confirm' ? <><button className="btn" onClick={() => setState('')}>Plus tard</button><button className="btn btn-primary" onClick={go}>Mettre à jour</button></>
          : state === 'failed' ? <button className="btn" onClick={() => setState('')}>Fermer</button> : null}>
        <div className="text-[13.5px] text-text-2 space-y-2">
          {state === 'confirm' && <>
            <p>Project Hub télécharge la nouvelle version, reconstruit son interface et se relance. Vos données ne sont pas touchées (une sauvegarde est faite avant).</p>
            {u.notes?.length > 0 && <ul className="list-disc pl-5 text-[13px]">{u.notes.map((n: string) => <li key={n}>{n}</li>)}</ul>}
          </>}
          {state === 'running' && <p>Mise à jour en cours… la page se rechargera toute seule (une à deux minutes).</p>}
          {state === 'failed' && <p>Project Hub ne répond pas. Lancez « Project Hub.cmd » à la main ; le détail est dans data/restart.log.</p>}
        </div>
      </Modal>
    </>
  );
}
