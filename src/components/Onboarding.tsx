import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { api } from '../lib/api';
import { useQuery, invalidate } from '../lib/hooks';
import { Modal, Status, useToast } from './ui';
import { ImportDialog } from './ImportDialog';

const NOTIONS: [string, string][] = [
  ['Projet', "Une application ou un outil que vous construisez avec Claude. Chaque projet a sa fiche : l'état général, le prochain pas, ce qui bloque."],
  ['Roadmap', "Le plan de route : des phases (grandes étapes) qui contiennent des tâches. Une tâche n'est « terminée » que si ses critères de validation sont remplis."],
  ['Fonctionnalités', "Ce que le projet sait faire. Écrit dans le code ne veut pas dire terminé : une fonctionnalité passe par codée, à tester, testée (avec preuve), puis validée. Seul vous validez."],
  ['Problèmes', "Bugs, failles de sécurité, dette technique. Chacun est expliqué en clair. Un problème de sécurité n'est clos qu'après vérification."],
  ['Demandes', "Vos idées, déposées en quelques secondes (touche D). Claude les analyse, vous acceptez ou refusez : rien n'entre dans la roadmap sans vous."],
  ['Propositions', "Ce que Claude suggère (un plan, l'import d'un projet). Rien n'est appliqué tant que vous n'avez pas accepté dans la page Propositions."],
  ['Maturité', "La liste de ce qui doit être vrai avant de publier : tests, sécurité, sauvegardes, documentation… Tant qu'un point bloquant reste ouvert, le projet ne peut pas être « prêt à publier »."],
];

const STEPS = ['Bienvenue', 'Les notions', 'Votre premier projet', 'Lien avec Claude', 'C\'est prêt'];

/** Guide de premier lancement : sautable, relançable depuis la barre latérale et les réglages. */
export function Onboarding({ open, onClose, onCreate }: { open: boolean; onClose: () => void; onCreate: () => void }) {
  const [step, setStep] = useState(0);
  const [importing, setImporting] = useState(false);
  useEffect(() => { if (open) setStep(0); }, [open]);
  const last = step === STEPS.length - 1;

  return (
    <>
      <Modal open={open && !importing} onClose={onClose} title={`Guide de démarrage · ${step + 1} sur ${STEPS.length} · ${STEPS[step]}`} width={680}
        footer={<>
          <button className="btn btn-ghost mr-auto" onClick={onClose}>{last ? 'Fermer' : 'Passer le guide'}</button>
          {step > 0 && <button className="btn" onClick={() => setStep(step - 1)}>Retour</button>}
          {!last && <button className="btn btn-primary" onClick={() => setStep(step + 1)}>Suivant</button>}
          {last && <button className="btn btn-primary" onClick={onClose}>Commencer</button>}
        </>}>
        <div className="flex gap-1 mb-4" aria-hidden>
          {STEPS.map((_, i) => <span key={i} className={`h-[3px] flex-1 rounded-full ${i <= step ? 'bg-brand' : 'bg-line'}`} />)}
        </div>
        {step === 0 && <Welcome />}
        {step === 1 && <Notions />}
        {step === 2 && <FirstProject onCreate={() => { onClose(); onCreate(); }} onImport={() => setImporting(true)} />}
        {step === 3 && <ClaudeLink />}
        {step === 4 && <Done />}
      </Modal>
      <ImportDialog open={importing} onClose={() => setImporting(false)} />
    </>
  );
}

const P = ({ children }: { children: React.ReactNode }) => <p className="text-[13.5px] text-text-2 leading-relaxed mb-3">{children}</p>;

function Welcome() {
  return (
    <div>
      <h2 className="text-[20px] font-semibold tracking-[-0.015em] mb-2">Bienvenue dans Project Hub</h2>
      <P>Quand un projet avance pendant des semaines avec Claude, il devient difficile de savoir ce qui marche vraiment, ce qui reste à faire et ce qui bloque. Project Hub répond à ces questions, sans que vous ayez à lire le code.</P>
      <ul className="text-[13.5px] text-text-2 space-y-1.5 list-disc pl-5 mb-3">
        <li>Où en est réellement chaque projet ?</li>
        <li>Qu'est-ce qui est codé, testé, validé par vous ?</li>
        <li>Quels sont les problèmes connus et les prochaines étapes ?</li>
        <li>Le projet est-il vraiment prêt à être publié ?</li>
      </ul>
      <P>Tout reste sur votre ordinateur. Ce guide dure environ deux minutes ; vous pouvez le passer et le rouvrir quand vous voulez avec « Guide de démarrage » dans la barre latérale.</P>
    </div>
  );
}

