// Emplacements multiples : serveur réel, base et dossiers temporaires.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync, ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, statSync, rmSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const PORT = 4397;
const BASE = `http://127.0.0.1:${PORT}/api`;
const root = mkdtempSync(path.join(tmpdir(), 'ph-loc-'));
const dataDir = path.join(root, 'data');
const A = path.join(root, 'proj-a');      // dépôt Git
const B = path.join(root, 'proj-b');      // copie divergente
let srv: ChildProcess | null = null;
let TOKEN = '';

const call = async (m: string, u: string, b?: unknown, auth = false) => {
  const r = await fetch(BASE + u, { method: m, body: b === undefined ? undefined : JSON.stringify(b), headers: { 'content-type': 'application/json', ...(auth ? { authorization: `Bearer ${TOKEN}` } : {}) } });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const ai = (m: string, u: string, b?: unknown) => call(m, '/ai' + u, b, true);

/** Empreinte de toute l'arborescence (y compris .git) pour prouver l'absence de modification. */
function treeHash(dir: string): string {
  const h = createHash('sha256');
  const visit = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true }).sort((x, y) => x.name.localeCompare(y.name))) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) visit(p);
      else { const st = statSync(p); h.update(`${path.relative(dir, p)}|${st.size}|${st.mtimeMs}|`); h.update(readFileSync(p)); }
    }
  };
  visit(dir);
  return h.digest('hex');
}

async function start() {
  srv = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], { env: { ...process.env, PH_DATA_DIR: dataDir, PH_PORT: String(PORT) }, stdio: 'pipe' });
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/dashboard'); return; } catch { await new Promise((r) => setTimeout(r, 200)); } }
}
async function stop() {
  if (!srv) return;
  const done = new Promise((r) => srv!.once('exit', r)); srv.kill(); await done; srv = null;
}

