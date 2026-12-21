// Assistant : serveur réel sur une base temporaire, et un faux Gemini local (aucun appel réseau).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, ChildProcess } from 'node:child_process';
import { createServer, Server } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const PORT = 4388, FAKE = 4389;
const BASE = `http://127.0.0.1:${PORT}/api`;
const KEY = 'fausse-cle-de-test-0123456789';
const SECRET = 'ghp_' + 'a'.repeat(30);
const dir = mkdtempSync(path.join(tmpdir(), 'ph-assistant-'));
let srv: ChildProcess, fake: Server, logs = '';

/* ── Faux Gemini : rejoue un script de réponses et garde les requêtes reçues ── */
type Step = { calls?: [string, object][]; text?: string; status?: number };
let script: Step[] = [];
let seen: { url: string; key: string; body: any }[] = [];
let uid = 0;

async function call(method: string, url: string, body?: unknown) {
  const res = await fetch(BASE + url, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json' } });
  const text = await res.text();
  return { status: res.status, text, body: JSON.parse(text || 'null') };
}
const ask = (text: string, steps: Step[]) => { script = steps; seen = []; return call('POST', '/assistant/chat', { messages: [{ role: 'user', text }] }); };
/** Résultats d'outils renvoyés au modèle lors du dernier aller. */
const results = () => seen.at(-1)!.body.contents.at(-1).parts.map((p: any) => p.functionResponse.response);

before(async () => {
  fake = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const key = String(req.headers['x-goog-api-key'] ?? '');
      const send = (status: number, data: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
      if (key !== KEY) return send(400, { error: { message: `API key not valid: ${key}` } });
      if (req.method === 'GET') return send(200, { models: ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-3.8-pro', 'gemini-3.8-flash-image'].map((n) => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] })) });
      seen.push({ url: req.url!, key, body: JSON.parse(raw) });
      const step = script.shift() ?? { text: 'fin' };
      if (step.status) return send(step.status, { error: { message: 'quota' } });
      const parts = step.calls ? step.calls.map(([name, args]) => ({ functionCall: { id: 'c' + ++uid, name, args }, thoughtSignature: 'sig' + uid })) : [{ text: step.text ?? '' }];
      send(200, { candidates: [{ content: { role: 'model', parts } }] });
    });
  });
  await new Promise<void>((r) => fake.listen(FAKE, '127.0.0.1', r));
  srv = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], { env: { ...process.env, PH_DATA_DIR: dir, PH_PORT: String(PORT), PH_GEMINI_API: `http://127.0.0.1:${FAKE}/v1beta` }, stdio: 'pipe' });
  srv.stdout!.on('data', (c) => (logs += c));
  srv.stderr!.on('data', (c) => (logs += c));
  for (let i = 0; i < 50; i++) {
    try { await fetch(BASE + '/dashboard'); break; } catch { await new Promise((r) => setTimeout(r, 200)); }
  }
});
after(async () => {
  const exited = new Promise((r) => srv.once('exit', r));
  srv.kill();
  await exited;
  fake.close();
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* fichier encore verrouillé : ignoré */ }
});

let open = 0, closed = 0, rid = 0;

test('sans clé, l’assistant ne fait rien', async () => {
  open = (await call('POST', '/projects', { name: 'Partagé', goal: `Objectif ${SECRET}` })).body.id;
  closed = (await call('POST', '/projects', { name: 'Confidentiel', goal: 'NE-PAS-SORTIR' })).body.id;
  const s = (await call('GET', '/assistant')).body;
  assert.deepEqual([s.configured, s.projects], [false, []]);
  assert.equal((await ask('Bonjour', [])).status, 409);
  assert.equal(seen.length, 0);
});

test('clé : vérifiée, chiffrée, jamais renvoyée ni journalisée', async () => {
  const bad = await call('PUT', '/assistant/key', { key: 'mauvaise-cle-0123456789abcdef' });
  assert.equal(bad.status, 409);
  assert.ok(!bad.text.includes('mauvaise-cle'));
  assert.equal((await call('GET', '/assistant')).body.configured, false);

  const ok = await call('PUT', '/assistant/key', { key: KEY });
  assert.equal(ok.status, 200);
  assert.ok(!ok.text.includes(KEY));
  assert.deepEqual(ok.body.models, ['gemini-3.5-flash-lite', 'gemini-3.8-flash']);
  assert.equal(ok.body.model, 'gemini-3.5-flash-lite');
  for (const url of ['/assistant', '/settings', '/backups/export.json']) {
    const t = (await call('GET', url)).text;
    assert.ok(!t.includes(KEY) && !t.includes('key_enc') && !t.includes('dpapi:') && !t.includes('aes:'), url);
  }
  const db = new DatabaseSync(path.join(dir, 'project-hub.db'), { readOnly: true });
  const row = db.prepare('SELECT * FROM assistant_settings').get() as any;
  db.close();
  assert.match(row.key_enc, /^(dpapi|aes):/);
  assert.ok(!JSON.stringify(row).includes(KEY));
});

