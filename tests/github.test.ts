// Intégration GitHub : serveur Project Hub réel + faux GitHub local (aucun appel au vrai GitHub).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync, ChildProcess } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import express from 'express';
import type { Server } from 'node:http';

const PORT = 4395, GH_PORT = 4396;
const BASE = `http://127.0.0.1:${PORT}/api`;
const GOOD = 'github_pat_TESTTOKEN_0123456789abcdefABCDEF';
const GOOD2 = 'github_pat_RENEWED_0123456789abcdefABCDEF';
let tokens = new Set([GOOD]);
let expiry = '2099-01-01 00:00:00 UTC';
const gone = new Set<string>();
const root = mkdtempSync(path.join(tmpdir(), 'ph-gh-'));
const dataDir = path.join(root, 'data');
const LOCAL = path.join(root, 'clone');
let srv: ChildProcess | null = null, fake: Server, TOKEN = '';

/* ── Faux GitHub ── */
const hits = { methods: new Set<string>(), notModified: 0, total: 0 };
const now = Date.now();
const d = (days: number) => new Date(now - days * 864e5).toISOString();
const R = 'kb/demo';
const commits = Array.from({ length: 6 }, (_, i) => ({ sha: `${i}`.repeat(7) + 'abcdef0123456789abcdef0123456789a'.slice(0, 33), html_url: `https://github.com/${R}/commit/${i}`, commit: { message: `Commit ${i}\n\ndétail`, author: { name: 'Kilian', date: d(i) }, committer: { date: d(i) } }, author: { login: 'kb' } }));
const fakeApp = express();
fakeApp.use((req, res, next) => {
  hits.methods.add(req.method); hits.total++;
  if (![...tokens].some((t) => req.headers.authorization === `Bearer ${t}`)) return res.status(401).json({ message: 'Bad credentials' });
  res.setHeader('github-authentication-token-expiration', expiry);
  if ([...gone].some((g) => req.path.startsWith(`/repos/${g}`))) return res.status(404).json({ message: 'Not Found' });
  if (req.path === '/repos/kb/limited/issues' || req.path === '/repos/kb/limited/pulls') return res.status(403).json({ message: 'Resource not accessible by personal access token' });
  res.setHeader('x-ratelimit-remaining', '4990'); res.setHeader('x-ratelimit-reset', String(Math.floor(now / 1000) + 3600));
  const etag = `"${req.path}"`;
  if (req.path !== '/user' && req.headers['if-none-match'] === etag) { hits.notModified++; return res.status(304).end(); }
  res.setHeader('etag', etag); next();
});
fakeApp.get('/user', (_q, s) => { s.setHeader('x-oauth-scopes', ''); s.json({ login: 'kb', name: 'K B' }); });
fakeApp.get('/user/repos', (_q, s) => s.json([
  { full_name: R, name: 'demo', owner: { login: 'kb' }, default_branch: 'main', private: true, description: 'Démo', pushed_at: d(0), html_url: `https://github.com/${R}`, archived: false },
  { full_name: 'kb/limited', name: 'limited', owner: { login: 'kb' }, default_branch: 'dev', private: false, description: '', pushed_at: d(3), html_url: 'u', archived: false },
  { full_name: 'org/autre', name: 'autre', owner: { login: 'org' }, default_branch: 'main', private: false, description: 'Jamais associé', pushed_at: d(9), html_url: 'u', archived: true },
]));
for (const p of ['', '/branches', '/commits', '/tags', '/releases', '/actions/runs']) fakeApp.get(`/repos/kb/limited${p}`, (q, s) => {
  if (p === '') return s.json({ full_name: 'kb/limited', html_url: 'u', default_branch: 'dev', private: false });
  if (p === '/branches') return s.json([{ name: 'dev', commit: { sha: commits[0].sha }, protected: false }]);
  if (p === '/commits') return s.json(commits.slice(0, 2));
  if (p === '/actions/runs') return s.json({ workflow_runs: [] });
  s.json([]);
});
fakeApp.get('/repos/kb/limited/commits/:sha', (_q, s) => s.json(commits[0]));
fakeApp.get(`/repos/${R}`, (_q, s) => s.json({ full_name: R, html_url: `https://github.com/${R}`, default_branch: 'main', private: true, description: 'Démo' }));
fakeApp.get(`/repos/${R}/branches`, (_q, s) => s.json([{ name: 'main', commit: { sha: commits[0].sha }, protected: true }, { name: 'feat/x', commit: { sha: commits[1].sha }, protected: false }]));
fakeApp.get(`/repos/${R}/commits`, (_q, s) => s.json(commits));
fakeApp.get(`/repos/${R}/commits/:sha`, (q, s) => s.json(commits.find((c) => c.sha === q.params.sha) ?? commits[0]));
fakeApp.get(`/repos/${R}/tags`, (_q, s) => s.json([{ name: 'v1.0.0', commit: { sha: commits[2].sha } }]));
fakeApp.get(`/repos/${R}/releases`, (_q, s) => s.json([{ tag_name: 'v1.0.0', name: 'Première', draft: false, prerelease: false, published_at: d(2), html_url: 'u' }]));
fakeApp.get(`/repos/${R}/pulls`, (_q, s) => s.json([
  { number: 7, title: 'Ajoute X', state: 'open', merged_at: null, draft: false, head: { ref: 'feat/x' }, base: { ref: 'main' }, user: { login: 'kb' }, updated_at: d(0), html_url: 'u7' },
  { number: 5, title: 'Ajoute Y', state: 'closed', merged_at: d(1), draft: false, head: { ref: 'feat/y' }, base: { ref: 'main' }, user: { login: 'kb' }, updated_at: d(1), html_url: 'u5' },
]));
fakeApp.get(`/repos/${R}/issues`, (_q, s) => s.json([
  { number: 3, title: 'Crash au démarrage', state: 'closed', labels: [{ name: 'bug' }], user: { login: 'kb' }, updated_at: d(1), closed_at: d(1), html_url: 'u3' },
  { number: 4, title: 'Lenteur', state: 'open', labels: [], user: { login: 'kb' }, updated_at: d(0), closed_at: null, html_url: 'u4' },
  { number: 7, title: 'Ajoute X', state: 'open', pull_request: {}, labels: [], user: { login: 'kb' }, updated_at: d(0), html_url: 'u7' },
]));
fakeApp.get(`/repos/${R}/actions/runs`, (_q, s) => s.json({ workflow_runs: [{ name: 'CI', status: 'completed', conclusion: 'failure', head_branch: 'main', head_sha: commits[0].sha, created_at: d(0), html_url: 'r' }] }));