let hashA = '', hashB = '';
before(async () => {
  mkdirSync(path.join(A, 'src'), { recursive: true });
  writeFileSync(path.join(A, 'src', 'main.rs'), 'fn main() {}\n');
  writeFileSync(path.join(A, 'README.md'), '# Démo v1\n');
  writeFileSync(path.join(A, 'commun.txt'), 'identique\n');
  const g = (...a: string[]) => execFileSync('git', ['-C', A, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { stdio: 'ignore' });
  g('init', '-q'); g('add', '.'); g('commit', '-qm', 'init');
  writeFileSync(path.join(A, 'README.md'), '# Démo v2\n'); // modification non commitée
  mkdirSync(path.join(B, 'src'), { recursive: true });
  writeFileSync(path.join(B, 'src', 'main.rs'), 'fn main() { println!("autre"); }\n');
  writeFileSync(path.join(B, 'commun.txt'), 'identique\n');
  writeFileSync(path.join(B, 'seulement-b.dat'), 'x');
  hashA = treeHash(A); hashB = treeHash(B);
  await start();
  TOKEN = readFileSync(path.join(dataDir, 'token.txt'), 'utf8').trim();
});
after(async () => { await stop(); try { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* verrou Windows */ } });

let pid = 0, la = 0, lb = 0;

test('compatibilité : un projet avec un seul chemin obtient un emplacement non identifié', async () => {
  const p = await call('POST', '/projects', { name: 'Ancien', path: A });
  const locs = (await call('GET', `/projects/${p.body.id}/locations`)).body;
  assert.equal(locs.length, 1);
  assert.equal(locs[0].role_state, 'unidentified');
  assert.deepEqual(locs[0].roles, []);
});

test('projet avec plusieurs emplacements et plusieurs rôles', async () => {
  pid = (await call('POST', '/projects', { name: 'Multi' })).body.id;
  const a = await call('POST', `/projects/${pid}/locations`, { path: A, name: 'Code', roles: ['source principale', 'Benchmarks'] });
  assert.equal(a.status, 201, JSON.stringify(a.body));
  la = a.body.id;
  assert.deepEqual(a.body.roles, ['source principale', 'benchmarks']);
  assert.equal(a.body.role_state, 'confirmed');
  assert.equal(a.body.has_git, true);
  assert.equal(a.body.git.commits, 1);
  assert.equal(a.body.git.uncommitted, 1);
  const b = await call('POST', `/projects/${pid}/locations`, { path: B });
  lb = b.body.id;
  assert.equal(b.body.role_state, 'unidentified');
  assert.equal((await call('POST', `/projects/${pid}/locations`, { path: A + path.sep })).status, 409, 'doublon refusé');
  assert.equal((await call('POST', `/projects/${pid}/locations`, { path: 'relatif/x' })).status, 400);
});

test('Claude propose, ne confirme pas ; l’utilisateur confirme et modifie', async () => {
  const deny = await ai('POST', '/sync', { project_id: pid, ops: [{ op: 'update', type: 'location', id: lb, data: { roles: ['sauvegarde'] } }] });
  assert.equal(deny.status, 403);
  const prop = await ai('POST', '/sync', { project_id: pid, ops: [{ op: 'update', type: 'location', id: lb, data: { proposed_roles: ['copie de travail', 'staging'], proposal_note: 'main.rs diverge' } }] });
  assert.equal(prop.status, 200, JSON.stringify(prop.body));
  let l = (await call('GET', `/projects/${pid}/locations`)).body.find((x: any) => x.id === lb);
  assert.equal(l.role_state, 'proposed');
  // proposition sur un rôle confirmé : le rôle confirmé reste intact
  await ai('POST', '/sync', { project_id: pid, ops: [{ op: 'update', type: 'location', id: la, data: { proposed_roles: ['archives'] } }] });
  const a = (await call('GET', `/projects/${pid}/locations`)).body.find((x: any) => x.id === la);
  assert.deepEqual(a.roles, ['source principale', 'benchmarks']);
  assert.equal(a.role_state, 'confirmed');
  // confirmation utilisateur
  await call('PATCH', `/locations/${lb}`, { role_state: 'confirmed' });
  l = (await call('GET', `/projects/${pid}/locations`)).body.find((x: any) => x.id === lb);
  assert.deepEqual(l.roles, ['copie de travail', 'staging']);
  assert.equal(l.role_state, 'confirmed');
  await call('PATCH', `/locations/${lb}`, { roles: ['staging'], reason: 'précision' });
  const hist = (await call('GET', `/locations/${lb}/history`)).body;
  assert.ok(hist.some((h: any) => h.summary.includes('staging') && h.reason === 'précision'));
});

test('comparaison : fichiers identiques, différents et absents (SHA-256)', async () => {
  const r = await ai('POST', `/projects/${pid}/locations/compare`, { location_ids: [la, lb] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.totals.identical_all, 1);              // commun.txt
  assert.ok(r.body.differing.some((d: any) => d.path === 'src/main.rs'));
  const onlyB = r.body.only_in.find((o: any) => o.location_id === lb);
  assert.ok(onlyB.files.some((f: any) => f.path === 'seulement-b.dat'));
  const onlyA = r.body.only_in.find((o: any) => o.location_id === la);
  assert.ok(onlyA.files.some((f: any) => f.path === 'README.md'));
  assert.ok(!onlyA.files.some((f: any) => f.path.startsWith('.git')), '.git exclu');
  assert.equal(r.body.locations[0].git.uncommitted, 1);
  const list = (await ai('GET', `/projects/${pid}/location-reports`)).body;
  assert.equal(list[0].id, r.body.id);
});

test('contexte Claude : emplacements et actions de session', async () => {
  const c = (await ai('GET', `/context/${pid}`)).body;
  assert.equal(c.locations.length, 2);
  assert.ok(c.locations.every((l: any) => l.role_state === 'confirmed'));
  assert.ok(!c.location_actions.some((x: string) => x.includes('proposer un rôle')), 'pas de question inutile');
  const list = (await ai('GET', '/projects')).body;
  assert.ok(list.find((p: any) => p.id === pid).paths.includes(path.normalize(B)));
});

test('détection d’un emplacement inaccessible puis retour', async () => {
  const moved = B + '-deplace';
  renameSync(B, moved);
  try {
    const chk = (await ai('POST', `/projects/${pid}/locations/check`)).body;
    assert.equal(chk.find((l: any) => l.id === lb).status, 'inaccessible');
    const c = (await ai('GET', `/context/${pid}`)).body;
    assert.ok(c.location_actions.some((x: string) => x.includes('inaccessible')));
  } finally { renameSync(moved, B); }
  const back = (await call('POST', `/locations/${lb}/check`)).body;
  assert.equal(back.status, 'active');
});

test('retrait logique et rétablissement', async () => {
  assert.equal((await ai('POST', '/sync', { project_id: pid, ops: [{ op: 'update', type: 'location', id: lb, data: { status: 'archived' } }] })).status, 200);
  const rm = await call('POST', `/locations/${lb}/remove`, { reason: 'test' });
  assert.ok(rm.body.removed_at);
  assert.equal((await call('GET', `/projects/${pid}/locations`)).body.length, 1);
  assert.equal((await call('GET', `/projects/${pid}/locations?removed=1`)).body.length, 2);
  await call('POST', `/locations/${lb}/restore`);
  assert.equal((await call('GET', `/projects/${pid}/locations`)).body.length, 2);
});

test('import avec plusieurs emplacements : rôles seulement proposés', async () => {
  const p = await ai('POST', '/proposals', { kind: 'import', title: 'Import', import: { project: { name: 'Importé' }, locations: [{ path: A, proposed_roles: ['source principale'] }, { path: B }] } });
  assert.equal(p.status, 201, JSON.stringify(p.body));
  const acc = await call('POST', `/proposals/${p.body.id}/accept`, {});
  const locs = (await call('GET', `/projects/${acc.body.project_id}/locations`)).body;
  assert.equal(locs.length, 2);
  assert.ok(locs.every((l: any) => l.role_state !== 'confirmed'));
});

test('persistance après redémarrage', async () => {
  await stop(); await start();
  const locs = (await call('GET', `/projects/${pid}/locations`)).body;
  assert.equal(locs.length, 2);
  assert.deepEqual(locs.find((l: any) => l.id === la).roles, ['source principale', 'benchmarks']);
});

test('aucune modification des dossiers sources (y compris .git)', () => {
  assert.equal(treeHash(A), hashA);
  assert.equal(treeHash(B), hashB);
});
