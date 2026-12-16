import { useState } from 'react';
import { api } from '../lib/api';
import { useQuery, invalidate } from '../lib/hooks';
import { ago } from '../lib/format';
import { Modal, Status, useToast } from './ui';

const TOKEN_URL = 'https://github.com/settings/personal-access-tokens/new';

export function GitHubAccount() {
  const { data: a } = useQuery<any>('/github/account');
  const [open, setOpen] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  const toast = useToast();
  async function disconnect() {
    try { await api.del('/github/account'); toast('Compte GitHub déconnecté'); setConfirmOff(false); invalidate(); } catch (e: any) { toast(e.message, 'bad'); }
  }
  return (
    <section>
      <h2 className="section-title mb-3">GitHub</h2>
      <div className="border border-line rounded-md bg-surface p-4 text-[13px] space-y-3">
        {!a ? <p className="text-text-3">…</p> : a.connected ? (
          <>
            <div className="flex items-center gap-3 flex-wrap">
              <Status tone={a.status === 'ok' ? (a.expires_soon ? 'warn' : 'ok') : 'bad'}>{a.status === 'ok' ? 'Connecté' : a.status === 'expired' ? 'Jeton expiré' : 'Jeton refusé'}</Status>
              <span className="font-medium">{a.login}</span>{a.name && <span className="text-text-2">{a.name}</span>}
              <span className="num text-[12px] text-text-3">{a.token_hint}</span>
              <span className="flex-1" />
              <button className={`btn btn-sm ${a.status !== 'ok' || a.expires_soon ? 'btn-primary' : ''}`} onClick={() => setOpen(true)}>Renouveler le jeton</button>
              {confirmOff
                ? <span className="flex items-center gap-1.5 text-[12.5px]">Déconnecter ? Les dépôts et liens restent.<button className="btn btn-sm btn-danger" onClick={disconnect}>Déconnecter</button><button className="btn btn-sm btn-ghost" onClick={() => setConfirmOff(false)}>Non</button></span>
                : <button className="btn btn-sm btn-ghost" onClick={() => setConfirmOff(true)}>Déconnecter</button>}
            </div>
            {a.status !== 'ok' && <p className="text-[12.5px] px-3 py-2 rounded-md" style={{ background: 'var(--bad-soft)' }}>{a.status === 'expired' ? 'Le jeton a expiré' : 'GitHub refuse le jeton (révoqué ou modifié)'} : la synchronisation est suspendue. Les dépôts associés et les liens sont conservés ; renouvelez le jeton pour reprendre.</p>}
            {a.status === 'ok' && a.expires_soon && <p className="text-[12.5px] px-3 py-2 rounded-md" style={{ background: 'var(--warn-soft)' }}>Le jeton expire {a.days_left === 0 ? "aujourd'hui" : `dans ${a.days_left} jour${a.days_left > 1 ? 's' : ''}`}. Créez-en un nouveau (mêmes réglages) et collez-le via « Renouveler le jeton ».</p>}
            <p className="text-[12.5px] text-text-3">{a.token_expires_at ? `Jeton valable jusqu'au ${new Date(a.token_expires_at).toLocaleDateString('fr-FR')}. ` : 'Jeton sans date d’expiration. '}Connecté {ago(a.connected_at)}{a.rate?.remaining != null ? ` · ${a.rate.remaining} appels GitHub restants cette heure` : ''}. Synchronisation automatique toutes les 15 minutes environ, tant que Project Hub est ouvert.</p>
            {a.write_capable && <p className="text-[12.5px] px-3 py-2 rounded-md" style={{ background: 'var(--warn-soft)' }}>Ce jeton autorise aussi l'écriture sur GitHub ({a.scopes.join(', ')}). Project Hub ne s'en sert qu'en lecture, mais un jeton « fine-grained » en lecture seule est plus sûr.</p>}
          </>
        ) : (
          <div className="flex items-center gap-3">
            <p className="flex-1 text-text-2">Connectez GitHub pour suivre commits, branches, pull requests, issues et releases dans vos projets. Accès en lecture seule.</p>
            <button className="btn btn-primary" onClick={() => setOpen(true)}>Connecter GitHub</button>
          </div>
        )}
      </div>
      {open && <ConnectDialog renew={!!a?.connected} onClose={() => setOpen(false)} />}
    </section>
  );
}

function ConnectDialog({ onClose, renew }: { onClose: () => void; renew: boolean }) {
  const [tok, setTok] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const toast = useToast();
  async function save() {
    setBusy(true); setErr(null);
    try {
      const a = await api.post('/github/account', { token: tok }); setTok('');
      toast(a.renewed ? `Jeton renouvelé${a.previous_login ? ` (compte changé : ${a.previous_login} → ${a.login})` : ''} ; accès aux dépôts en cours de vérification` : `Connecté en tant que ${a.login}`);
      invalidate(); onClose();
    }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Modal open onClose={onClose} title={renew ? 'Renouveler le jeton GitHub' : 'Connecter GitHub'} width={600}
      footer={<><button className="btn" onClick={onClose}>Annuler</button><button className="btn btn-primary" disabled={busy || tok.length < 20} onClick={save}>{busy ? 'Vérification…' : 'Connecter'}</button></>}>
      <ol className="text-[13px] space-y-2 list-decimal pl-5 mb-4 text-text-2">
        <li>Ouvrez <a className="underline text-text" href={TOKEN_URL} target="_blank" rel="noreferrer">la création d'un jeton GitHub</a> (« Fine-grained token »).</li>
        <li>Nom : <span className="num">Project Hub</span>. Expiration : au choix ; Project Hub vous préviendra une semaine avant.</li>
        <li><b className="text-text">Repository access</b> : <b className="text-text">« All repositories »</b>. Vous choisirez ensuite, projet par projet, les dépôts à associer : rien n'est associé automatiquement.</li>
        <li><b className="text-text">Permissions</b> → Repository : <b className="text-text">Contents</b>, <b className="text-text">Pull requests</b>, <b className="text-text">Issues</b>, <b className="text-text">Actions</b> en <b className="text-text">Read-only</b> (Metadata est ajouté d'office). <b className="text-text">Aucune permission en écriture</b> : Project Hub ne modifie jamais GitHub.</li>
        <li>Générez le jeton, copiez-le et collez-le ci-dessous.</li>
      </ol>
      <label className="block">
        <span className="label">Jeton</span>
        <input className="input num !text-[12.5px]" type="password" autoComplete="off" spellCheck={false} value={tok} onChange={(e) => setTok(e.target.value.trim())} placeholder="github_pat_…" autoFocus />
      </label>
      <p className="text-[12px] text-text-3 mt-2">Le jeton est vérifié auprès de GitHub puis chiffré sur cet ordinateur (protection Windows liée à votre session). Il n'est jamais réaffiché, ni transmis à Claude, ni écrit dans l'historique.</p>
      {err && <div className="text-[13px] text-bad mt-2">{err}</div>}
    </Modal>
  );
}
