import { useState } from 'react';
import { Modal, Field, useToast } from './ui';

/** Import assisté : l'utilisateur donne le dossier, Claude Code analyse et soumet une proposition. */
export function ImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [path, setPath] = useState('');
  const toast = useToast();
  const prompt = `Analyse le projet situé dans « ${path || '<chemin du projet>'} » et prépare son import dans Project Hub : lis C:\\Users\\PC\\Documents\\project-hub\\CLAUDE.md (section « Importer un projet existant ») puis soumets une proposition d'import. Marque tout ce qui est incertain comme « À vérifier ».`;
  return (
    <Modal open={open} onClose={onClose} title="Importer un projet existant" width={600}
      footer={<>
        <button className="btn" onClick={onClose}>Fermer</button>
        <button className="btn btn-primary" disabled={!path.trim()} onClick={async () => { await navigator.clipboard.writeText(prompt); toast('Instruction copiée : collez-la dans Claude Code'); }}>Copier l'instruction pour Claude</button>
      </>}>
      <ol className="text-[13.5px] text-text-2 space-y-1.5 mb-4 list-decimal pl-5">
        <li>Indiquez le dossier du projet.</li>
        <li>Copiez l'instruction et collez-la dans Claude Code.</li>
        <li>Claude analyse le code (structure, technologies, fonctionnalités, tests, problèmes apparents) et envoie une proposition.</li>
        <li>Vérifiez-la dans <b>Propositions</b>, puis importez ou refusez.</li>
      </ol>
      <Field label="Dossier du projet"><input className="input num !text-[12.5px]" value={path} onChange={(e) => setPath(e.target.value)} placeholder="C:\Users\…\mon-projet" autoFocus /></Field>
      <div className="label">Instruction</div>
      <pre className="text-[12.5px] whitespace-pre-wrap bg-sunken border border-line rounded-md p-3 text-text-2">{prompt}</pre>
    </Modal>
  );
}
