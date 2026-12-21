// Tests d'intégration : serveur réel sur une base temporaire.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, ChildProcess } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const PORT = 4399;
const BASE = `http://127.0.0.1:${PORT}/api`;
const dir = mkdtempSync(path.join(tmpdir(), 'ph-test-'));
let srv: ChildProcess;
let TOKEN = '';

async function call(method: string, url: string, body?: unknown, auth = false) {
  const res = await fetch(BASE + url, {
    method, body: body === undefined ? undefined : JSON.stringify(body),
    headers: { 'content-type': 'application/json', ...(auth ? { authorization: `Bearer ${TOKEN}` } : {}) },
  });
  const ct = res.headers.get('content-type') ?? '';
  return { status: res.status, body: ct.includes('json') ? await res.json() : await res.text() };
}
const ai = (m: string, u: string, b?: unknown) => call(m, '/ai' + u, b, true);

before(async () => {
  srv = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], { env: { ...process.env, PH_DATA_DIR: dir, PH_PORT: String(PORT) }, stdio: 'pipe' });
  for (let i = 0; i < 50; i++) {
    try { await fetch(BASE + '/dashboard'); break; } catch { await new Promise((r) => setTimeout(r, 200)); }
  }
  TOKEN = readFileSync(path.join(dir, 'token.txt'), 'utf8').trim();
});
after(async () => {
  const exited = new Promise((r) => srv.once('exit', r));
  srv.kill();
  await exited;
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* fichier encore verrouillé : ignoré */ }
});

let pid = 0;

test('création et validation de projet', async () => {
  assert.equal((await call('POST', '/projects', {})).status, 400);
  const r = await call('POST', '/projects', { name: 'Démo', goal: 'Tester' });
  assert.equal(r.status, 201);
  pid = r.body.id;
  const d = await call('GET', '/dashboard');
  assert.equal(d.body.counts.total, 1);
});

test('API IA protégée par jeton', async () => {
  assert.equal((await call('GET', '/ai/projects')).status, 401);
  assert.equal((await call('GET', '/ai/help')).status, 200);
  const r = await ai('GET', '/projects');
  assert.equal(r.status, 200);
  assert.equal(r.body[0].name, 'Démo');
});

test('origine étrangère refusée', async () => {
  const r = await fetch(BASE + '/projects', { headers: { origin: 'https://evil.example' } });
  assert.equal(r.status, 403);
});

test('sync groupé avec références et transaction tout-ou-rien', async () => {
  const ph = await call('POST', `/projects/${pid}/phases`, { name: 'Fondations' });
  const ok = await ai('POST', '/sync', { project_id: pid, ops: [
    { op: 'create', type: 'task', ref: 'a', data: { title: 'A', phase_id: ph.body.id, criteria: 'Tests verts' } },
    { op: 'create', type: 'task', ref: 'b', data: { title: 'B', depends_on: ['$a'] } },
    { op: 'create', type: 'feature', ref: 'f', data: { name: 'Connexion', status: 'implemented' } },
    { op: 'note', data: { text: 'Session de travail' } },
  ] });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.applied, 4);
  const tasks = (await ai('GET', `/projects/${pid}/tasks`)).body;
  const b = tasks.find((t: any) => t.title === 'B');
  assert.equal(b.blocked_by.length, 1);

  const bad = await ai('POST', '/sync', { project_id: pid, ops: [
    { op: 'create', type: 'task', data: { title: 'Ne doit pas exister' } },
    { op: 'update', type: 'task', id: 99999, data: { status: 'done' } },
  ] });
  assert.equal(bad.status, 404);
  const after = (await ai('GET', `/projects/${pid}/tasks`)).body;
  assert.ok(!after.some((t: any) => t.title === 'Ne doit pas exister'), 'rollback attendu');
});

test('règles imposées à Claude', async () => {
  const f = (await ai('GET', `/projects/${pid}/features`)).body[0];
  const noEv = await ai('POST', '/sync', { project_id: pid, ops: [{ op: 'update', type: 'feature', id: f.id, data: { status: 'validated' } }] });
  assert.equal(noEv.status, 403);
  for (const vague of ['ok', 'Testé !', 'ça marche', 'fait, vérifié']) {
    const v = await ai('POST', '/sync', { project_id: pid, ops: [{ op: 'update', type: 'feature', id: f.id, data: { status: 'validated' }, evidence: vague }] });
    assert.equal(v.status, 403, `preuve vague acceptée : ${vague}`);
    assert.match(v.body.error, /trop vague.*Exemple/);
  }
  // historique paginé : since (date) et before (id) parcourent tout, sans plafond de 200
  {
    const all = await ai('GET', `/projects/${pid}/activity?limit=500`);
    assert.ok(all.body.length >= 2);
    const older = await ai('GET', `/projects/${pid}/activity?limit=500&before=${all.body[0].id}`);
    assert.equal(older.body.length, all.body.length - 1);
    const future = await ai('GET', `/projects/${pid}/activity?since=2999-01-01`);
    assert.equal(future.body.length, 0);
    const since = await ai('GET', `/projects/${pid}/activity?limit=500&since=2000-01-01`);
    assert.equal(since.body.length, all.body.length);
    const mem = await ai('GET', `/projects/${pid}/memory?full=1&limit=500`);
    assert.equal(mem.status, 200);
    assert.ok(mem.body.every((m: any) => 'body' in m && 'trust' in m));
  }
  const ev = await ai('POST', '/sync', { project_id: pid, ops: [{ op: 'update', type: 'feature', id: f.id, data: { status: 'validated' }, evidence: 'Test manuel OK' }] });
  assert.equal(ev.status, 200);
  const ready = await ai('POST', '/sync', { project_id: pid, ops: [{ op: 'update', type: 'project', id: pid, data: { release_stage: 'ready' } }] });
  assert.equal(ready.status, 403);
  const phase = await ai('POST', '/sync', { project_id: pid, ops: [{ op: 'create', type: 'phase', data: { name: 'X' } }] });
  assert.equal(phase.status, 403);
});