const call = async (m: string, u: string, b?: unknown, auth = false) => {
  const r = await fetch(BASE + u, { method: m, body: b === undefined ? undefined : JSON.stringify(b), headers: { 'content-type': 'application/json', ...(auth ? { authorization: `Bearer ${TOKEN}` } : {}) } });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const ai = (m: string, u: string, b?: unknown) => call(m, '/ai' + u, b, true);
async function start() {
  srv = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], { env: { ...process.env, PH_DATA_DIR: dataDir, PH_PORT: String(PORT), PH_GITHUB_API: `http://127.0.0.1:${GH_PORT}`, PH_GITHUB_SYNC_MINUTES: '0' }, stdio: 'pipe' });
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/dashboard'); return; } catch { await new Promise((r) => setTimeout(r, 200)); } }
}
async function stop() { if (!srv) return; const done = new Promise((r) => srv!.once('exit', r)); srv.kill(); await done; srv = null; }

before(async () => {
  fake = await new Promise<Server>((r) => { const s = fakeApp.listen(GH_PORT, '127.0.0.1', () => r(s)); });
  mkdirSync(LOCAL, { recursive: true });
  const g = (...a: string[]) => execFileSync('git', ['-C', LOCAL, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { stdio: 'ignore' });
  g('init', '-q', '-b', 'main'); writeFileSync(path.join(LOCAL, 'a.txt'), '1'); g('add', '.'); g('commit', '-qm', 'init');
  g('remote', 'add', 'origin', `https://github.com/${R}.git`);
  writeFileSync(path.join(LOCAL, 'a.txt'), '2'); // modification locale non commitée
  await start();
  TOKEN = readFileSync(path.join(dataDir, 'token.txt'), 'utf8').trim();
});
after(async () => { await stop(); fake?.close(); try { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Windows */ } });

let pid = 0, rid = 0, task = 0, bug = 0, loc = 0;

test('sans compte : rien ne casse, le contexte reste sans GitHub', async () => {
  pid = (await call('POST', '/projects', { name: 'Démo', path: LOCAL })).body.id;
  assert.equal((await call('GET', '/github/account')).body.connected, false);
  const g = await call('GET', `/projects/${pid}/github`);
  assert.equal(g.status, 200);
  assert.deepEqual(g.body.repos, []);
  assert.equal((await ai('GET', `/context/${pid}`)).body.github, undefined);
  assert.equal((await call('POST', `/projects/${pid}/github/repos`, { full_name: R })).status, 409);
});

test('jeton refusé : aucun compte enregistré', async () => {
  const r = await call('POST', '/github/account', { token: 'github_pat_MAUVAIS_0123456789abcdef' });
  assert.equal(r.status, 401);
  assert.equal((await call('GET', '/github/account')).body.connected, false);
});

test('connexion : jeton chiffré, jamais renvoyé, journalisé ni exporté', async () => {
  const r = await call('POST', '/github/account', { token: GOOD });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.login, 'kb');
  assert.ok(!JSON.stringify(r.body).includes(GOOD.slice(12, 30)));
  assert.equal(r.body.token_enc, undefined);
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(path.join(dataDir, 'project-hub.db'), { readOnly: true });
  const raw = JSON.stringify(db.prepare('SELECT * FROM github_account').all()) + JSON.stringify(db.prepare('SELECT * FROM activity').all());
  db.close();
  assert.ok(!raw.includes(GOOD.slice(12, 30)), 'jeton absent en clair de la base');
  const exp = await fetch(BASE + '/backups/export.json').then((x) => x.text());
  assert.ok(!exp.includes('github_account') && !exp.includes(GOOD.slice(12, 30)));
});