function Notions() {
  return (
    <div>
      <P>Sept mots à connaître. Vous les retrouverez dans les onglets de chaque projet.</P>
      <dl className="border border-line rounded-md divide-y divide-line">
        {NOTIONS.map(([t, d]) => (
          <div key={t} className="grid grid-cols-[120px_1fr] gap-3 px-3.5 py-2.5 max-[600px]:grid-cols-1 max-[600px]:gap-0.5">
            <dt className="font-medium text-[13.5px]">{t}</dt>
            <dd className="text-[13px] text-text-2 leading-relaxed">{d}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function FirstProject({ onCreate, onImport }: { onCreate: () => void; onImport: () => void }) {
  const { data: projects } = useQuery<any[]>('/projects');
  return (
    <div>
      <P>Deux façons de commencer.</P>
      <div className="grid grid-cols-2 gap-3 max-[600px]:grid-cols-1">
        <div className="border border-line rounded-md p-3.5 flex flex-col">
          <div className="font-medium text-[13.5px] mb-1">Un projet neuf ou à décrire vous-même</div>
          <p className="text-[13px] text-text-2 mb-3 flex-1">Donnez un nom et une phrase d'objectif. Vous ajoutez le reste au fil de l'eau.</p>
          <button className="btn btn-primary self-start" onClick={onCreate}>Créer un projet</button>
        </div>
        <div className="border border-line rounded-md p-3.5 flex flex-col">
          <div className="font-medium text-[13.5px] mb-1">Un projet déjà commencé</div>
          <p className="text-[13px] text-text-2 mb-3 flex-1">Claude lit le dossier, prépare le plan et la liste des fonctionnalités. Vous relisez et acceptez dans « Propositions ». Il faut d'abord avoir installé le lien avec Claude (étape suivante).</p>
          <button className="btn self-start" onClick={onImport}>Importer un projet existant</button>
        </div>
      </div>
      {!!projects?.length && <p className="text-[13px] text-ok mt-3">Vous avez déjà {projects.length > 1 ? `${projects.length} projets` : 'un projet'} : vous pouvez passer à la suite.</p>}
    </div>
  );
}

function ClaudeLink() {
  const { data: s } = useQuery<any>('/skill');
  const { data: settings } = useQuery<any>('/settings');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const toast = useToast();
  const origin = (settings?.api ?? 'http://127.0.0.1:4317/api/ai').replace(/\/api\/ai$/, '');
  const snippet = `## Suivi du projet (Project Hub)
Ce projet est suivi dans Project Hub (application locale, ${origin}).
- Utiliser le skill « project-hub » : en début de session, lire le contexte (ph.py context --start) ; en fin de session, une seule synchronisation (ph.py sync --end).
- Ne jamais marquer une fonctionnalité « validée » à ma place : « testée » exige une preuve réellement observée.
- Si Project Hub est arrêté, travailler normalement : rien n'est perdu.`;

  async function install() {
    setBusy(true);
    try { await api.post('/skill/install', { mode: 'auto' }); toast('Lien avec Claude installé'); invalidate(); }
    catch (e: any) { toast(e.message, 'bad'); } finally { setBusy(false); }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(snippet); setCopied(true); toast('Texte copié'); setTimeout(() => setCopied(false), 2000); }
    catch { toast('Copie impossible : sélectionnez le texte à la main', 'bad'); }
  }

  return (
    <div>
      <P>Claude Code peut tenir vos projets à jour tout seul : il lit l'état au début d'une session et déclare ce qu'il a vraiment fait à la fin. Il parle à Project Hub par une petite « API » locale, protégée par un <b>jeton</b> (un mot de passe sur votre ordinateur). Vous n'avez rien à copier : le jeton est créé automatiquement et lu par Claude lui-même.</P>
      <div className="border border-line rounded-md p-3.5 mb-4">
        <div className="flex items-center gap-3 flex-wrap">
          <span className="font-medium text-[13.5px]">1. Installer le lien (skill)</span>
          {s && <Status tone={s.installed ? 'ok' : 'muted'}>{s.installed ? 'Installé' : 'Non installé'}</Status>}
          <span className="flex-1" />
          {s && !s.installed && <button className="btn btn-primary btn-sm" disabled={busy || !s.claude_dir_exists} onClick={install}>Installer</button>}
        </div>
        {s && !s.claude_dir_exists && <p className="text-[12.5px] text-warn mt-1.5">Claude Code ne semble pas installé sur cet ordinateur (dossier {s.claude_dir} introuvable).</p>}
        <p className="text-[12.5px] text-text-3 mt-1.5">Adresse de l'API : <span className="num">{settings?.api ?? '…'}</span> · jeton : <span className="num break-all">{settings?.token_path ?? '…'}</span> (jamais affiché). Détails dans « Données et intégration ».</p>
      </div>
      <div className="border border-line rounded-md p-3.5">
        <div className="flex items-center gap-3 mb-2">
          <span className="font-medium text-[13.5px]">2. Dans chaque projet suivi (facultatif mais conseillé)</span>
          <span className="flex-1" />
          <button className="btn btn-sm" onClick={copy}>{copied ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />}Copier</button>
        </div>
        <p className="text-[12.5px] text-text-2 mb-2">Ajoutez ce texte à la fin du fichier <span className="num">CLAUDE.md</span> du projet (créez-le s'il n'existe pas). Claude le lira à chaque session.</p>
        <pre className="text-[12px] whitespace-pre-wrap bg-sunken border border-line rounded-md p-3 text-text-2">{snippet}</pre>
      </div>
    </div>
  );
}

function Done() {
  return (
    <div>
      <h2 className="text-[20px] font-semibold tracking-[-0.015em] mb-2">Vous êtes prêt</h2>
      <P>Quelques gestes utiles pour la suite :</P>
      <dl className="grid grid-cols-[90px_1fr] gap-y-2 text-[13.5px] mb-3">
        <dt><span className="kbd">N</span></dt><dd className="text-text-2">Nouveau projet</dd>
        <dt><span className="kbd">D</span></dt><dd className="text-text-2">Déposer une idée (demande), depuis n'importe où</dd>
        <dt><span className="kbd">G</span></dt><dd className="text-text-2">Retour à la vue d'ensemble</dd>
        <dt><span className="kbd">A</span></dt><dd className="text-text-2">Ouvrir l'assistant (facultatif, demande une clé Google)</dd>
      </dl>
      <P>Vos données sont sauvegardées chaque jour ; vous pouvez aussi sauvegarder, restaurer ou exporter dans <b>Données et intégration</b>. Project Hub est en version Beta : si quelque chose vous surprend, notez-le, c'est exactement ce qu'on cherche à corriger.</P>
    </div>
  );
}
