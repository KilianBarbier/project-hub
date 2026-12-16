// Intégration GitHub — LECTURE SEULE.
// - Le client n'envoie que des requêtes GET : aucune écriture possible sur GitHub (pas de push, branche, PR, issue).
//   Une future action d'écriture devra passer par une proposition validée par l'utilisateur (voir proposals dans ai.ts).
// - Le jeton est chiffré au repos (secret.ts), gardé en mémoire déchiffré, jamais renvoyé ni journalisé.
// - Requêtes conditionnelles (ETag) : une réponse 304 ne consomme pas le quota GitHub.
// - L'activité GitHub ne modifie JAMAIS un statut Project Hub : elle produit des liens et des signaux à vérifier.
import { Router } from 'express';
import { z } from 'zod';
import { all, get, run, log, tx } from './db.ts';
import { wrap, id, parse, HttpError, notFound } from './http.ts';
import { encrypt, decrypt } from './secret.ts';
import { listLocations, checkLocation } from './locations.ts';

const API = (process.env.PH_GITHUB_API ?? 'https://api.github.com').replace(/\/$/, '');
const AUTO_MIN = Number(process.env.PH_GITHUB_SYNC_MINUTES ?? 15);

/* ── Compte et jeton ── */
let tokenCache: string | null = null;
let lastExpiry: string | null | undefined; // en-tête github-authentication-token-expiration de la dernière réponse
const rate = { remaining: null as number | null, reset: null as number | null };

function account() { return get('SELECT id, login, name, auth_kind, token_hint, scopes, status, connected_at, checked_at, token_expires_at, token_enc FROM github_account WHERE id=1'); }
const parseExpiry = (h: string) => { const t = Date.parse(h.replace(' UTC', 'Z').replace(/ ([+-]\d{2})(\d{2})$/, '$1:$2').replace(' ', 'T')); return Number.isNaN(t) ? null : new Date(t).toISOString(); };
function token(): string {
  if (tokenCache) return tokenCache;
  const a = account();
  if (!a) throw new HttpError(409, 'Aucun compte GitHub connecté.');
  try { tokenCache = decrypt(a.token_enc); } catch { throw new HttpError(409, 'Le jeton GitHub enregistré ne peut pas être déchiffré (autre session Windows ?). Reconnectez le compte.'); }
  return tokenCache;
}
export function accountOut() {
  const a = account();
  if (!a) return { connected: false, rate };
  const { token_enc, ...pub } = a;
  const scopes = a.scopes ? a.scopes.split(',').map((x: string) => x.trim()).filter(Boolean) : null;
  const daysLeft = a.token_expires_at ? Math.floor((Date.parse(a.token_expires_at) - Date.now()) / 864e5) : null;
  const status = daysLeft !== null && daysLeft < 0 ? 'expired' : a.status;
  return { connected: true, ...pub, status, days_left: daysLeft, expires_soon: daysLeft !== null && daysLeft >= 0 && daysLeft <= 7,
    scopes, write_capable: !!scopes?.some((s: string) => ['repo', 'public_repo', 'write:org', 'workflow'].includes(s)), rate };
}

class GhError extends HttpError {}