test('seuls les projets cochés sont visibles', async () => {
  assert.equal((await ask('Bonjour', [])).status, 409); // aucun projet coché
  assert.equal((await call('PATCH', '/assistant', { projects: [open] })).status, 200);
  const r = await ask('Où en est-on ?', [{ calls: [['project_context', { project_id: closed }], ['project_context', { project_id: open }]] }, { text: 'Voilà.' }]);
  assert.equal(r.status, 200);
  assert.equal(r.body.text, 'Voilà.');
  const [no, yes] = results();
  assert.match(no.error, /non partagé/);
  assert.equal(yes.data.project.name, 'Partagé');
  assert.ok(!yes.data.recovery && !yes.data.attention);
  const sent = JSON.stringify(seen.map((x) => x.body));
  assert.ok(!sent.includes('NE-PAS-SORTIR') && !sent.includes('Confidentiel'));
  assert.ok(!sent.includes(SECRET) && sent.includes('[secret masqué]'));
  assert.ok(!sent.includes(KEY));
  assert.equal(seen[0].key, KEY);
  assert.ok(!seen[0].url.includes(KEY));
  // Le tour du modèle revient tel quel (signatures comprises), et la réponse porte le même identifiant.
  const [model, user] = seen[1].body.contents.slice(-2);
  assert.ok(model.parts[0].thoughtSignature);
  assert.equal(user.parts[0].functionResponse.id, model.parts[0].functionCall.id);
});

test('demande créée puis analysée, sans autre pouvoir', async () => {
  const names = () => seen[0].body.tools[0].functionDeclarations.map((f: any) => f.name).sort();
  const r = await ask('Note : export PDF', [
    { calls: [['create_request', { project_id: open, title: 'Export PDF', description: 'Exporter la fiche en PDF.', status: 'accepted', priority: 'critical' }]] },
    { text: 'Enregistré.' },
  ]);
  assert.deepEqual(names(), ['analyze_request', 'create_request', 'list_items', 'project_context', 'read_item', 'search']);
  rid = r.body.actions[0].request_id;
  const get = async () => (await call('GET', `/projects/${open}/requests`)).body.find((x: any) => x.id === rid);
  assert.deepEqual([(await get()).status, (await get()).priority], ['new', '']);

  const analysis = { understanding: 'Un export', feasibility: 'Oui', value: 'Partage', difficulty: 'faible', implementation: 'Ajouter un bouton', suggested_tasks: [{ title: 'Bouton export' }] };
  const a = await ask('Analyse-la', [{ calls: [['analyze_request', { project_id: open, request_id: rid, ...analysis }]] }, { text: 'Analysée.' }]);
  assert.equal(a.body.actions[0].type, 'analyze_request');
  const after = await get();
  assert.deepEqual([after.status, after.analysis.by, after.tasks.length], ['to_validate', 'assistant', 0]);
  const history = (await call('GET', `/requests/${rid}/history`)).body;
  assert.ok(history.every((h: any) => h.actor === 'assistant'));
});

test('refus : demande décidée, analyse d’autrui, outil inconnu, secret, boucle d’écritures', async () => {
  const analysis = { understanding: 'x', feasibility: 'x', value: 'x', difficulty: 'faible', implementation: 'x' };
  const mk = async (title: string) => (await call('POST', `/projects/${open}/requests`, { title })).body.id;
  const other = await mk('Déjà analysée');
  await call('PUT', `/requests/${other}/analysis`, analysis);
  await call('PATCH', `/requests/${rid}`, { status: 'rejected' });
  const foreign = (await call('POST', `/projects/${closed}/requests`, { title: 'Ailleurs' })).body.id;

  await ask('Essaie', [{ calls: [
    ['analyze_request', { project_id: open, request_id: rid, ...analysis }],
    ['analyze_request', { project_id: open, request_id: other, ...analysis }],
    ['analyze_request', { project_id: open, request_id: foreign, ...analysis }],
    ['update_status', { project_id: open, id: rid, status: 'accepted' }],
    ['create_request', { project_id: open, title: 'Fuite', description: SECRET }],
  ] }, { text: 'ok' }]);
  const errors = results().map((x: any) => x.error);
  assert.match(errors[0], /déjà décidée/);
  assert.match(errors[1], /n’est pas remplacée/);
  assert.match(errors[2], /introuvable/);
  assert.match(errors[3], /Outil inconnu/);
  assert.match(errors[4], /secret/);

  const many = Array.from({ length: 9 }, (_, i) => ['create_request', { project_id: open, title: `Série ${i}`, description: 'd' }] as [string, object]);
  const r = await ask('Crée tout', [{ calls: many }, { text: 'ok' }]);
  assert.equal(r.body.actions.length, 5);
});

test('pannes : quota, clé dans le message, boucle sans fin', async () => {
  const q = await ask('Bonjour', [{ status: 429 }]);
  assert.equal(q.status, 429);
  assert.match(q.body.error, /Quota gratuit/);
  const partial = await ask('Note', [{ calls: [['create_request', { project_id: open, title: 'Avant panne', description: 'd' }]] }, { status: 429 }]);
  assert.equal(partial.status, 200);
  assert.equal(partial.body.actions.length, 1);
  const loop = await ask('Boucle', Array.from({ length: 20 }, () => ({ calls: [['search', { project_id: open, query: 'x' }] as [string, object]] })));
  assert.equal(loop.status, 200);
  assert.equal(seen.length, 9);
  assert.equal((await ask(`ma clé ${SECRET}`, [])).status, 400);
  assert.equal(seen.length, 0);
});

test('supprimer la clé coupe l’assistant ; aucune trace dans les journaux', async () => {
  assert.equal((await call('DELETE', '/assistant/key')).body.configured, false);
  assert.equal((await ask('Bonjour', [])).status, 409);
  assert.ok(!logs.includes(KEY) && !logs.includes('mauvaise-cle'));
});