test('dépôts accessibles, association multi-emplacements et synchronisation', async () => {
  const list = (await call('GET', '/github/repos')).body;
  assert.equal(list[0].full_name, R);
  loc = (await call('GET', `/projects/${pid}/locations`)).body[0].id;
  assert.equal((await call('POST', `/projects/${pid}/github/repos`, { full_name: R, location_ids: [999] })).status, 400);
  const add = await call('POST', `/projects/${pid}/github/repos`, { full_name: R, location_ids: [loc] });
  assert.equal(add.status, 201, JSON.stringify(add.body));
  rid = add.body.id;
  const data = add.body.data;
  assert.equal(add.body.default_branch, 'main');
  assert.equal(data.commits.length, 6);
  assert.equal(data.commits[0].message, 'Commit 0');
  assert.equal(data.branches_total, 2);
  assert.equal(data.issues.length, 2, 'les PR sont exclues des issues');
  assert.equal(data.pulls.find((p: any) => p.number === 5).merged, true);
  assert.equal(data.releases[0].tag, 'v1.0.0');
  assert.equal(data.runs[0].conclusion, 'failure');
  assert.equal((await call('POST', `/projects/${pid}/github/repos`, { full_name: R })).status, 409);
});

test('resynchronisation : requêtes conditionnelles (304, quota épargné)', async () => {
  const before304 = hits.notModified;
  const r = await call('POST', `/github/repos/${rid}/sync`);
  assert.equal(r.status, 200);
  assert.ok(hits.notModified - before304 >= 8, `304 reçus : ${hits.notModified - before304}`);
  assert.equal(r.body.data.commits.length, 6);
});

