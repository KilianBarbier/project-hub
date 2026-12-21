import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eraser, SendHorizontal, X } from 'lucide-react';
import { api } from '../lib/api';
import { useQuery, invalidate } from '../lib/hooks';

type Action = { type: 'create_request' | 'analyze_request'; project_id: number; request_id: number; title: string };
type Msg = { role: 'user' | 'assistant'; text: string; actions?: Action[] };

/** Discussion avec l'assistant. Reste monté quand il est fermé, pour garder la conversation. */
export function AssistantPanel({ open, onClose, projectId, projects }: { open: boolean; onClose: () => void; projectId: number | null; projects: any[] }) {
  const { data: s } = useQuery<any>('/assistant');
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const shared: number[] = s?.projects ?? [];
  const ready = !!s?.configured && shared.length > 0;
  const sharedKey = shared.join(',');
  const seq = useRef(0);

  // Un projet retiré du partage ne doit pas repartir avec l'historique : la conversation recommence.
  const previous = useRef<string | null>(null);
  useEffect(() => {
    if (!s) return;
    if (previous.current !== null && previous.current !== sharedKey) reset();
    previous.current = sharedKey;
  }, [sharedKey, !!s]); // eslint-disable-line
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs, busy, open]);
  useEffect(() => { if (open && ready) box.current?.focus(); }, [open, ready]);

  function reset() { seq.current++; setMsgs([]); setErr(null); setBusy(false); }

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    const q = text.trim();
    if (!q || busy || !ready) return;
    const next: Msg[] = [...msgs, { role: 'user', text: q }];
    const n = ++seq.current;
    setMsgs(next); setText(''); setBusy(true); setErr(null);
    let history = next.slice(-20);
    while (history[0]?.role !== 'user') history = history.slice(1);
    try {
      const r = await api.post('/assistant/chat', { messages: history.map((m) => ({ role: m.role, text: m.text.slice(0, 12000) })), project_id: projectId });
      if (r.actions.length) invalidate();
      if (n === seq.current) setMsgs([...next, { role: 'assistant', text: r.text, actions: r.actions }]);
    } catch (e: any) {
      // La question revient dans la zone de saisie, prête à être renvoyée.
      if (n === seq.current) { setErr(e.message); setMsgs(msgs); setText(q); }
    } finally { if (n === seq.current) setBusy(false); }
  }

  if (!open) return null;
  const names = projects.filter((p) => shared.includes(p.id)).map((p) => p.name);
  return (
    <aside aria-label="Assistant" className="anim-in fixed right-0 top-0 bottom-0 z-40 w-[400px] max-w-full flex flex-col bg-surface border-l border-line shadow-[-16px_0_40px_-24px_rgba(0,0,0,.35)]"
      onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="h-[52px] shrink-0 px-4 flex items-center gap-2 border-b border-line">
        <span className="font-semibold text-[14px]">Assistant</span>
        {s?.configured && <span className="text-[12px] text-text-3 truncate">{s.model}</span>}
        <span className="flex-1" />
        {msgs.length > 0 && <button className="btn btn-sm btn-ghost !px-1.5" onClick={reset} aria-label="Nouvelle conversation" title="Nouvelle conversation"><Eraser size={15} /></button>}
        <button className="btn btn-sm btn-ghost !px-1.5" onClick={onClose} aria-label="Fermer" title="Fermer"><X size={16} /></button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-3 text-[13.5px]" aria-live="polite">
        {s && !ready && (
          <div className="border border-line rounded-md p-3 text-text-2">
            {!s.configured ? 'L’assistant a besoin d’une clé Gemini gratuite.' : 'Aucun projet n’est partagé avec l’assistant.'}{' '}
            <Link className="underline text-text" to="/settings" onClick={onClose}>Ouvrir les réglages</Link>
          </div>
        )}
        {ready && !msgs.length && (
          <p className="text-text-2">Posez une question sur vos projets, ou demandez d’enregistrer une demande. Exemples : « Où en est-on ? », « Note qu’il faudrait un export PDF et analyse-le ».</p>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={m.role === 'user' ? 'flex justify-end' : ''}>
            <div className={m.role === 'user' ? 'max-w-[85%] rounded-md bg-sunken border border-line px-3 py-2 whitespace-pre-wrap break-words' : 'whitespace-pre-wrap break-words'}>
              {m.text}
              {m.actions?.map((a, j) => (
                <Link key={j} to={`/p/${a.project_id}/requests`} className="mt-2 block rounded-md border border-line px-3 py-2 text-[12.5px] hover:bg-hover">
                  <span className="text-text-3">{a.type === 'create_request' ? 'Demande créée' : 'Analyse déposée, à valider'} · #{a.request_id}</span>
                  <span className="block">{a.title}</span>
                </Link>
              ))}
            </div>
          </div>
        ))}
        {busy && <p className="text-text-3">Recherche dans le hub…</p>}
        {err && <p role="alert" className="rounded-md px-3 py-2 text-[12.5px] bg-bad-soft">{err}</p>}
        <div ref={end} />
      </div>

      <form onSubmit={send} className="shrink-0 border-t border-line p-3">
        <div className="flex gap-2 items-end">
          <textarea ref={box} className="textarea flex-1 resize-none" rows={3} value={text} disabled={!ready} aria-label="Votre message"
            placeholder={ready ? 'Votre message…' : 'Assistant non configuré'} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
          <button className="btn btn-primary !px-2.5" disabled={!ready || busy || !text.trim()} aria-label="Envoyer" title="Envoyer (Entrée)"><SendHorizontal size={16} /></button>
        </div>
        {ready && <p className="text-[11.5px] text-text-3 mt-1.5">Envoyé à {s.provider_label} : votre message et ce qu’il lit dans {names.join(', ') || 'les projets cochés'}. Il ne valide rien.</p>}
      </form>
    </aside>
  );
}
