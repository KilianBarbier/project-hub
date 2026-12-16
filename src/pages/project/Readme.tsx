import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { useQuery } from '../../lib/hooks';
import { ErrorState, Skeleton, Empty, useToast } from '../../components/ui';

/* README du projet, lu depuis GitHub. Project Hub reste en lecture seule sur GitHub :
   l'éditeur sert à préparer le texte ; l'enregistrement se fait sur GitHub (bouton dédié). */

/** Rendu sûr ; les chemins relatifs (images, liens) pointent vers le dépôt GitHub. */
function render(md: string, r: any) {
  const doc = new DOMParser().parseFromString(DOMPurify.sanitize(marked.parse(md, { async: false, gfm: true }) as string), 'text/html');
  const abs = (u: string, base: string) => (!u || /^([a-z]+:|#|\/\/)/i.test(u) ? u : new URL(u.replace(/^\//, ''), new URL(base, location.origin)).href);
  doc.querySelectorAll('img[src]').forEach((e) => e.setAttribute('src', abs(e.getAttribute('src')!, r.raw_base)));
  doc.querySelectorAll('source[srcset]').forEach((e) => e.setAttribute('srcset', abs(e.getAttribute('srcset')!, r.raw_base)));
  doc.querySelectorAll('a[href]').forEach((e) => { e.setAttribute('href', abs(e.getAttribute('href')!, r.blob_base)); if (!e.getAttribute('href')!.startsWith('#')) { e.setAttribute('target', '_blank'); e.setAttribute('rel', 'noreferrer'); } });
  return doc.body.innerHTML;
}

export function Readme({ pid }: { pid: number }) {
  const { data, error, reload } = useQuery<any>(`/projects/${pid}/readme`);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <Skeleton rows={8} />;
  if (!data.connected) return <Empty title="GitHub n'est pas connecté" action={<Link className="btn" to="/settings">Données et intégration</Link>}>Le README est lu depuis le dépôt GitHub du projet.</Empty>;
  if (!data.readmes.length) return <Empty title="Aucun dépôt GitHub lié" action={<Link className="btn" to={`/p/${pid}/github`}>Lier un dépôt</Link>}>Liez le dépôt du projet pour afficher son README ici.</Empty>;
  return <div className="space-y-12">{data.readmes.map((r: any) => <ReadmeDoc key={r.repo} r={r} multi={data.readmes.length > 1} />)}</div>;
}

function ReadmeDoc({ r, multi }: { r: any; multi: boolean }) {
  const [mode, setMode] = useState<'read' | 'edit'>('read');
  const [text, setText] = useState(r.content ?? '');
  useEffect(() => setText(r.content ?? ''), [r.content]);
  const html = useMemo(() => render(mode === 'read' ? (r.content ?? '') : text, r), [mode, text, r.content]);
  const dirty = text !== (r.content ?? '');
  const toast = useToast();

  async function copyAndOpen() {
    try { await navigator.clipboard.writeText(text); toast('Texte copié : collez-le dans l\'éditeur GitHub puis validez'); }
    catch { toast('Copie impossible : sélectionnez le texte à la main', 'bad'); }
    window.open(r.edit_url, '_blank', 'noopener');
  }

  return (
    <section>
      <div className="flex items-center justify-between gap-4 mb-4 flex-wrap">
        <div className="text-[13px] text-text-3 min-w-0 truncate">
          {multi && <span className="text-text font-semibold mr-2">{r.repo}</span>}
          {r.path && <a href={r.html_url} target="_blank" rel="noreferrer" className="hover:text-text">{r.repo}/{r.path} ↗</a>}
        </div>
        {!r.error && (
          <div className="flex items-center gap-2">
            <div className="flex p-0.5 rounded-lg bg-sunken border border-line text-[13px]">
              {(['read', 'edit'] as const).map((m) => (
                <button key={m} onClick={() => setMode(m)}
                  className={`px-3 py-1 rounded-md ${mode === m ? 'bg-text text-bg font-semibold' : 'text-text-2 hover:text-text'}`}>
                  {m === 'read' ? 'Lecture' : 'Éditeur'}
                </button>
              ))}
            </div>
            {mode === 'edit' && <>
              {dirty && <button className="btn btn-sm" onClick={() => setText(r.content ?? '')}>Annuler</button>}
              <button className="btn btn-primary btn-sm" onClick={copyAndOpen} title="Copie le texte et ouvre l'éditeur de GitHub">Enregistrer sur GitHub ↗</button>
            </>}
          </div>
        )}
      </div>

      {r.error ? <p className="text-[14px] text-text-3">{r.error}</p>
        : mode === 'read' ? <article className="md-body max-w-[820px]" dangerouslySetInnerHTML={{ __html: html }} />
        : (
          <>
            <p className="text-[12.5px] text-text-3 mb-3">Project Hub n'écrit jamais sur GitHub : vos modifications restent ici jusqu'à ce que vous les enregistriez sur GitHub.</p>
            <div className="grid grid-cols-2 gap-6 max-[1100px]:grid-cols-1">
              <textarea value={text} onChange={(e) => setText(e.target.value)} spellCheck={false}
                className="textarea !font-mono !text-[13px] !leading-[1.6] min-h-[560px] resize-y" aria-label="Source du README" />
              <article className="md-body border border-line rounded-lg p-5 overflow-auto max-h-[720px]" dangerouslySetInnerHTML={{ __html: html }} />
            </div>
          </>
        )}
    </section>
  );
}