/** GET GitHub avec cache ETag. Seule méthode réseau du module : lecture seule par construction. */
async function gh(pathAndQuery: string, { tok, cache = true }: { tok?: string; cache?: boolean } = {}): Promise<any> {
  const url = API + pathAndQuery;
  const cached = cache ? get('SELECT etag, body FROM gh_cache WHERE url=?', url) : undefined;
  const headers: Record<string, string> = {
    accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'project-hub-local',
    authorization: `Bearer ${tok ?? token()}`,
  };
  if (cached?.etag) headers['if-none-match'] = cached.etag;
  if (rate.remaining !== null && rate.remaining < 50 && rate.reset && Date.now() < rate.reset * 1000) {
    throw new GhError(429, `Limite d'appels GitHub presque atteinte : reprise vers ${new Date(rate.reset * 1000).toLocaleTimeString('fr-FR')}.`);
  }
  let r: Response;
  try { r = await fetch(url, { headers, signal: AbortSignal.timeout(20000) }); }
  catch { throw new GhError(502, 'GitHub injoignable (connexion Internet ?)'); }
  const rem = r.headers.get('x-ratelimit-remaining'); if (rem !== null) rate.remaining = Number(rem);
  const rst = r.headers.get('x-ratelimit-reset'); if (rst !== null) rate.reset = Number(rst);
  const exp = r.headers.get('github-authentication-token-expiration');
  if (r.status !== 401) lastExpiry = exp ? parseExpiry(exp) : null;
  if (!tok && exp && (r.ok || r.status === 304)) run('UPDATE github_account SET token_expires_at=? WHERE id=1 AND (token_expires_at IS NULL OR token_expires_at<>?)', parseExpiry(exp), parseExpiry(exp));
  const wrapBody = (body: any) => ({ __scopes: r.headers.get('x-oauth-scopes'), ...(Array.isArray(body) ? { __list: body } : body) });
  if (r.status === 304 && cached) return wrapBody(JSON.parse(cached.body));
  if (r.status === 401) {
    const a = tok ? null : account();
    const expired = !!a?.token_expires_at && Date.parse(a.token_expires_at) < Date.now();
    if (a) { run("UPDATE github_account SET status=?, checked_at=datetime('now') WHERE id=1", expired ? 'expired' : 'invalid'); tokenCache = null; }
    throw new GhError(401, expired ? 'Le jeton GitHub a expiré. Renouvelez-le dans Données et intégration → GitHub.' : 'Jeton GitHub refusé (expiré ou révoqué). Renouvelez-le dans Données et intégration → GitHub.');
  }
  if (r.status === 403 && rate.remaining === 0) throw new GhError(429, 'Limite d\'appels GitHub atteinte. Réessayez plus tard.');
  if (r.status === 403 || r.status === 404) throw new GhError(r.status, r.status === 404 ? 'Introuvable ou non autorisé par le jeton' : 'Accès refusé par GitHub (permissions du jeton)');
  if (!r.ok) throw new GhError(502, `GitHub a répondu ${r.status}`);
  const body = await r.json();
  const etag = r.headers.get('etag');
  if (cache && etag) run('INSERT INTO gh_cache (url, etag, body, fetched_at) VALUES (?,?,?,datetime(\'now\')) ON CONFLICT(url) DO UPDATE SET etag=excluded.etag, body=excluded.body, fetched_at=excluded.fetched_at', url, etag, JSON.stringify(body));
  return wrapBody(body);
}
const list = (x: any): any[] => x.__list ?? (Array.isArray(x) ? x : []);

