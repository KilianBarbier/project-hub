import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../../lib/api';
import { useQuery, invalidate } from '../../lib/hooks';
import { ago } from '../../lib/format';
import { Status, Pill, Empty, ErrorState, Skeleton, Modal, Field, useToast } from '../../components/ui';

type Tone = 'ok' | 'warn' | 'bad' | 'muted' | 'accent' | 'neutral';
const iso = (s?: string | null) => (s ? ago(s.replace('T', ' ').replace('Z', '').slice(0, 19)) : '—');
const sqlAgo = (s?: string | null) => (s ? ago(s) : 'jamais');
const short = (sha: string) => sha.slice(0, 7);
const ENTITY_LABEL: Record<string, string> = { task: 'Tâche', feature: 'Fonctionnalité', issue: 'Problème', phase: 'Phase' };
const KIND_LABEL: Record<string, string> = { commit: 'Commit', pull: 'PR', branch: 'Branche', issue: 'Issue', release: 'Release', tag: 'Tag' };
const STATE: Record<string, [string, Tone]> = { merged: ['fusionnée', 'accent'], open: ['ouverte', 'ok'], closed: ['fermée', 'muted'], published: ['publiée', 'ok'], draft: ['brouillon', 'muted'], present: ['présent', 'muted'] };
/** Ce qu'un élément GitHub peut relier dans Project Hub. */
const TARGETS: Record<string, string[]> = { commit: ['task', 'feature', 'issue'], pull: ['task', 'feature', 'issue'], branch: ['feature', 'task'], issue: ['issue'], release: ['phase'], tag: ['phase'] };

type LinkTarget = { repo_id: number; kind: string; ref: string; label: string };

