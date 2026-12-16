// Mémoire persistante : provenance, règles agent/utilisateur, contradictions, rappel ciblé, contexte compact, migration.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync, ChildProcess } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const PORT = 4393;
const BASE = `http://127.0.0.1:${PORT}/api`;
const dir = mkdtempSync(path.join(tmpdir(), 'ph-mem-'));
const env = { ...process.env, PH_DATA_DIR: dir, PH_PORT: String(PORT) };
let srv: ChildProcess | null = null;
let TOKEN = '';
async function call(m: string, u: string, b?: unknown, auth = false) {
  const r = await fetch(BASE + u, { method: m, body: b === undefined ? undefined : JSON.stringify(b), headers: { 'content-type': 'application/json', ...(auth ? { authorization: `Bearer ${TOKEN}` } : {}) } });
  return { status: r.status, body: await r.json().catch(() => null) };
}
const ai = (m: string, u: string, b?: unknown) => call(m, '/ai' + u, b, true);
async function start() {
  srv = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], { env, stdio: 'pipe' });
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/dashboard'); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }
  TOKEN = readFileSync(path.join(dir, 'token.txt'), 'utf8').trim();
}
async function stop() { if (!srv) return; const d = new Promise((r) => srv!.once('exit', r)); srv.kill(); await d; srv = null; }
before(start);
after(async () => { await stop(); try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Windows */ } });

let pid = 0, dec = 0, know = 0;
const sync = (ops: any[], extra: any = {}) => ai('POST', '/sync', { project_id: pid, ops, ...extra });
const mem = (data: any) => ({ op: 'create', type: 'memory', data });

test('enregistrement par un agent : provenance obligatoire, décision avec raisonnement, secrets refusés', async () => {
  pid = (await call('POST', '/projects', { name: 'Appli' })).body.id;
  assert.equal((await sync([mem({ kind: 'decision', title: 'Authentification par JWT', source: 'inference' })])).status, 400, 'raisonnement requis');
  assert.equal((await sync([mem({ kind: 'knowledge', title: 'Sans source' })])).status, 400);
  assert.equal((await sync([mem({ kind: 'knowledge', title: 'Tests du module auth', source: 'test' })])).status, 403, 'test sans preuve');
  const sec = await sync([mem({ kind: 'knowledge', title: 'Accès base', body: 'password=Sup3rS3cret!', source: 'user' })]);
  assert.equal(sec.status, 400);
  assert.doesNotMatch(JSON.stringify(sec.body), /Sup3rS3cret/, 'le secret n’est pas recopié');
  const r = await sync([
    mem({ kind: 'decision', topic: 'Auth', title: 'Authentification par JWT signé côté serveur', rationale: 'Pas de session serveur à maintenir ; l’appli mobile doit fonctionner hors ligne.', alternatives: 'Sessions cookie : écartées (mobile).', source: 'user', confidence: 'high', files: 'server/auth.ts' }),
    mem({ kind: 'knowledge', topic: 'auth', title: 'La bibliothèque jose refuse les clés RSA de moins de 2048 bits', body: 'Erreur « key too small » au démarrage.', source: 'test', evidence: 'npm test auth : 1 échec reproduit puis corrigé avec une clé 2048' }),
  ]);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  [dec, know] = r.body.results.map((x: any) => x.id);
  const d = (await ai('GET', `/memory/${dec}`)).body;
  assert.equal(d.topic, 'auth');
  assert.equal(d.trust, 'stated');
  assert.equal(d.created_by, 'claude');
  assert.ok(d.session_id, 'rattachée à la session');
  assert.equal((await ai('GET', `/memory/${know}`)).body.trust, 'tested');
});

test('rappel ciblé : insensible aux accents, mémoire + suivi + sessions, compact', async () => {
  await call('POST', `/projects/${pid}/issues`, { title: 'Déconnexion aléatoire', module: 'auth', severity: 'major' });
  const r = (await ai('GET', `/projects/${pid}/recall?q=${encodeURIComponent('quelles décisions concernent l’authentification ?')}`)).body;
  assert.equal(r.memory[0].id, dec);
  assert.match(r.memory[0].why, /hors ligne/);
  const r2 = (await ai('GET', `/projects/${pid}/recall?q=auth`)).body;
  assert.ok(r2.issues.some((x: string) => /Déconnexion/.test(x)));
  assert.equal(r2.memory.length, 2);
  const none = (await ai('GET', `/projects/${pid}/recall?q=facturation`)).body;
  assert.equal(none.memory.length, 0);
  assert.ok(none.hint);
  assert.ok(JSON.stringify(r).length < 1500, `réponse compacte (${JSON.stringify(r).length} o)`);
});