export async function connect(input: unknown) {
  const { token: tok } = parse(z.object({ token: z.string().trim().min(20, 'Jeton trop court').max(255).regex(/^[\w-]+$/, 'Format de jeton invalide') }), input);
  const me = await gh('/user', { tok, cache: false });
  const expires = lastExpiry ?? null;
  const prev = account();
  const enc = encrypt(tok);
  tx(() => {
    run('DELETE FROM github_account');
    run('INSERT INTO github_account (id, login, name, token_enc, token_hint, scopes, token_expires_at, checked_at) VALUES (1,?,?,?,?,?,?,datetime(\'now\'))',
      me.login, me.name ?? '', enc, tok.slice(0, tok.startsWith('github_pat_') ? 11 : 4) + '…' + tok.slice(-4), me.__scopes ?? null, expires);
    run('DELETE FROM gh_cache');
    log({ entity: 'github', action: prev ? 'renew' : 'connect', summary: prev
      ? `Jeton GitHub renouvelé : ${me.login}${prev.login !== me.login ? ` (compte précédent : ${prev.login})` : ''}${expires ? `, expire le ${expires.slice(0, 10)}` : ', sans expiration'}`
      : `Compte GitHub connecté : ${me.login}${expires ? `, jeton valable jusqu'au ${expires.slice(0, 10)}` : ''}` });
  });
  tokenCache = tok;
  // Après un renouvellement, revérifier l'accès à chaque dépôt associé (en arrière-plan).
  if (prev) void (async () => { for (const r of all('SELECT id FROM gh_repos WHERE removed_at IS NULL')) { try { await syncRepo(r.id); } catch { break; } } })();
  return { ...accountOut(), renewed: !!prev, previous_login: prev && prev.login !== me.login ? prev.login : null };
}

export function disconnect() {
  const a = account();
  if (!a) return accountOut();
  tx(() => {
    run('DELETE FROM github_account'); run('DELETE FROM gh_cache');
    log({ entity: 'github', action: 'disconnect', summary: `Compte GitHub déconnecté : ${a.login} (dépôts et liens conservés)` });
  });
  tokenCache = null;
  return accountOut();
}

/** Dépôts accessibles avec le jeton (tous, si le jeton couvre « All repositories »). `pid` : marque ceux déjà associés à ce projet. */
export async function accessibleRepos(pid?: number) {
  const out: any[] = [];
  for (let page = 1; page <= 10; page++) {
    const l = list(await gh(`/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member&page=${page}`));
    out.push(...l.map((r) => ({ full_name: r.full_name, owner: r.owner?.login ?? r.full_name.split('/')[0], name: r.name ?? r.full_name.split('/')[1],
      private: r.private, description: r.description ?? '', default_branch: r.default_branch ?? null, updated_at: r.pushed_at ?? r.updated_at, html_url: r.html_url, archived: !!r.archived })));
    if (l.length < 100) break;
  }
  if (pid) {
    const assoc = new Set(all('SELECT lower(full_name) n FROM gh_repos WHERE project_id=? AND removed_at IS NULL', pid).map((r) => r.n));
    for (const r of out) r.associated = assoc.has(r.full_name.toLowerCase());
  }
  return out;
}

/* ── Dépôts associés ── */
const RepoAdd = z.object({ full_name: z.string().regex(/^[\w.-]+\/[\w.-]+$/, 'Format attendu : propriétaire/dépôt'), location_ids: z.array(z.number().int().positive()).optional() });
const RepoUpdate = z.object({ location_ids: z.array(z.number().int().positive()) });

export function repoOut(r: any, full = false) {
  const data = r.data ? JSON.parse(r.data) : null;
  return { id: r.id, project_id: r.project_id, full_name: r.full_name, html_url: r.html_url, default_branch: r.default_branch, private: !!r.private, description: r.description,
    location_ids: JSON.parse(r.location_ids), synced_at: r.synced_at, sync_error: r.sync_error, access: r.access ?? 'unknown', missing: JSON.parse(r.missing ?? '[]'), added_at: r.added_at, removed_at: r.removed_at, ...(full ? { data } : {}) };
}
export function oneRepo(rid: number) { const r = get('SELECT * FROM gh_repos WHERE id=?', rid); if (!r) throw notFound('Dépôt'); return r; }
export const listRepos = (pid: number, includeRemoved = false, full = true) =>
  all(`SELECT * FROM gh_repos WHERE project_id=? ${includeRemoved ? '' : 'AND removed_at IS NULL'} ORDER BY id`, pid).map((r) => repoOut(r, full));

function checkLocs(pid: number, ids: number[]) {
  const valid = new Set(listLocations(pid).map((l) => l.id));
  const bad = ids.filter((x) => !valid.has(x));
  if (bad.length) throw new HttpError(400, `Emplacement(s) inconnu(s) pour ce projet : ${bad.join(', ')}`);
  return [...new Set(ids)];
}

export async function addRepo(pid: number, input: unknown, actor = 'user') {
  const d = parse(RepoAdd, input);
  const locs = checkLocs(pid, d.location_ids ?? []);
  const dup = get('SELECT * FROM gh_repos WHERE project_id=? AND lower(full_name)=lower(?)', pid, d.full_name);
  if (dup && !dup.removed_at) throw new HttpError(409, 'Ce dépôt est déjà associé au projet.');
  const info = await gh(`/repos/${d.full_name}`);
  let rid: number;
  if (dup) {
    run('UPDATE gh_repos SET removed_at=NULL, location_ids=? WHERE id=?', JSON.stringify(locs.length ? locs : JSON.parse(dup.location_ids)), dup.id);
    rid = dup.id;
    log({ project_id: pid, entity: 'github_repo', entity_id: rid, action: 'restore', actor, summary: `Dépôt GitHub de nouveau associé : ${info.full_name}` });
  } else {
    rid = Number(run('INSERT INTO gh_repos (project_id, full_name, html_url, default_branch, private, description, location_ids) VALUES (?,?,?,?,?,?,?)',
      pid, info.full_name, info.html_url, info.default_branch, info.private ? 1 : 0, info.description ?? '', JSON.stringify(locs)).lastInsertRowid);
    log({ project_id: pid, entity: 'github_repo', entity_id: rid, action: 'create', actor, summary: `Dépôt GitHub associé : ${info.full_name}` });
  }
  return syncRepo(rid);
}

export function updateRepo(rid: number, input: unknown, actor = 'user') {
  const r = oneRepo(rid);
  const d = parse(RepoUpdate, input);
  const locs = checkLocs(r.project_id, d.location_ids);
  run('UPDATE gh_repos SET location_ids=? WHERE id=?', JSON.stringify(locs), rid);
  const names = listLocations(r.project_id).filter((l) => locs.includes(l.id)).map((l) => l.name || l.path);
  log({ project_id: r.project_id, entity: 'github_repo', entity_id: rid, action: 'update', actor, summary: `${r.full_name} relié à : ${names.join(', ') || 'aucun emplacement'}` });
  return repoOut(oneRepo(rid), true);
}

export function removeRepo(rid: number, actor = 'user') {
  const r = oneRepo(rid);
  run("UPDATE gh_repos SET removed_at=datetime('now') WHERE id=?", rid);
  log({ project_id: r.project_id, entity: 'github_repo', entity_id: rid, action: 'remove', actor, summary: `Dépôt GitHub retiré du projet : ${r.full_name} (données du projet et liens conservés)` });
  return repoOut(oneRepo(rid));
}

/* ── Synchronisation ── */
const line1 = (s: string) => (s ?? '').split('\n')[0].slice(0, 200);

export async function syncRepo(rid: number) {
  const r = oneRepo(rid);
  const n = r.full_name;
  try {
    const info = await gh(`/repos/${n}`);
    const def = info.default_branch;
    // Contents (branches, commits) est indispensable ; le reste dépend des permissions du jeton : on garde ce qui est lisible.
    const missing = new Set<string>();
    const opt = async (p: string, perm: string) => { try { return await gh(p); } catch (e: any) { if (e.status === 403 || e.status === 404) { missing.add(perm); return null; } throw e; } };
    const [branchesRaw, commitsRaw, tagsRaw, releasesRaw, pullsRaw, issuesRaw, runsRaw] = await Promise.all([
      gh(`/repos/${n}/branches?per_page=100`), gh(`/repos/${n}/commits?sha=${encodeURIComponent(def)}&per_page=30`), opt(`/repos/${n}/tags?per_page=30`, 'Contents'),
      opt(`/repos/${n}/releases?per_page=10`, 'Contents'), opt(`/repos/${n}/pulls?state=all&sort=updated&direction=desc&per_page=30`, 'Pull requests'),
      opt(`/repos/${n}/issues?state=all&sort=updated&direction=desc&per_page=40`, 'Issues'), opt(`/repos/${n}/actions/runs?per_page=10`, 'Actions'),
    ]);
    const runs: any[] | null = runsRaw ? runsRaw.workflow_runs ?? [] : null;
    const branchList = list(branchesRaw);
    // Date du dernier commit des branches (15 max, requêtes conditionnelles : gratuites si rien n'a changé).
    const dated = await Promise.all(branchList.slice(0, 15).map(async (b) => {
      try { const c = await gh(`/repos/${n}/commits/${b.commit.sha}`); return { name: b.name, sha: b.commit.sha, protected: b.protected, date: c.commit?.committer?.date ?? null, author: c.commit?.author?.name ?? null }; }
      catch { return { name: b.name, sha: b.commit.sha, protected: b.protected, date: null, author: null }; }
    }));
    const data = {
      branches: [...dated, ...branchList.slice(15).map((b) => ({ name: b.name, sha: b.commit.sha, protected: b.protected, date: null, author: null }))]
        .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')),
      branches_total: branchList.length,
      commits: list(commitsRaw).map((c) => ({ sha: c.sha, message: line1(c.commit.message), author: c.commit.author?.name ?? c.author?.login ?? '', login: c.author?.login ?? null, date: c.commit.author?.date ?? c.commit.committer?.date, url: c.html_url })),
      tags: list(tagsRaw ?? []).map((t) => ({ name: t.name, sha: t.commit.sha })),
      releases: list(releasesRaw ?? []).map((x) => ({ tag: x.tag_name, name: x.name ?? x.tag_name, draft: x.draft, prerelease: x.prerelease, published_at: x.published_at, url: x.html_url })),
      pulls: list(pullsRaw ?? []).map((p) => ({ number: p.number, title: p.title, state: p.state, merged: !!p.merged_at, merged_at: p.merged_at, draft: !!p.draft, head: p.head?.ref, base: p.base?.ref, user: p.user?.login, updated_at: p.updated_at, url: p.html_url })),
      issues: list(issuesRaw ?? []).filter((i) => !i.pull_request).map((i) => ({ number: i.number, title: i.title, state: i.state, labels: (i.labels ?? []).map((l: any) => l.name ?? l), user: i.user?.login, updated_at: i.updated_at, closed_at: i.closed_at, url: i.html_url })),
      actions: runs === null ? 'unavailable' : 'ok',
      runs: (runs ?? []).map((w) => ({ name: w.name, status: w.status, conclusion: w.conclusion, branch: w.head_branch, sha: w.head_sha, created_at: w.created_at, url: w.html_url })),
    };
    run("UPDATE gh_repos SET full_name=?, html_url=?, default_branch=?, private=?, description=?, data=?, synced_at=datetime('now'), sync_error=NULL, access=?, missing=? WHERE id=?",
      info.full_name, info.html_url, def, info.private ? 1 : 0, info.description ?? '', JSON.stringify(data), missing.size ? 'partial' : 'ok', JSON.stringify([...missing]), rid);
  } catch (e: any) {
    if (!(e instanceof HttpError)) throw e;
    const access = e.status === 404 ? 'not_found' : e.status === 403 ? 'forbidden' : e.status === 401 ? 'token' : null;
    const msg = e.status === 404 ? 'Dépôt introuvable : supprimé, renommé, ou plus couvert par le jeton GitHub.'
      : e.status === 403 ? 'Accès refusé : le jeton n’a pas la permission Contents (lecture) sur ce dépôt.' : e.message;
    run(`UPDATE gh_repos SET sync_error=? ${access ? ', access=?' : ''} WHERE id=?`, ...(access ? [msg, access, rid] : [msg, rid]));
    if (e.status === 401 || e.status === 409) throw e;
  }
  // L'état local compte autant que GitHub : on rafraîchit aussi les emplacements reliés (Git en lecture seule).
  for (const lid of JSON.parse(oneRepo(rid).location_ids)) { try { checkLocation(lid, 'system'); } catch { /* emplacement retiré */ } }
  return repoOut(oneRepo(rid), true);
}

export async function syncProject(pid: number) {
  const out = [];
  for (const r of all('SELECT id FROM gh_repos WHERE project_id=? AND removed_at IS NULL', pid)) out.push(await syncRepo(r.id));
  return out;
}

/** Synchronisation automatique raisonnable : dépôts non synchronisés depuis AUTO_MIN minutes, un par un. */
let running = false;
export async function autoSync() {
  if (running || (accountOut() as any).status !== 'ok') return;
  if (rate.remaining !== null && rate.remaining < 500) return;
  running = true;
  try {
    const due = all(`SELECT id FROM gh_repos WHERE removed_at IS NULL AND (synced_at IS NULL OR synced_at < datetime('now', ?)) ORDER BY synced_at`, `-${AUTO_MIN} minutes`);
    for (const r of due) { try { await syncRepo(r.id); } catch { break; } }
  } finally { running = false; }
}
export function startAutoSync() {
  if (AUTO_MIN <= 0) return;
  setTimeout(() => void autoSync(), 20_000);
  setInterval(() => void autoSync(), 5 * 60_000).unref();
}

/* ── Liens GitHub ↔ roadmap (jamais de changement de statut automatique) ── */
const KINDS: Record<string, string[]> = {
  task: ['commit', 'pull', 'branch'],
  feature: ['branch', 'pull', 'commit'],
  issue: ['issue', 'pull', 'commit'],
  phase: ['release', 'tag'],
};
const TABLE: Record<string, string> = { task: 'tasks', feature: 'features', issue: 'issues', phase: 'phases' };
const KIND_LABEL: Record<string, string> = { commit: 'commit', pull: 'PR', branch: 'branche', issue: 'issue', release: 'release', tag: 'tag' };
export const LinkCreate = z.object({
  repo_id: z.number().int().positive(),
  entity: z.enum(['task', 'feature', 'issue', 'phase']),
  entity_id: z.number().int().positive(),
  kind: z.enum(['commit', 'pull', 'branch', 'issue', 'release', 'tag']),
  ref: z.union([z.string().trim().min(1).max(200), z.number().int().positive()]).transform(String),
});

function findRef(data: any, kind: string, ref: string) {
  if (!data) return null;
  const n = ref.replace(/^#/, '');
  switch (kind) {
    case 'commit': return data.commits.find((c: any) => c.sha.startsWith(ref.toLowerCase()));
    case 'pull': return data.pulls.find((p: any) => String(p.number) === n);
    case 'issue': return data.issues.find((i: any) => String(i.number) === n);
    case 'branch': return data.branches.find((b: any) => b.name === ref);
    case 'release': return data.releases.find((r: any) => r.tag === ref);
    case 'tag': return data.tags.find((t: any) => t.name === ref);
  }
}
const titleOf = (kind: string, x: any) => (!x ? '' : kind === 'commit' ? x.message : kind === 'branch' || kind === 'tag' ? x.name : kind === 'release' ? x.name : x.title);

export function createLink(pid: number, input: unknown, actor = 'user') {
  const d = parse(LinkCreate, input);
  if (!KINDS[d.entity].includes(d.kind)) throw new HttpError(400, `Un élément « ${d.entity} » se relie à : ${KINDS[d.entity].join(', ')}`);
  if (d.kind === 'commit' && !/^[0-9a-f]{7,40}$/i.test(d.ref)) throw new HttpError(400, 'Commit : SHA hexadécimal de 7 à 40 caractères attendu');
  const r = oneRepo(d.repo_id);
  if (r.project_id !== pid) throw new HttpError(400, 'Ce dépôt n\'est pas associé à ce projet');
  const ent = get(`SELECT * FROM ${TABLE[d.entity]} WHERE id=?`, d.entity_id);
  if (!ent || ent.project_id !== pid) throw notFound(`${d.entity} ${d.entity_id}`);
  const found = findRef(r.data ? JSON.parse(r.data) : null, d.kind, d.ref);
  const ref = d.kind === 'commit' && found ? found.sha : d.ref.replace(/^#/, '');
  const dup = get('SELECT id FROM gh_links WHERE entity=? AND entity_id=? AND repo_id=? AND kind=? AND ref=? AND removed_at IS NULL', d.entity, d.entity_id, d.repo_id, d.kind, ref);
  if (dup) return linkOut(get('SELECT * FROM gh_links WHERE id=?', dup.id));
  const lid = Number(run('INSERT INTO gh_links (project_id, repo_id, entity, entity_id, kind, ref, title, actor) VALUES (?,?,?,?,?,?,?,?)',
    pid, d.repo_id, d.entity, d.entity_id, d.kind, ref, titleOf(d.kind, found), actor).lastInsertRowid);
  const label = d.kind === 'commit' ? ref.slice(0, 7) : d.kind === 'pull' || d.kind === 'issue' ? `#${ref}` : ref;
  log({ project_id: pid, entity: d.entity, entity_id: d.entity_id, action: 'github_link', actor,
    summary: `« ${ent.title ?? ent.name} » relié à ${KIND_LABEL[d.kind]} ${label} (${r.full_name})${found ? '' : ' — non trouvé dans la dernière synchronisation'}` });
  return linkOut(get('SELECT * FROM gh_links WHERE id=?', lid));
}

export function removeLink(lid: number, actor = 'user') {
  const l = get('SELECT * FROM gh_links WHERE id=?', lid);
  if (!l) throw notFound('Lien');
  run("UPDATE gh_links SET removed_at=datetime('now') WHERE id=?", lid);
  log({ project_id: l.project_id, entity: l.entity, entity_id: l.entity_id, action: 'github_unlink', actor, summary: `Lien GitHub retiré : ${KIND_LABEL[l.kind]} ${l.ref}` });
  return { ok: true };
}

function linkOut(l: any) { return { id: l.id, repo_id: l.repo_id, entity: l.entity, entity_id: l.entity_id, kind: l.kind, ref: l.ref, title: l.title, actor: l.actor, created_at: l.created_at }; }

/** Liens enrichis de l'état actuel côté GitHub (PR fusionnée, issue fermée…). */
export function listLinks(pid: number) {
  const repos = new Map(all('SELECT * FROM gh_repos WHERE project_id=?', pid).map((r) => [r.id, { full_name: r.full_name, data: r.data ? JSON.parse(r.data) : null, removed: !!r.removed_at }]));
  return all('SELECT * FROM gh_links WHERE project_id=? AND removed_at IS NULL ORDER BY id', pid).map((l) => {
    const repo = repos.get(l.repo_id);
    const x = findRef(repo?.data, l.kind, l.ref);
    const state = !x ? null : l.kind === 'pull' ? (x.merged ? 'merged' : x.state) : l.kind === 'issue' ? x.state : l.kind === 'release' ? (x.draft ? 'draft' : 'published') : 'present';
    const ent = get(`SELECT ${l.entity === 'feature' || l.entity === 'phase' ? 'name' : 'title'} label, status FROM ${TABLE[l.entity]} WHERE id=?`, l.entity_id);
    return { ...linkOut(l), repo: repo?.full_name, url: x?.url ?? null, github_state: state, entity_label: ent?.label ?? '?', entity_status: ent?.status ?? null, title: l.title || titleOf(l.kind, x) };
  });
}

/* ── Signaux : divergences entre le code et Project Hub (à vérifier, jamais appliquées) ── */
export function githubSignals(pid: number) {
  const out: { level: 'info' | 'watch'; text: string }[] = [];
  const links = listLinks(pid);
  const DONE: Record<string, string[]> = { task: ['done'], feature: ['tested', 'validated'], issue: ['fixed', 'verified', 'closed'], phase: ['done'] };
  for (const l of links) {
    const done = DONE[l.entity]?.includes(l.entity_status ?? '');
    const what = `${l.entity === 'task' ? 'Tâche' : l.entity === 'feature' ? 'Fonctionnalité' : l.entity === 'issue' ? 'Problème' : 'Phase'} #${l.entity_id} « ${l.entity_label} »`;
    if (l.kind === 'pull' && l.github_state === 'merged' && !done) out.push({ level: 'info', text: `${what} : la PR #${l.ref} est fusionnée — peut-être terminée, à vérifier (fusion ≠ validation)` });
    if (l.kind === 'pull' && l.github_state === 'closed' && done) out.push({ level: 'watch', text: `${what} est marquée terminée mais la PR #${l.ref} a été fermée sans fusion` });
    if (l.kind === 'pull' && l.github_state === 'open' && l.entity === 'feature' && l.entity_status === 'validated') out.push({ level: 'watch', text: `${what} est validée alors que la PR #${l.ref} est encore ouverte` });
    if (l.kind === 'issue' && l.github_state === 'closed' && !done) out.push({ level: 'info', text: `${what} : l'issue GitHub #${l.ref} est fermée — à vérifier` });
    if (l.kind === 'issue' && l.github_state === 'open' && ['verified', 'closed'].includes(l.entity_status ?? '')) out.push({ level: 'watch', text: `${what} est clos mais l'issue GitHub #${l.ref} est encore ouverte` });
    if (l.kind === 'release' && l.github_state === 'published' && !done) out.push({ level: 'info', text: `${what} : la release ${l.ref} est publiée — phase peut-être terminée, à vérifier` });
    if (l.github_state === null && l.repo) out.push({ level: 'info', text: `${what} : ${KIND_LABEL[l.kind]} ${l.ref} introuvable dans la dernière synchronisation de ${l.repo}` });
  }
  const locs = new Map(listLocations(pid).map((l) => [l.id, l]));
  const tracked = Date.parse(String(get('SELECT created_at FROM projects WHERE id=?', pid)?.created_at ?? '').replace(' ', 'T') + 'Z') || 0;
  for (const r of listRepos(pid)) {
    if (r.sync_error) out.push({ level: 'watch', text: `${r.full_name} : ${r.sync_error}` });
    else if (r.missing.length) out.push({ level: 'info', text: `${r.full_name} : permissions en lecture manquantes (${r.missing.join(', ')}) — ces informations ne sont pas synchronisées` });
    const d = r.data;
    if (!d) continue;
    const lastRun = d.runs?.find((w: any) => w.branch === r.default_branch && w.status === 'completed');
    if (lastRun && ['failure', 'timed_out', 'startup_failure'].includes(lastRun.conclusion)) out.push({ level: 'watch', text: `${r.full_name} : dernier workflow « ${lastRun.name} » en échec sur ${r.default_branch}` });
    const remoteHead = d.commits?.[0]?.sha;
    for (const lid of r.location_ids) {
      const l: any = locs.get(lid);
      if (!l?.git || l.git.error) continue;
      const name = l.name || l.path;
      if (l.git.uncommitted || l.git.untracked) out.push({ level: 'info', text: `${name} : ${l.git.uncommitted} modification(s) non commitée(s), ${l.git.untracked} fichier(s) non suivi(s) — GitHub ne reflète pas tout l'état local` });
      if (remoteHead && l.git.head && !remoteHead.startsWith(l.git.head) && l.git.branch === r.default_branch) out.push({ level: 'info', text: `${name} : la branche locale ${l.git.branch} (${l.git.head.slice(0, 7)}) diffère de GitHub (${remoteHead.slice(0, 7)}) — en avance, en retard ou divergente` });
    }
    const linked = new Set(links.filter((x) => x.kind === 'commit').map((x) => x.ref));
    // Les commits antérieurs au suivi du projet (import) ne pouvaient pas être reliés à une tâche : on les ignore.
    const since = Math.max(Date.now() - 14 * 864e5, tracked);
    const recent = (d.commits ?? []).filter((c: any) => Date.parse(c.date) >= since && !linked.has(c.sha));
    if (recent.length >= 5) out.push({ level: 'info', text: `${r.full_name} : ${recent.length} commits des 14 derniers jours ne sont reliés à aucune tâche` });
  }
  return out;
}

/** Résumé compact pour Claude Code (vide si aucun dépôt : ne coûte rien en contexte). */
export function githubContext(pid: number) {
  const repos = listRepos(pid);
  if (!repos.length) return undefined;
  const a = account();
  return {
    connected: !!a && a.status === 'ok',
    repos: repos.map((r) => {
      const d = r.data ?? {};
      const lastRun = d.runs?.find((w: any) => w.branch === r.default_branch);
      return {
        id: r.id, full_name: r.full_name, default_branch: r.default_branch, location_ids: r.location_ids, synced_at: r.synced_at, ...(r.sync_error ? { sync_error: r.sync_error } : {}),
        recent_commits: (d.commits ?? []).slice(0, 8).map((c: any) => `${c.sha.slice(0, 7)} ${c.date?.slice(0, 10)} ${c.author}: ${c.message.slice(0, 100)}`),
        active_branches: (d.branches ?? []).filter((b: any) => b.name !== r.default_branch).slice(0, 8).map((b: any) => `${b.name}${b.date ? ' ' + b.date.slice(0, 10) : ''}`),
        open_prs: (d.pulls ?? []).filter((p: any) => p.state === 'open').slice(0, 8).map((p: any) => `#${p.number} ${p.title.slice(0, 90)} (${p.head}→${p.base}${p.draft ? ', brouillon' : ''})`),
        recently_merged: (d.pulls ?? []).filter((p: any) => p.merged).slice(0, 5).map((p: any) => `#${p.number} ${p.title.slice(0, 90)} ${p.merged_at?.slice(0, 10)}`),
        open_issues: (d.issues ?? []).filter((i: any) => i.state === 'open').slice(0, 8).map((i: any) => `#${i.number} ${i.title.slice(0, 90)}`),
        latest_release: d.releases?.find((x: any) => !x.draft)?.tag ?? null,
        ...(lastRun ? { ci: `${lastRun.name}: ${lastRun.conclusion ?? lastRun.status}` } : {}),
      };
    }),
    links: listLinks(pid).map((l) => `${l.entity}#${l.entity_id} ↔ ${l.kind} ${l.kind === 'commit' ? l.ref.slice(0, 7) : l.ref}${l.github_state ? ` (${l.github_state})` : ''}`),
    signals: githubSignals(pid).map((s) => s.text),
  };
}

/** README de chaque dépôt actif du projet, lu sur GitHub (lecture seule : rien n'est jamais écrit). */
export async function projectReadmes(pid: number) {
  if (!account()) return { connected: false, readmes: [] };
  const repos = all('SELECT * FROM gh_repos WHERE project_id=? AND removed_at IS NULL ORDER BY id', pid);
  const readmes = await Promise.all(repos.map(async (r) => {
    try {
      const x = await gh(`/repos/${r.full_name}/readme`);
      const content = Buffer.from(String(x.content ?? ''), (x.encoding ?? 'base64') as BufferEncoding).toString('utf8');
      const branch = r.default_branch || 'main';
      const dir = String(x.path).includes('/') ? String(x.path).replace(/[^/]*$/, '') : '';
      return { repo: r.full_name, path: x.path, html_url: x.html_url, raw_base: r.private ? `/api/projects/${pid}/readme/asset/${r.id}/${dir}` : `https://raw.githubusercontent.com/${r.full_name}/${branch}/${dir}`, blob_base: `https://github.com/${r.full_name}/blob/${branch}/${dir}`, edit_url: `https://github.com/${r.full_name}/edit/${encodeURIComponent(branch)}/${x.path}`, content };
    } catch (e: any) {
      return { repo: r.full_name, error: e.status === 404 ? 'Aucun README dans ce dépôt.' : e.message };
    }
  }));
  return { connected: true, readmes };
}

/* ── Routes (interface utilisateur) ── */
export const github = Router();
github.get('/github/account', wrap(() => accountOut()));
github.post('/github/account', wrap(async (req) => connect(req.body)));
github.delete('/github/account', wrap(() => disconnect()));
github.get('/github/repos', wrap(async (req) => accessibleRepos(req.query.project ? id(req.query.project) : undefined)));
github.get('/projects/:pid/github', wrap((req) => {
  const pid = id(req.params.pid);
  return { account: accountOut(), repos: listRepos(pid, req.query.removed === '1'), links: listLinks(pid), signals: githubSignals(pid) };
}));
const MIME: Record<string, string> = { svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon' };
/** Images d'un README de dépôt privé : lues sur GitHub (lecture seule), uniquement pour un dépôt lié au projet, uniquement des images. */
github.get('/projects/:pid/readme/asset/:rid/*file', wrap(async (req, res) => {
  const r = oneRepo(id(req.params.rid));
  if (r.project_id !== id(req.params.pid) || r.removed_at) throw notFound('Dépôt');
  const file = ([] as string[]).concat((req.params as any).file).join('/');
  const type = MIME[file.split('.').pop()?.toLowerCase() ?? ''];
  if (!type || file.split('/').includes('..')) throw new HttpError(400, 'Seules les images du dépôt sont servies');
  const x = await gh(`/repos/${r.full_name}/contents/${file.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(r.default_branch || 'main')}`, { cache: false });
  res.set('content-type', type).set('cache-control', 'private, max-age=600').set('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox")
    .send(Buffer.from(String(x.content ?? ''), 'base64'));
}));
github.get('/projects/:pid/readme', wrap(async (req) => projectReadmes(id(req.params.pid))));
github.post('/projects/:pid/github/repos', wrap(async (req, res) => { res.status(201); return addRepo(id(req.params.pid), req.body); }));
github.post('/projects/:pid/github/sync', wrap(async (req) => syncProject(id(req.params.pid))));
github.patch('/github/repos/:id', wrap((req) => updateRepo(id(req.params.id), req.body)));
github.post('/github/repos/:id/sync', wrap(async (req) => syncRepo(id(req.params.id))));
github.post('/github/repos/:id/remove', wrap((req) => removeRepo(id(req.params.id))));
github.post('/projects/:pid/github/links', wrap((req, res) => { res.status(201); return createLink(id(req.params.pid), req.body); }));
github.delete('/github/links/:id', wrap((req) => removeLink(id(req.params.id))));
github.get('/github/links', wrap((req) => {
  const e = String(req.query.entity ?? ''); const eid = Number(req.query.entity_id);
  const r = get(`SELECT project_id FROM ${TABLE[e] ?? 'x'} WHERE id=?`, eid);
  if (!TABLE[e] || !r) throw new HttpError(400, 'entity et entity_id requis');
  return listLinks(r.project_id).filter((l) => l.entity === e && l.entity_id === eid);
}));