export function GitHub({ pid }: { pid: number }) {
  const { data, error, reload } = useQuery<any>(`/projects/${pid}/github`);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [linking, setLinking] = useState<LinkTarget | null>(null);
  const [locEdit, setLocEdit] = useState<any | null>(null);
  const toast = useToast();
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <Skeleton />;
  const { account, repos, links, signals } = data;

  async function act(fn: () => Promise<unknown>, ok: string) {
    setBusy(true);
    try { await fn(); toast(ok); invalidate(); } catch (e: any) { toast(e.message, 'bad'); } finally { setBusy(false); }
  }

  if (!account.connected && !repos.length) {
    return (
      <div className="max-w-[1040px] border border-line rounded-md bg-surface">
        <Empty title="GitHub n'est pas connecté" action={<Link to="/settings" className="btn btn-primary">Connecter GitHub</Link>}>
          Connectez votre compte dans « Données et intégration » pour associer des dépôts à ce projet. L'accès est en lecture seule.
        </Empty>
      </div>
    );
  }

  return (
    <div className="max-w-[1100px] space-y-6">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <p className="text-[13px] text-text-2 max-w-[600px]">
          Lecture seule : Project Hub ne modifie jamais GitHub. Un commit ou une PR fusionnée ne change aucun statut ici : les correspondances détectées apparaissent comme points à vérifier.
        </p>
        <div className="flex gap-2">
          {repos.length > 0 && <button className="btn" disabled={busy || !account.connected} onClick={() => act(() => api.post(`/projects/${pid}/github/sync`), 'Dépôts synchronisés')}>{busy ? 'Synchronisation…' : 'Synchroniser'}</button>}
          <button className="btn btn-primary" disabled={!account.connected || account.status !== 'ok'} onClick={() => setAdding(true)}>Associer des dépôts</button>
        </div>
      </div>

      {!account.connected && <Notice tone="warn">Le compte GitHub est déconnecté : les données affichées datent de la dernière synchronisation. <Link to="/settings" className="underline">Reconnecter</Link></Notice>}
      {account.connected && account.status !== 'ok' && <Notice tone="bad">{account.status === 'expired' ? 'Le jeton GitHub a expiré' : 'GitHub refuse le jeton'} : synchronisation suspendue, données conservées. <Link to="/settings" className="underline">Renouveler le jeton</Link></Notice>}
      {account.connected && account.status === 'ok' && account.expires_soon && <Notice tone="warn">Le jeton GitHub expire bientôt. <Link to="/settings" className="underline">Le renouveler</Link></Notice>}

      {signals.length > 0 && (
        <section>
          <h2 className="section-title mb-2">À vérifier</h2>
          <ul className="border border-line rounded-md bg-surface divide-y divide-line">
            {signals.map((s: any, i: number) => (
              <li key={i} className="flex gap-2.5 px-4 py-2 text-[13px]">
                <span className="mt-[7px] size-1.5 rounded-full shrink-0" style={{ background: s.level === 'watch' ? 'var(--warn)' : 'var(--accent)' }} />
                <span>{s.text}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!repos.length ? (
        <div className="border border-line rounded-md bg-surface">
          <Empty title="Aucun dépôt associé" action={<button className="btn btn-primary" onClick={() => setAdding(true)}>Associer un dépôt</button>}>
            Un projet peut avoir plusieurs dépôts, chacun relié à un ou plusieurs emplacements locaux.
          </Empty>
        </div>
      ) : repos.map((r: any) => (
        <Repo key={r.id} r={r} pid={pid} busy={busy} onLink={setLinking} onLocations={() => setLocEdit(r)}
          onSync={() => act(() => api.post(`/github/repos/${r.id}/sync`), `${r.full_name} synchronisé`)}
          onRemove={() => act(() => api.post(`/github/repos/${r.id}/remove`), 'Dépôt retiré du projet')} />
      ))}

      {links.length > 0 && (
        <section>
          <h2 className="section-title mb-2">Liens avec la roadmap</h2>
          <ul className="border border-line rounded-md bg-surface divide-y divide-line">
            {links.map((l: any) => {
              const [st, tone] = l.github_state ? STATE[l.github_state] : ['introuvable', 'warn' as Tone];
              return (
                <li key={l.id} className="flex items-center gap-3 px-4 py-2 text-[13px]">
                  <span className="text-text-3 w-[100px] shrink-0">{ENTITY_LABEL[l.entity]}</span>
                  <span className="flex-1 min-w-0 truncate">{l.entity_label}</span>
                  <span className="text-text-3">↔</span>
                  <span className="flex-1 min-w-0 truncate">
                    <span className="num text-[12px]">{KIND_LABEL[l.kind]} {l.kind === 'commit' ? short(l.ref) : l.kind === 'pull' || l.kind === 'issue' ? `#${l.ref}` : l.ref}</span>
                    {l.title && <span className="text-text-2"> · {l.title}</span>}
                  </span>
                  <Status tone={tone}>{st}</Status>
                  <span className="text-[12px] text-text-3 w-[60px] text-right">{l.actor === 'claude' ? 'Claude' : 'Vous'}</span>
                  <button className="btn btn-sm btn-ghost" aria-label="Retirer le lien" onClick={() => act(() => api.del(`/github/links/${l.id}`), 'Lien retiré')}>Retirer</button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {adding && <AddRepo pid={pid} onClose={() => setAdding(false)} />}
      {linking && <LinkDialog pid={pid} target={linking} onClose={() => setLinking(null)} />}
      {locEdit && <RepoLocations pid={pid} repo={locEdit} onClose={() => setLocEdit(null)} />}
    </div>
  );
}

function Notice({ tone, children }: { tone: 'warn' | 'bad'; children: React.ReactNode }) {
  return <div className="px-4 py-2.5 rounded-md border border-line text-[13px]" style={{ background: `var(--${tone}-soft)` }}>{children}</div>;
}

function Repo({ r, pid, busy, onLink, onLocations, onSync, onRemove }: { r: any; pid: number; busy: boolean; onLink: (t: LinkTarget) => void; onLocations: () => void; onSync: () => void; onRemove: () => void }) {
  const { data: locs } = useQuery<any[]>(`/projects/${pid}/locations`);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const d = r.data;
  const linked = (locs ?? []).filter((l) => r.location_ids.includes(l.id));
  const lastRun = d?.runs?.find((w: any) => w.branch === r.default_branch);
  const runTone: Tone = !lastRun ? 'muted' : lastRun.status !== 'completed' ? 'accent' : lastRun.conclusion === 'success' ? 'ok' : ['failure', 'timed_out', 'startup_failure'].includes(lastRun.conclusion) ? 'bad' : 'muted';
  const L = (kind: string, ref: string, label: string) => (
    <button className="btn btn-sm btn-ghost opacity-0 group-hover:opacity-100 focus:opacity-100 shrink-0" onClick={() => onLink({ repo_id: r.id, kind, ref, label })}>Relier</button>
  );
  const openPrs = d?.pulls.filter((p: any) => p.state === 'open') ?? [];
  const openIssues = d?.issues.filter((i: any) => i.state === 'open') ?? [];
  const branches = d?.branches.filter((b: any) => b.name !== r.default_branch) ?? [];

  return (
    <section className="border border-line rounded-md bg-surface">
      <header className="flex items-start gap-3 px-4 py-3 border-b border-line flex-wrap">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <a href={r.html_url} target="_blank" rel="noreferrer" className="font-medium text-[14px] hover:underline">{r.full_name}</a>
            {r.private && <Pill>privé</Pill>}
            <span className="num text-[12px] text-text-3">branche principale : {r.default_branch}</span>
          </div>
          <div className="text-[12px] text-text-3 mt-1 flex flex-wrap gap-x-3 items-center">
            {r.access === 'not_found' || r.access === 'forbidden' ? <Status tone="bad">{r.access === 'not_found' ? 'Inaccessible' : 'Accès refusé'}</Status>
              : r.access === 'token' ? <Status tone="bad">Jeton à renouveler</Status>
              : r.access === 'partial' ? <Status tone="warn">Permissions incomplètes</Status> : null}
            {r.sync_error ? <span className="text-bad">{r.sync_error}</span> : <span>Synchronisé {sqlAgo(r.synced_at)}</span>}
            {!r.sync_error && r.missing?.length > 0 && <span className="text-warn">Lecture manquante : {r.missing.join(', ')}</span>}
            {lastRun && <span className="inline-flex items-center gap-1.5">CI : <Status tone={runTone}>{lastRun.name} · {lastRun.conclusion ?? lastRun.status}</Status></span>}
            {d?.actions === 'unavailable' && <span>GitHub Actions non accessible</span>}
            {r.sync_error && r.synced_at && <span>Données du {sqlAgo(r.synced_at)}</span>}
            <span>Emplacements : {linked.length ? linked.map((l) => l.name || l.path.split(/[\\/]/).pop()).join(', ') : 'aucun'}</span>
          </div>
        </div>
        <div className="flex gap-1 shrink-0">
          <button className="btn btn-sm btn-ghost" disabled={busy} onClick={onSync}>Synchroniser</button>
          <button className="btn btn-sm btn-ghost" onClick={onLocations}>Emplacements</button>
          {confirmRemove
            ? <span className="flex items-center gap-1 text-[12.5px]">Retirer ?<button className="btn btn-sm btn-danger" onClick={onRemove}>Oui</button><button className="btn btn-sm btn-ghost" onClick={() => setConfirmRemove(false)}>Non</button></span>
            : <button className="btn btn-sm btn-ghost" onClick={() => setConfirmRemove(true)}>Retirer</button>}
        </div>
      </header>
      {!d ? <p className="px-4 py-6 text-[13px] text-text-3">Pas encore synchronisé.</p> : (
        <div className="grid grid-cols-2 max-[1100px]:grid-cols-1 gap-px bg-line">
          <Block title="Derniers commits" sub={r.default_branch}>
            {d.commits.slice(0, 8).map((c: any) => (
              <Row key={c.sha}>
                <a href={c.url} target="_blank" rel="noreferrer" className="num text-[12px] text-text-3 hover:underline shrink-0">{short(c.sha)}</a>
                <span className="flex-1 min-w-0 truncate" title={c.message}>{c.message}</span>
                <span className="text-[12px] text-text-3 shrink-0">{c.author} · {iso(c.date)}</span>
                {L('commit', c.sha, `${short(c.sha)} ${c.message}`)}
              </Row>
            ))}
          </Block>
          <Block title="Pull requests ouvertes" count={openPrs.length}>
            {openPrs.slice(0, 8).map((p: any) => (
              <Row key={p.number}>
                <a href={p.url} target="_blank" rel="noreferrer" className="num text-[12px] text-text-3 hover:underline shrink-0">#{p.number}</a>
                <span className="flex-1 min-w-0 truncate">{p.title}</span>
                {p.draft && <Pill>brouillon</Pill>}
                <span className="num text-[11.5px] text-text-3 shrink-0 max-w-[140px] truncate">{p.head}</span>
                {L('pull', String(p.number), `#${p.number} ${p.title}`)}
              </Row>
            ))}
            {!openPrs.length && <None>Aucune PR ouverte.</None>}
            {d.pulls.some((p: any) => p.merged) && (
              <div className="px-4 pt-2 pb-1 text-[12px] text-text-3">Récemment fusionnées</div>
            )}
            {d.pulls.filter((p: any) => p.merged).slice(0, 3).map((p: any) => (
              <Row key={p.number}>
                <a href={p.url} target="_blank" rel="noreferrer" className="num text-[12px] text-text-3 hover:underline shrink-0">#{p.number}</a>
                <span className="flex-1 min-w-0 truncate text-text-2">{p.title}</span>
                <span className="text-[12px] text-text-3 shrink-0">{iso(p.merged_at)}</span>
                {L('pull', String(p.number), `#${p.number} ${p.title}`)}
              </Row>
            ))}
          </Block>
          <Block title="Branches actives" count={d.branches_total}>
            {branches.slice(0, 6).map((b: any) => (
              <Row key={b.name}>
                <span className="num text-[12.5px] flex-1 min-w-0 truncate">{b.name}</span>
                <span className="text-[12px] text-text-3 shrink-0">{b.date ? iso(b.date) : ''}</span>
                {L('branch', b.name, b.name)}
              </Row>
            ))}
            {!branches.length && <None>Seulement la branche principale.</None>}
          </Block>
          <Block title="Issues ouvertes" count={openIssues.length}>
            {openIssues.slice(0, 6).map((i: any) => (
              <Row key={i.number}>
                <a href={i.url} target="_blank" rel="noreferrer" className="num text-[12px] text-text-3 hover:underline shrink-0">#{i.number}</a>
                <span className="flex-1 min-w-0 truncate">{i.title}</span>
                {i.labels.slice(0, 2).map((l: string) => <Pill key={l}>{l}</Pill>)}
                {L('issue', String(i.number), `#${i.number} ${i.title}`)}
              </Row>
            ))}
            {!openIssues.length && <None>Aucune issue ouverte.</None>}
          </Block>
          <Block title="Releases" count={d.releases.length}>
            {d.releases.slice(0, 4).map((x: any) => (
              <Row key={x.tag}>
                <a href={x.url} target="_blank" rel="noreferrer" className="num text-[12.5px] hover:underline shrink-0">{x.tag}</a>
                <span className="flex-1 min-w-0 truncate text-text-2">{x.name !== x.tag ? x.name : ''}</span>
                {x.draft && <Pill>brouillon</Pill>}{x.prerelease && <Pill tone="warn">pré-version</Pill>}
                <span className="text-[12px] text-text-3 shrink-0">{iso(x.published_at)}</span>
                {L('release', x.tag, x.tag)}
              </Row>
            ))}
            {!d.releases.length && <None>{d.tags.length ? `Aucune release · ${d.tags.length} tag(s), dernier : ${d.tags[0].name}` : 'Aucune release ni tag.'}</None>}
          </Block>
          <div className="bg-surface" />
        </div>
      )}
    </section>
  );
}

function Block({ title, sub, count, children }: { title: string; sub?: string; count?: number; children: React.ReactNode }) {
  return (
    <div className="bg-surface py-2.5 min-w-0">
      <h3 className="px-4 pb-1.5 text-[12.5px] font-medium text-text-2">{title}{count !== undefined && <span className="text-text-3 font-normal"> · {count}</span>}{sub && <span className="num text-text-3 font-normal"> · {sub}</span>}</h3>
      <ul>{children}</ul>
    </div>
  );
}
const Row = ({ children }: { children: React.ReactNode }) => <li className="group flex items-center gap-2.5 px-4 h-[30px] text-[13px] hover:bg-hover">{children}</li>;
const None = ({ children }: { children: React.ReactNode }) => <li className="px-4 py-1.5 text-[12.5px] text-text-3">{children}</li>;

function AddRepo({ pid, onClose }: { pid: number; onClose: () => void }) {
  const { data: repos, error } = useQuery<any[]>(`/github/repos?project=${pid}`);
  const { data: locs } = useQuery<any[]>(`/projects/${pid}/locations`);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const toast = useToast();
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = (repos ?? []).filter((r) => (showArchived || !r.archived) && words.every((w) => `${r.full_name} ${r.description}`.toLowerCase().includes(w)));
  const toggle = (n: string) => setSel(sel.includes(n) ? sel.filter((x) => x !== n) : [...sel, n]);
  // Emplacements dont le Git local pointe vers le dépôt : proposés, jamais imposés (modifiables ensuite).
  const locsFor = (name: string) => (locs ?? []).filter((l) => l.git?.remote && l.git.remote.toLowerCase().replace(/\.git$/, '').endsWith('/' + name.toLowerCase())).map((l) => l.id);
  async function save() {
    setBusy(true); setErr(null);
    const failed: string[] = [];
    for (const n of sel) {
      try { await api.post(`/projects/${pid}/github/repos`, { full_name: n, location_ids: locsFor(n) }); }
      catch (e) { failed.push(`${n} : ${e instanceof ApiError ? e.message : String(e)}`); }
    }
    invalidate(); setBusy(false);
    if (failed.length) { setErr(failed.join('\n')); setSel(sel.filter((n) => failed.some((f) => f.startsWith(n + ' :')))); }
    else { toast(sel.length > 1 ? `${sel.length} dépôts associés` : 'Dépôt associé'); onClose(); }
  }
  return (
    <Modal open onClose={onClose} title="Associer des dépôts GitHub" width={680}
      footer={<><span className="mr-auto text-[12.5px] text-text-3">{sel.length ? `${sel.length} sélectionné(s)` : 'Cochez un ou plusieurs dépôts'}</span>
        <button className="btn" onClick={onClose}>Annuler</button>
        <button className="btn btn-primary" disabled={!sel.length || busy} onClick={save}>{busy ? 'Association…' : 'Associer'}</button></>}>
      {error ? <p className="text-[13px] text-bad">{error.message}</p> : !repos ? <Skeleton rows={5} /> : (
        <>
          <div className="flex gap-2 mb-2 items-center">
            <input className="input flex-1" placeholder="Rechercher par propriétaire, nom ou description…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
            <label className="flex items-center gap-1.5 text-[12.5px] text-text-2 shrink-0"><input type="checkbox" className="accent-[var(--accent)]" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />Archivés</label>
          </div>
          <p className="text-[12px] text-text-3 mb-2">{repos.length} dépôt(s) accessible(s) avec le jeton. Seuls ceux que vous cochez sont associés à ce projet.</p>
          <div className="border border-line-strong rounded-md max-h-[340px] overflow-y-auto divide-y divide-line">
            {shown.map((r) => (
              <label key={r.full_name} className={`flex items-center gap-2.5 px-3 py-2 text-[13px] ${r.associated ? 'opacity-60' : 'cursor-pointer hover:bg-hover'} ${sel.includes(r.full_name) ? 'bg-accent-soft' : ''}`}>
                <input type="checkbox" className="accent-[var(--accent)]" disabled={r.associated} checked={r.associated || sel.includes(r.full_name)} onChange={() => toggle(r.full_name)} />
                <span className="flex-1 min-w-0">
                  <span className="block truncate"><span className="text-text-2">{r.owner} / </span><span className="font-medium">{r.name}</span></span>
                  {r.description && <span className="block text-[12px] text-text-3 truncate">{r.description}</span>}
                </span>
                {r.default_branch && <span className="num text-[11.5px] text-text-3 shrink-0">{r.default_branch}</span>}
                {r.private && <Pill>privé</Pill>}{r.archived && <Pill tone="muted">archivé</Pill>}
                {r.associated ? <Pill tone="accent">déjà associé</Pill> : locsFor(r.full_name).length > 0 && <Pill tone="ok">dossier local reconnu</Pill>}
                <span className="text-[12px] text-text-3 shrink-0 w-[90px] text-right">{iso(r.updated_at)}</span>
              </label>
            ))}
            {!shown.length && <p className="px-3 py-4 text-[13px] text-text-3">{repos.length ? 'Aucun dépôt ne correspond à la recherche.' : 'Aucun dépôt accessible : vérifiez que le jeton couvre « All repositories ».'}</p>}
          </div>
          <p className="text-[12px] text-text-3 mt-2">Les dossiers locaux dont le Git pointe vers un dépôt sont reliés automatiquement ; modifiable ensuite via « Emplacements ».</p>
        </>
      )}
      {err && <div className="text-[13px] text-bad mt-2 whitespace-pre-wrap">{err}</div>}
    </Modal>
  );
}

function RepoLocations({ pid, repo, onClose }: { pid: number; repo: any; onClose: () => void }) {
  const { data: locs } = useQuery<any[]>(`/projects/${pid}/locations`);
  const [ids, setIds] = useState<number[]>(repo.location_ids);
  const toast = useToast();
  async function save() {
    try { await api.patch(`/github/repos/${repo.id}`, { location_ids: ids }); toast('Emplacements mis à jour'); invalidate(); onClose(); }
    catch (e: any) { toast(e.message, 'bad'); }
  }
  return (
    <Modal open onClose={onClose} title={`Emplacements de ${repo.full_name}`} width={560}
      footer={<><button className="btn" onClick={onClose}>Annuler</button><button className="btn btn-primary" onClick={save}>Enregistrer</button></>}>
      {!locs ? <Skeleton rows={3} /> : !locs.length ? <p className="text-[13px] text-text-3">Ce projet n'a aucun emplacement local.</p> : (
        <div className="border border-line-strong rounded-md divide-y divide-line">
          {locs.map((l) => (
            <label key={l.id} className="flex items-center gap-2 px-3 py-2 text-[13px] cursor-pointer hover:bg-hover">
              <input type="checkbox" className="accent-[var(--accent)]" checked={ids.includes(l.id)} onChange={(e) => setIds(e.target.checked ? [...ids, l.id] : ids.filter((x) => x !== l.id))} />
              <span className="flex-1 min-w-0 truncate">{l.name || l.path}</span>
              {l.git && !l.git.error && <span className="text-[12px] text-text-3">{l.git.branch} · {l.git.uncommitted} non commitée(s)</span>}
            </label>
          ))}
        </div>
      )}
    </Modal>
  );
}

function LinkDialog({ pid, target, onClose }: { pid: number; target: LinkTarget; onClose: () => void }) {
  const kinds = TARGETS[target.kind];
  const [entity, setEntity] = useState(kinds[0]);
  const { data: items } = useQuery<any[]>(`/projects/${pid}/${entity === 'issue' ? 'issues' : entity + 's'}`);
  const [eid, setEid] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const toast = useToast();
  async function save() {
    setErr(null);
    try { await api.post(`/projects/${pid}/github/links`, { repo_id: target.repo_id, entity, entity_id: eid, kind: target.kind, ref: target.ref }); toast('Lien créé'); invalidate(); onClose(); }
    catch (e: any) { setErr(e.message); }
  }
  return (
    <Modal open onClose={onClose} title="Relier à la roadmap" width={560}
      footer={<><button className="btn" onClick={onClose}>Annuler</button><button className="btn btn-primary" disabled={!eid} onClick={save}>Relier</button></>}>
      <p className="text-[13px] mb-3"><span className="text-text-3">{KIND_LABEL[target.kind]} :</span> <span className="num text-[12.5px]">{target.label}</span></p>
      {kinds.length > 1 && (
        <div className="flex gap-1 mb-3">
          {kinds.map((k) => <button key={k} className={`btn btn-sm ${entity === k ? 'btn-primary' : ''}`} onClick={() => { setEntity(k); setEid(null); }}>{ENTITY_LABEL[k]}</button>)}
        </div>
      )}
      <Field label={ENTITY_LABEL[entity]}>
        <select className="select" value={eid ?? ''} onChange={(e) => setEid(Number(e.target.value) || null)}>
          <option value="">Choisir…</option>
          {(items ?? []).map((x) => <option key={x.id} value={x.id}>{x.title ?? x.name}</option>)}
        </select>
      </Field>
      <p className="text-[12px] text-text-3">Le lien ne change aucun statut : il sert à retrouver quelles modifications du code correspondent à l'avancement.</p>
      {err && <div className="text-[13px] text-bad mt-2">{err}</div>}
    </Modal>
  );
}