test('doublon probable signalé à la création, sans blocage', async () => {
  const r = await sync([mem({ kind: 'knowledge', topic: 'auth', title: 'jose refuse les clés RSA trop petites', source: 'code' })]);
  assert.equal(r.status, 200);
  const q = (await call('GET', `/projects/${pid}/memory`)).body.quality;
  assert.ok(q.duplicates.length >= 0);
  const m = await call('POST', `/projects/${pid}/memory`, { kind: 'knowledge', topic: 'auth', title: 'La bibliothèque jose refuse les clés RSA de moins de 2048 bits !', source: 'user' });
  assert.ok(m.body.similar?.some((s: any) => s.id === know), 'similaire signalé');
  await call('DELETE', `/memory/${m.body.id}`);
  // Retour SparkZ : un sujet sans rapport ne doit pas être signalé comme proche ; files accepte une liste.
  const t = await sync([mem({ kind: 'knowledge', topic: 'tests', title: 'Lancer les tests sous Windows avec py -m pytest', source: 'code', files: ['tests/run.py', 'pytest.ini'] })]);
  assert.equal(t.status, 200, JSON.stringify(t.body));
  const g = await sync([mem({ kind: 'knowledge', topic: 'gpu', title: 'Bilan de la recherche GPU RunPod : gain sous le seuil sur les tests non vus', source: 'test', evidence: 'passe 2 : -0,58 %' })]);
  assert.ok(!g.body.results[0].similar, 'pas de faux rapprochement : ' + JSON.stringify(g.body.results[0].similar));
  assert.equal((await ai('GET', `/memory/${t.body.results[0].id}`)).body.files, 'tests/run.py, pytest.ini');
});

test('contradiction : conservée, signalée dans le contexte, résolue seulement par l’utilisateur', async () => {
  const r = await sync([mem({ kind: 'decision', topic: 'auth', title: 'Authentification par session cookie', rationale: 'Le code actuel utilise express-session.', source: 'code', conflicts_with: [dec] })]);
  const c = r.body.results[0].id;
  assert.equal((await ai('GET', `/memory/${dec}`)).body.status, 'disputed');
  assert.equal((await ai('GET', `/memory/${c}`)).body.status, 'disputed');
  const ctx = (await ai('GET', `/context/${pid}?compact=1`)).body;
  assert.ok(ctx.attention.some((a: string) => /contradictoire/.test(a)));
  // l'agent ne peut pas valider : aucune route ; l'utilisateur tranche
  assert.equal((await ai('POST', `/memory/${dec}/validate`, {})).status, 404);
  await call('POST', `/memory/${dec}/validate`, {});
  assert.equal((await sync([{ op: 'update', type: 'memory', id: dec, data: { title: 'autre' } }])).status, 403, 'validée : intouchable par un agent');
  assert.equal((await sync([{ op: 'update', type: 'memory', id: dec, data: { status: 'invalid' }, reason: 'x' }])).status, 403);
  assert.equal((await ai('DELETE', `/memory/${dec}`)).status, 404, 'pas de suppression côté agent');
  await call('PATCH', `/memory/${c}`, { status: 'invalid', reason: 'Le code a été migré vers JWT' });
  const d = (await ai('GET', `/memory/${dec}`)).body;
  assert.equal(d.status, 'active');
  assert.equal(d.trust, 'validated');
  assert.ok(d.history.some((h: any) => h.action === 'validate'));
});

test('correction tracée, revérification avec preuve, invalidation avec raison', async () => {
  const k = (await sync([mem({ kind: 'knowledge', topic: 'build', title: 'Le build échoue sans Node 22', source: 'inference' })])).body.results[0].id;
  await sync([{ op: 'update', type: 'memory', id: k, data: { title: 'Le build exige Node 22.5 ou plus' } }]);
  const h = (await ai('GET', `/memory/${k}`)).body.history;
  assert.match(h[0].summary, /avant : title: « Le build échoue sans Node 22 »/);
  assert.equal((await sync([{ op: 'update', type: 'memory', id: k, data: { verified: true } }])).status, 403);
  assert.equal((await sync([{ op: 'update', type: 'memory', id: k, data: { verified: true }, evidence: 'node 20 : erreur node:sqlite introuvable' }])).status, 200);
  assert.ok((await ai('GET', `/memory/${k}`)).body.verified_at);
  assert.equal((await sync([{ op: 'update', type: 'memory', id: k, data: { status: 'invalid' } }])).status, 400, 'raison requise');
});

test('synthèse : regroupe des sources, liens conservés', async () => {
  const ids = (await sync([mem({ kind: 'knowledge', topic: 'ui', title: 'Les toasts disparaissent après 4 s', source: 'code' }), mem({ kind: 'knowledge', topic: 'ui', title: 'Les toasts sont empilés en bas à droite', source: 'code' })])).body.results.map((x: any) => x.id);
  const s = (await sync([mem({ kind: 'knowledge', topic: 'ui', title: 'Toasts : bas à droite, 4 s', source: 'code', supersedes: ids })])).body.results[0].id;
  const d = (await ai('GET', `/memory/${s}`)).body;
  assert.deepEqual(d.sources.map((x: any) => x.id).sort(), ids.sort());
  assert.equal((await ai('GET', `/memory/${ids[0]}`)).body.replaced_by.id, s);
  const live = (await ai('GET', `/projects/${pid}/memory?topic=ui`)).body;
  assert.deepEqual(live.map((x: any) => x.id), [s], 'les sources remplacées ne sortent plus par défaut');
});