test('liens roadmap : jamais de changement de statut, signaux à vérifier', async () => {
  task = (await call('POST', `/projects/${pid}/tasks`, { title: 'Implémenter Y' })).body.id;
  bug = (await call('POST', `/projects/${pid}/issues`, { title: 'Crash', kind: 'bug' })).body.id;
  assert.equal((await call('POST', `/projects/${pid}/github/links`, { repo_id: rid, entity: 'task', entity_id: task, kind: 'issue', ref: 3 })).status, 400);
  assert.equal((await call('POST', `/projects/${pid}/github/links`, { repo_id: rid, entity: 'task', entity_id: task, kind: 'commit', ref: 'zzz' })).status, 400);
  const l = await call('POST', `/projects/${pid}/github/links`, { repo_id: rid, entity: 'task', entity_id: task, kind: 'pull', ref: 5 });
  assert.equal(l.status, 201, JSON.stringify(l.body));
  await call('POST', `/projects/${pid}/github/links`, { repo_id: rid, entity: 'issue', entity_id: bug, kind: 'issue', ref: '#3' });
  const c = await call('POST', `/projects/${pid}/github/links`, { repo_id: rid, entity: 'task', entity_id: task, kind: 'commit', ref: commits[1].sha.slice(0, 7) });
  assert.equal(c.body.ref, commits[1].sha, 'SHA complété depuis la synchro');
  const t = (await call('GET', `/projects/${pid}/tasks`)).body.find((x: any) => x.id === task);
  assert.equal(t.status, 'todo', 'statut inchangé malgré la PR fusionnée');
  const g = (await call('GET', `/projects/${pid}/github`)).body;
  assert.equal(g.links.find((x: any) => x.kind === 'pull').github_state, 'merged');
  const txt = g.signals.map((s: any) => s.text).join('\n');
  assert.match(txt, /PR #5 est fusionnée — peut-être terminée/);
  assert.match(txt, /issue GitHub #3 est fermée/);
  assert.match(txt, /workflow « CI » en échec/);
  assert.match(txt, /non commitée/, 'modifications locales prises en compte');
});

test('Claude : contexte GitHub compact, lien autorisé, retrait refusé, statuts protégés', async () => {
  const ctx = (await ai('GET', `/context/${pid}`)).body.github;
  assert.equal(ctx.repos[0].full_name, R);
  assert.equal(ctx.repos[0].recent_commits.length, 6);
  assert.ok(ctx.repos[0].open_prs[0].startsWith('#7'));
  assert.ok(ctx.repos[0].open_issues.some((x: string) => x.startsWith('#4')));
  assert.ok(ctx.signals.length >= 3);
  assert.deepEqual(ctx.repos[0].location_ids, [loc]);
  assert.deepEqual((await ai('GET', '/projects')).body.find((p: any) => p.id === pid).repos, [R]);
  const ok = await ai('POST', '/sync', { project_id: pid, ops: [{ op: 'create', type: 'github_link', data: { repo_id: rid, entity: 'issue', entity_id: bug, kind: 'commit', ref: commits[0].sha } }] });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal((await ai('POST', '/sync', { project_id: pid, ops: [{ op: 'update', type: 'github_link', id: 1, data: {} }] })).status, 403);
  // Une PR fusionnée n'est pas une preuve : passer en « validated » exige toujours une vérification.
  const f = (await call('POST', `/projects/${pid}/features`, { name: 'Y' })).body.id;
  assert.equal((await ai('POST', '/sync', { project_id: pid, ops: [{ op: 'update', type: 'feature', id: f, data: { status: 'validated' } }] })).status, 403);
  assert.equal((await ai('POST', `/projects/${pid}/github/sync`)).status, 200);
});

test('retrait d’un dépôt : données du projet et liens conservés', async () => {
  await call('POST', `/github/repos/${rid}/remove`);
  const g = (await call('GET', `/projects/${pid}/github`)).body;
  assert.equal(g.repos.length, 0);
  assert.ok(g.links.length >= 3);
  assert.ok((await call('GET', `/projects/${pid}/tasks`)).body.some((x: any) => x.id === task));
  assert.equal((await ai('GET', `/context/${pid}`)).body.github, undefined);
  const back = await call('POST', `/projects/${pid}/github/repos`, { full_name: R });
  assert.equal(back.body.id, rid, 'ré-association : même dépôt rétabli');
});

test('persistance après redémarrage : jeton déchiffré, synchro fonctionnelle', async () => {
  await stop(); await start();
  assert.equal((await call('GET', '/github/account')).body.connected, true);
  assert.equal((await call('POST', `/github/repos/${rid}/sync`)).status, 200);
});

test('déconnexion : dépôts et liens conservés', async () => {
  assert.equal((await call('DELETE', '/github/account')).body.connected, false);
  const g = (await call('GET', `/projects/${pid}/github`)).body;
  assert.equal(g.repos.length, 1);
  assert.ok(g.links.length >= 3);
  assert.equal((await call('POST', `/github/repos/${rid}/sync`)).status, 409);
});

test('lecture seule : GitHub n’a reçu que des GET', () => {
  assert.deepEqual([...hits.methods], ['GET']);
});

/* ── Parcours « All repositories » : choix explicite, accès, expiration, renouvellement ── */
test('dépôts accessibles : propriétaire, nom, branche, déjà associés, rien associé d’office', async () => {
  assert.equal((await call('POST', '/github/account', { token: GOOD })).status, 200);
  const p2 = (await call('POST', '/projects', { name: 'Second' })).body.id;
  const list = (await call('GET', `/github/repos?project=${pid}`)).body;
  assert.equal(list.length, 3);
  const demo = list.find((r: any) => r.full_name === R);
  assert.deepEqual([demo.owner, demo.name, demo.default_branch, demo.associated], ['kb', 'demo', 'main', true]);
  assert.equal(list.find((r: any) => r.full_name === 'org/autre').associated, false);
  assert.equal((await call('GET', `/projects/${p2}/github`)).body.repos.length, 0, 'aucune association automatique');
  // Plusieurs dépôts sur un projet, le même dépôt sur deux projets.
  assert.equal((await call('POST', `/projects/${pid}/github/repos`, { full_name: 'kb/limited' })).status, 201);
  assert.equal((await call('POST', `/projects/${p2}/github/repos`, { full_name: R })).status, 201);
  assert.equal((await call('GET', `/projects/${pid}/github`)).body.repos.length, 2);
});

test('permissions insuffisantes : synchro partielle, signalée, le reste conservé', async () => {
  const g = (await call('GET', `/projects/${pid}/github`)).body;
  const lim = g.repos.find((r: any) => r.full_name === 'kb/limited');
  assert.equal(lim.access, 'partial');
  assert.deepEqual(lim.missing.sort(), ['Issues', 'Pull requests']);
  assert.equal(lim.data.commits.length, 2);
  assert.ok(g.signals.some((x: any) => /permissions en lecture manquantes/.test(x.text)));
});

test('dépôt devenu inaccessible : signalé, données précédentes et liens conservés', async () => {
  gone.add('kb/limited');
  const r = (await call('POST', `/projects/${pid}/github/sync`)).body.find((x: any) => x.full_name === 'kb/limited');
  assert.equal(r.access, 'not_found');
  assert.match(r.sync_error, /plus couvert par le jeton/);
  assert.equal(r.data.commits.length, 2, 'dernières données gardées');
  gone.delete('kb/limited');
});

test('expiration : date mémorisée, alerte 7 jours, jeton expiré détecté', async () => {
  expiry = new Date(Date.now() + 3 * 864e5).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  await call('POST', `/github/repos/${rid}/sync`);
  let a = (await call('GET', '/github/account')).body;
  assert.equal(a.expires_soon, true);
  assert.ok(a.days_left <= 3);
  tokens = new Set([GOOD2]); // GitHub ne reconnaît plus l'ancien jeton
  expiry = '2026-01-01 00:00:00 UTC';
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(path.join(dataDir, 'project-hub.db'));
  db.prepare("UPDATE github_account SET token_expires_at='2026-01-01T00:00:00.000Z'").run(); db.close();
  const s = await call('POST', `/github/repos/${rid}/sync`);
  assert.equal(s.status, 401);
  assert.match(s.body.error, /expiré/);
  a = (await call('GET', '/github/account')).body;
  assert.equal(a.status, 'expired');
  assert.equal((await call('GET', `/projects/${pid}/github`)).body.repos.length, 2, 'associations conservées');
});

test('renouvellement : nouveau jeton, mêmes associations, accès revérifiés', async () => {
  expiry = '2099-06-01 00:00:00 UTC';
  const r = await call('POST', '/github/account', { token: GOOD2 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.renewed, true);
  assert.equal(r.body.status, 'ok');
  assert.equal(r.body.token_expires_at.slice(0, 10), '2099-06-01');
  await new Promise((x) => setTimeout(x, 800));
  const g = (await call('GET', `/projects/${pid}/github`)).body;
  assert.equal(g.repos.find((x: any) => x.id === rid).access, 'ok');
  assert.equal(g.repos.length, 2);
});

test('toujours en lecture seule après ce parcours', () => {
  assert.deepEqual([...hits.methods], ['GET']);
});
