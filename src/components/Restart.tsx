import { useState } from 'react';
import { api } from '../lib/api';
import { Modal } from './ui';

const up = () => fetch('/api/ai/ping', { cache: 'no-store' }).then((r) => r.ok).catch(() => false);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Relance Project Hub (reconstruit l'interface puis redémarre le serveur), puis recharge la page. */
export function RestartButton() {
  const [state, setState] = useState<'' | 'confirm' | 'running' | 'failed'>('');
  async function go() {
    setState('running');
    try { await api.post('/restart'); } catch { /* le serveur peut couper avant de répondre */ }
    let wentDown = false;
    for (let i = 0; i < 120; i++) {
      await sleep(1000);
      const ok = await up();
      if (!ok) wentDown = true;
      else if (wentDown) { location.reload(); return; }
    }
    setState('failed');
  }
  return <>
    <button className="hover:text-text underline-offset-2 hover:underline" onClick={() => setState('confirm')} title="Relancer Project Hub avec le dernier code">Redémarrer</button>
    <Modal open={!!state} onClose={() => state !== 'running' && setState('')} title="Redémarrer Project Hub" width={440}
      footer={state === 'confirm' ? <><button className="btn" onClick={() => setState('')}>Annuler</button><button className="btn btn-primary" onClick={go}>Redémarrer</button></>
        : state === 'failed' ? <button className="btn" onClick={() => setState('')}>Fermer</button> : null}>
      <p className="text-[13.5px] text-text-2">
        {state === 'confirm' && 'Project Hub reconstruit son interface puis se relance dans une nouvelle fenêtre, pour prendre en compte le dernier code. Aucune donnée n’est touchée. Comptez une dizaine de secondes.'}
        {state === 'running' && 'Redémarrage en cours… la page se rechargera toute seule.'}
        {state === 'failed' && 'Project Hub ne répond pas après deux minutes. Lancez « Project Hub.cmd » à la main ; le détail est dans data/restart.log.'}
      </p>
    </Modal>
  </>;
}