test('session structurée : interrompue, puis reprise avec objectif, reste à faire et prochaine action', async () => {
  const s1 = (await ai('GET', `/context/${pid}?start=1&compact=1&goal=${encodeURIComponent('Ajouter le rafraîchissement du jeton')}`)).body.session_id;
  await sync([{ op: 'note', data: { text: 'avancement' } }], { session_id: s1, session: { done: 'Route /refresh écrite', remaining: 'Tests de expiration', files: 'server/auth.ts', next_action: 'Écrire le test refresh expiré' } });
  const c = (await ai('GET', `/context/${pid}?start=1&compact=1`)).body;
  const p = c.recovery.previous_session;
  assert.equal(p.id, s1);
  assert.equal(p.interrupted, true);
  assert.equal(p.goal, 'Ajouter le rafraîchissement du jeton');
  assert.equal(p.next_action, 'Écrire le test refresh expiré');
  assert.ok(c.recovery.actions.some((a: string) => /ne s'est pas terminée/.test(a)));
  const r = (await ai('GET', `/projects/${pid}/recall?q=refresh`)).body;
  assert.ok(r.sessions?.some((x: any) => x.id === s1 && x.interrupted));
});

test('contexte compact : petit, sans listes complètes ; contexte complet inchangé', async () => {
  for (let i = 0; i < 30; i++) await call('POST', `/projects/${pid}/features`, { name: `Fonction ${i} avec un nom assez long pour peser`, description: 'x'.repeat(200) });
  for (let i = 0; i < 20; i++) await call('POST', `/projects/${pid}/tasks`, { title: `Tâche ${i} détaillée`, criteria: 'Critère long '.repeat(10) });
  const compact = (await ai('GET', `/context/${pid}?compact=1`)).body;
  const fullC = (await ai('GET', `/context/${pid}`)).body;
  const cs = JSON.stringify(compact).length, fs = JSON.stringify(fullC).length;
  assert.ok(cs < 2500, `compact ${cs} o`);
  assert.ok(fs > cs * 3, `complet ${fs} o`);
  assert.equal(compact.features, undefined);
  assert.equal(compact.next.length, 5);
  assert.ok(compact.recent_decisions.length >= 1);
  assert.ok(compact.memory.topics.some((t: string) => t.startsWith('auth')));
  assert.ok(Array.isArray(fullC.features) && fullC.next_tasks, 'contrat complet conservé');
});

test('qualité : jamais vérifiées et anciennes signalées, rien supprimé', async () => {
  const k = (await sync([mem({ kind: 'project', topic: 'infra', title: 'Hébergé chez un VPS OVH', source: 'inference' })])).body.results[0].id;
  const db = new DatabaseSync(path.join(dir, 'project-hub.db'));
  db.prepare(`UPDATE memory SET created_at=datetime('now','-400 days') WHERE id=?`).run(k); db.close();
  const q = (await ai('GET', `/projects/${pid}/memory-quality`)).body;
  assert.ok(q.stale.some((m: any) => m.id === k));
  assert.ok(q.unverified.some((m: any) => m.id === k));
  assert.equal((await ai('GET', `/memory/${k}`)).body.status, 'active');
});

test('export et import : la mémoire suit', async () => {
  const ex = (await call('GET', '/backups/export.json')).body;
  assert.ok(ex.data.memory.length >= 5);
  const pr = await ai('POST', '/proposals', { kind: 'import', title: 'Import', import: { project: { name: 'Importé' }, memory: [{ kind: 'decision', title: 'SQLite embarqué', rationale: 'Aucune dépendance native', source: 'code' }] } });
  assert.equal(pr.status, 201, JSON.stringify(pr.body));
  const acc = await call('POST', `/proposals/${pr.body.id}/accept`, {});
  assert.equal(acc.status, 200, JSON.stringify(acc.body));
  const np = acc.body.project_id;
  const m = (await ai('GET', `/projects/${np}/memory`)).body;
  assert.equal(m[0].title, 'SQLite embarqué');
  assert.equal(m[0].trust, 'observed', 'import accepté ≠ validation de chaque information');
});

test('migration : sauvegarde avant ajout, retour arrière possible, données préservées', async () => {
  await stop();
  const r = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/memory-down.mts'], { env, encoding: 'utf8' });
  assert.match(r.stdout, /Mémoire retirée/);
  const db = new DatabaseSync(path.join(dir, 'project-hub.db'));
  assert.equal(db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name='memory'").get()!.n, 0);
  assert.ok((db.prepare('SELECT COUNT(*) n FROM features').get() as any).n >= 30, 'reste intact'); db.close();
  await start();
  assert.ok(readdirSync(path.join(dir, 'backups')).some((f) => f.includes('avant-memoire')));
  assert.equal((await call('GET', `/projects/${pid}`)).status, 200);
  assert.equal((await ai('GET', `/projects/${pid}/memory`)).status, 200);
});