test('tâche terminée seulement si critères satisfaits', async () => {
  const a = (await ai('GET', `/projects/${pid}/tasks`)).body.find((t: any) => t.title === 'A');
  assert.equal((await call('PATCH', `/tasks/${a.id}`, { status: 'done' })).status, 409);
  assert.equal((await call('PATCH', `/tasks/${a.id}`, { status: 'done', criteria_met: true })).status, 200);
});

test('sécurité : vérification avant fermeture, publication bloquée', async () => {
  const i = await call('POST', `/projects/${pid}/issues`, { title: 'XSS', kind: 'security', severity: 'major' });
  assert.equal((await call('PATCH', `/issues/${i.body.id}`, { status: 'closed' })).status, 409);
  const pub = await call('PATCH', `/projects/${pid}`, { release_stage: 'ready' });
  assert.equal(pub.status, 409);
  assert.ok(pub.body.details.some((d: string) => d.includes('sécurité')));
});

test('demande : analyse par Claude puis validation humaine', async () => {
  const r = await ai('POST', '/requests', { project_id: pid, title: 'Export CSV', description: 'Pouvoir exporter les données' });
  assert.equal(r.status, 201);
  const refuse = await ai('POST', '/sync', { project_id: pid, ops: [{ op: 'update', type: 'request', id: r.body.id, data: { status: 'accepted' } }] });
  assert.equal(refuse.status, 403);
  const an = await ai('POST', '/sync', { project_id: pid, ops: [{ op: 'analysis', id: r.body.id, data: {
    understanding: 'Exporter en CSV', feasibility: 'Simple', value: 'Moyen', difficulty: 'faible', implementation: 'Endpoint dédié', suggested_tasks: [{ title: 'Endpoint export' }] } }] });
  assert.equal(an.status, 200, JSON.stringify(an.body));
  const conv = await call('POST', `/requests/${r.body.id}/convert`, { tasks: [{ title: 'Endpoint export' }] });
  assert.equal(conv.body.status, 'planned');
  assert.equal(conv.body.tasks.length, 1);
  assert.equal((await call('DELETE', `/requests/${r.body.id}`)).status, 404);
});

test('contexte compact', async () => {
  const c = await ai('GET', `/context/${pid}`);
  assert.equal(c.status, 200);
  assert.ok(c.body.next_tasks.length > 0);
  assert.ok(JSON.stringify(c.body).length < 8000);
});

test('import de projet existant via proposition', async () => {
  const p = await ai('POST', '/proposals', { kind: 'import', title: 'Import Blog', import: {
    project: { name: 'Blog', path: 'C:/code/blog' },
    phases: [{ name: 'MVP', status: 'in_progress', tasks: [{ title: 'Commentaires', uncertain: true }] }],
    features: [{ name: 'Articles', status: 'implemented' }], to_verify: ['Tests présents ?'],
  } });
  assert.equal(p.status, 201, JSON.stringify(p.body));
  const before = (await ai('GET', '/projects')).body.length;
  const acc = await call('POST', `/proposals/${p.body.id}/accept`, {});
  assert.equal(acc.status, 200);
  assert.equal((await ai('GET', '/projects')).body.length, before + 1);
  const tasks = (await ai('GET', `/projects/${acc.body.project_id}/tasks`)).body;
  assert.ok(tasks.every((t: any) => t.title.startsWith('[À vérifier]')));
  assert.equal((await call('POST', `/proposals/${p.body.id}/accept`, {})).status, 409);
});

test('accents envoyés en Windows-1252', async () => {
  const body = Buffer.from(JSON.stringify({ name: 'Été' }), 'latin1');
  const r = await fetch(BASE + '/projects', { method: 'POST', body, headers: { 'content-type': 'application/json' } });
  assert.equal((await r.json()).name, 'Été');
});

test('sauvegarde et restauration', async () => {
  const b = await call('POST', '/backups', {});
  assert.equal(b.status, 201);
  await call('POST', '/projects', { name: 'Après sauvegarde' });
  const res = await call('POST', `/backups/${b.body.name}/restore`, {});
  assert.equal(res.status, 200);
  const names = (await call('GET', '/projects')).body.map((p: any) => p.name);
  assert.ok(!names.includes('Après sauvegarde'));
  const exp = await call('GET', '/backups/export.json');
  assert.ok(exp.body.data.projects.length >= 1);
  assert.equal((await call('POST', '/backups/..%2Fhack.db/restore', {})).status, 400);
  assert.equal((await call('GET', '/settings')).body.app_version, JSON.parse(readFileSync('package.json', 'utf8')).version);
});

test('sauvegarde illisible : refusée à la restauration, données intactes', async () => {
  const bad = 'project-hub-2000-01-01-00-00-00-corrompue.db';
  writeFileSync(path.join(dir, 'backups', bad), 'ceci n est pas une base SQLite');
  const before = (await call('GET', '/projects')).body.length;
  assert.equal((await call('POST', `/backups/${bad}/restore`, {})).status, 400);
  assert.equal((await call('GET', '/projects')).body.length, before);
});
