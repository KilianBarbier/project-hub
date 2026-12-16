// Skill Project Hub : installation dans un faux ~/.claude, client ph.py de bout en bout, reprise de session.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync, ChildProcess } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, appendFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const PORT = 4394;
const BASE = `http://127.0.0.1:${PORT}/api`;
const root = mkdtempSync(path.join(tmpdir(), 'ph-skill-'));
const dataDir = path.join(root, 'data');
const claude = path.join(root, 'claude');
const DISC = path.join(root, 'discovery.json');
const PROJ = path.join(root, 'Mon projet é');      // accents et espace dans le chemin
const SKILL = path.join(claude, 'skills', 'project-hub');
const PH = path.resolve('skill/project-hub/scripts/ph.py');
const PY = process.platform === 'win32' ? 'python' : 'python3';
let srv: ChildProcess | null = null;

const env = { ...process.env, PH_DATA_DIR: dataDir, PH_PORT: String(PORT), CLAUDE_CONFIG_DIR: claude, PH_DISCOVERY: DISC, PH_QUEUE_DIR: path.join(root, 'queue') };
const call = async (m: string, u: string, b?: unknown) => {
  const r = await fetch(BASE + u, { method: m, body: b === undefined ? undefined : JSON.stringify(b), headers: { 'content-type': 'application/json' } });
  return { status: r.status, body: await r.json().catch(() => null) };
};
/** Lance ph.py comme le ferait un agent, depuis le dossier du projet. */
function ph(args: string[], opts: { cwd?: string; input?: string; extraEnv?: Record<string, string> } = {}) {
  const r = spawnSync(PY, [PH, ...args], { cwd: opts.cwd ?? PROJ, input: opts.input, encoding: 'utf8', env: { ...env, PYTHONIOENCODING: '', PYTHONUTF8: '', ...opts.extraEnv } });
  let json: any = null;
  try { json = JSON.parse(r.stdout); } catch { /* sortie texte */ }
  return { code: r.status, json, stdout: r.stdout, stderr: r.stderr };
}
async function start() {
  srv = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], { env, stdio: 'pipe' });
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/dashboard'); return; } catch { await new Promise((r) => setTimeout(r, 200)); } }
}
async function stop() { if (!srv) return; const d = new Promise((r) => srv!.once('exit', r)); srv.kill(); await d; srv = null; }

before(async () => { mkdirSync(claude, { recursive: true }); mkdirSync(PROJ, { recursive: true }); await start(); });
after(async () => { await stop(); try { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Windows */ } });

let pid = 0, task = 0, feat = 0;

/* ── Installation ── */
test('état initial : non installé, compatible, chemin Claude détecté', async () => {
  const s = (await call('GET', '/skill')).body;
  assert.equal(s.installed, false);
  assert.equal(s.target, SKILL);
  assert.equal(s.available_version, '1.1.0');
  assert.equal(s.compatibility.ok, true, JSON.stringify(s.compatibility));
});

test('installation : fichiers copiés, manifeste, aucun secret dans le skill', async () => {
  const r = await call('POST', '/skill/install', {});
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.installed_version, '1.1.0');
  for (const f of ['SKILL.md', 'scripts/ph.py', 'references/evidence-rules.md']) assert.ok(existsSync(path.join(SKILL, f)), f);
  const token = readFileSync(path.join(dataDir, 'token.txt'), 'utf8').trim();
  const all = spawnSync(process.platform === 'win32' ? 'findstr' : 'grep', process.platform === 'win32' ? ['/s', '/m', token, path.join(SKILL, '*')] : ['-rl', token, SKILL], { encoding: 'utf8' });
  assert.equal(all.stdout.trim(), '', 'le jeton ne figure dans aucun fichier du skill');
  const head = readFileSync(path.join(SKILL, 'SKILL.md'), 'utf8').split('---')[1];
  assert.match(head, /^name: project-hub$/m);
  assert.match(head, /^description: .{50,}/m);
});

test('mise à jour : personnalisations détectées, jamais écrasées sans choix, copie restaurable', async () => {
  const custom = path.join(SKILL, 'references', 'github.md');
  appendFileSync(custom, '\nMa règle perso.\n');
  writeFileSync(path.join(SKILL, 'mes-notes.md'), 'à moi');
  let s = (await call('GET', '/skill')).body;
  assert.deepEqual(s.modified, ['references/github.md']);
  assert.deepEqual(s.extra, ['mes-notes.md']);
  assert.equal((await call('POST', '/skill/install', {})).status, 409);
  const keep = await call('POST', '/skill/install', { mode: 'keep' });
  assert.equal(keep.status, 200);
  assert.match(readFileSync(custom, 'utf8'), /Ma règle perso/);
  assert.ok(keep.body.backup);
  const rep = await call('POST', '/skill/install', { mode: 'replace' });
  assert.doesNotMatch(readFileSync(custom, 'utf8'), /Ma règle perso/);
  assert.ok(existsSync(path.join(SKILL, 'mes-notes.md')), 'fichier ajouté par l’utilisateur conservé');
  s = (await call('GET', '/skill')).body;
  assert.equal(s.modified.length, 0);
  const res = await call('POST', '/skill/restore', { name: rep.body.backup });
  assert.equal(res.status, 200);
  assert.match(readFileSync(custom, 'utf8'), /Ma règle perso/, 'restauration de la version personnalisée');
});

test('skill du même nom non géré : refusé sans « remplacer »', async () => {
  const other = mkdtempSync(path.join(tmpdir(), 'ph-claude2-'));
  mkdirSync(path.join(other, 'skills', 'project-hub'), { recursive: true });
  writeFileSync(path.join(other, 'skills', 'project-hub', 'SKILL.md'), '---\nname: project-hub\ndescription: autre\n---\n');
  // Contrôle direct du module (autre CLAUDE_CONFIG_DIR) dans un processus séparé.
  const r = spawnSync(process.execPath, ['--import', 'tsx', '-e', "import('./server/skill.ts').then(m=>{try{m.install({});console.log('INSTALLED')}catch(e){console.log('REFUSED',e.status)}})"], { env: { ...env, CLAUDE_CONFIG_DIR: other, PH_DATA_DIR: path.join(root, 'data2') }, encoding: 'utf8' });
  assert.match(r.stdout, /REFUSED 409/);
  assert.equal(readFileSync(path.join(other, 'skills', 'project-hub', 'SKILL.md'), 'utf8').includes('autre'), true);
  rmSync(other, { recursive: true, force: true });
});

/* ── Client ph.py ── */
test('ph.py doctor : serveur compatible avec la mémoire', async () => {
  // sert aussi de garde : un Project Hub trop ancien est signalé (capacité « memory » absente)
  const r = await call('GET', '/ai/ping');
  assert.ok(r.body.capabilities.includes('memory'));
});
test('ph.py doctor : découverte, serveur, jeton, projet du dossier courant (UTF-8)', async () => {
  pid = (await call('POST', '/projects', { name: 'Projet accentué éàü', path: PROJ })).body.id;
  const sub = path.join(PROJ, 'src'); mkdirSync(sub, { recursive: true });
  const r = ph(['doctor'], { cwd: sub });
  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.equal(r.json.discovery, DISC);
  assert.equal(r.json.auth, 'ok');
  assert.equal(r.json.compatible, true);
  assert.equal(r.json.project.id, pid);
  assert.equal(r.json.project.name, 'Projet accentué éàü');
  const token = readFileSync(path.join(dataDir, 'token.txt'), 'utf8').trim();
  assert.ok(!r.stdout.includes(token) && !r.stderr.includes(token), 'jeton jamais affiché');
});

test('ph.py context --start : contexte compact, session ouverte, reprise vide', async () => {
  task = (await call('POST', `/projects/${pid}/tasks`, { title: 'Écrire l’export', criteria: 'Export CSV de 10 lignes' })).body.id;
  feat = (await call('POST', `/projects/${pid}/features`, { name: 'Export' })).body.id;
  const r = ph(['context', '--start']);
  assert.equal(r.code, 0, r.stdout);
  assert.ok(r.json.session_id);
  assert.equal(r.json.project.name, 'Projet accentué éàü');
  assert.equal(r.json.recovery.previous_session, undefined);
  assert.ok(r.json.next.some((t: string) => t.startsWith(`#${task} `)));
  assert.ok(r.stdout.length < 2500, `contexte initial ${r.stdout.length} o`);
});

test('ph.py set : statut mis à jour et vérifié ; règle de preuve imposée par le serveur', () => {
  const ok = ph(['set', 'task', String(task), 'in_progress']);
  assert.equal(ok.code, 0, ok.stdout);
  assert.equal(ok.json.verification[0].actual, 'in_progress');
  assert.equal(ok.json.all_verified, true);
  const refused = ph(['set', 'feature', String(feat), 'validated']);
  assert.equal(refused.code, 1);
  assert.equal(refused.json.status, 403);
  assert.ok(refused.json.hint);
});

test('reprise : session interrompue détectée, tâche en cours signalée, rien conclu', () => {
  const r = ph(['context', '--start']);
  const rec = r.json.recovery;
  assert.equal(rec.previous_session.interrupted, true);
  assert.ok(r.json.in_progress.some((t: string) => t.includes(`#${task}`)));
  assert.ok(rec.actions.some((a: string) => /ne s'est pas terminée/.test(a)));
  const t = ph(['get', 'tasks', '--open']).json.find((x: any) => x.id === task);
  assert.equal(t.status, 'in_progress', 'aucun statut changé automatiquement');
});

test('ph.py sync depuis un fichier UTF-8 avec BOM : lot, preuves, références, fin de session', () => {
  const file = path.join(root, 'fin é.json');
  const ops = [
    { op: 'update', type: 'task', id: task, data: { status: 'done', criteria_met: true }, evidence: 'Export lancé : fichier de 10 lignes ouvert dans le tableur, accents « é à ü » corrects' },
    { op: 'update', type: 'feature', id: feat, data: { status: 'tested' }, evidence: 'python -m pytest tests/test_export.py : 3 passed' },
    { op: 'create', type: 'issue', ref: 'b', data: { title: 'Séparateur « ; » ignoré', plain: 'Le fichier ne s’ouvre pas bien dans Excel français.', kind: 'bug', severity: 'minor' } },
    { op: 'note', data: { text: 'Session : export terminé et testé — reste le séparateur.' } },
  ];
  writeFileSync(file, '﻿' + JSON.stringify(ops), 'utf8');
  const dry = ph(['sync', file, '--dry-run']);
  assert.equal(dry.json.dry_run, true);
  const r = ph(['sync', file, '--end', '--summary', 'Export CSV terminé et testé']);
  assert.equal(r.code, 0, r.stdout);
  assert.equal(r.json.all_verified, true);
  assert.deepEqual(r.json.verification.map((v: any) => v.actual), ['done', 'tested']);
  const issues = ph(['get', 'issues']).json;
  assert.ok(issues.some((i: any) => i.title === 'Séparateur « ; » ignoré'), 'accents conservés');
  const next = ph(['context']).json.recovery;
  assert.equal(next.previous_session.interrupted, false);
  assert.equal(next.previous_session.summary, 'Export CSV terminé et testé');
});

test('ph.py sync via stdin et lot invalide : tout-ou-rien, erreur lisible', () => {
  const bad = ph(['sync', '-'], { input: JSON.stringify([{ op: 'create', type: 'task', data: { title: 'A' } }, { op: 'update', type: 'task', id: 99999, data: { status: 'done' } }]) });
  assert.equal(bad.code, 1);
  assert.equal(bad.json.ok, false);
  assert.ok(bad.json.error);
  assert.ok(!ph(['get', 'tasks']).json.some((t: any) => t.title === 'A'), 'rien écrit');
  const broken = ph(['sync', '-'], { input: '{pas du json' });
  assert.match(broken.json.error, /JSON invalide/);
});

test('ph.py propose : proposition de roadmap soumise, en attente', async () => {
  const file = path.join(root, 'prop.json');
  writeFileSync(file, JSON.stringify({ kind: 'roadmap', title: 'Phase export', summary: 'Nouvelle phase', ops: [{ op: 'create', type: 'phase', data: { name: 'Export avancé', status: 'todo' } }] }));
  const r = ph(['propose', file]);
  assert.equal(r.code, 0, r.stdout);
  assert.equal(r.json.status, 'pending');
  assert.equal((await call('GET', `/projects/${pid}/phases`)).body.length, 0, 'rien de créé avant validation');
});

test('dossier non suivi : message clair, pas de projet deviné', () => {
  const r = ph(['context'], { cwd: root });
  assert.equal(r.code, 1);
  assert.match(r.json.error, /Aucun projet/);
});

test('jeton refusé et serveur arrêté : erreurs compréhensibles', async () => {
  const badTok = path.join(root, 'bad.txt'); writeFileSync(badTok, 'mauvais');
  const r = ph(['projects'], { extraEnv: { PH_TOKEN_FILE: badTok } });
  assert.equal(r.json.status, 401);
  await stop();
  const down = ph(['doctor']);
  assert.equal(down.code, 1);
  assert.equal(down.json.server.reachable, false);
  assert.match(down.json.hint, /lancer Project Hub/);
  await start();
});

test('désinstallation : fichiers du skill retirés, fichiers perso et données de Project Hub intacts', async () => {
  const r = await call('POST', '/skill/uninstall', {});
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(existsSync(path.join(SKILL, 'SKILL.md')), false);
  assert.ok(existsSync(path.join(SKILL, 'mes-notes.md')));
  assert.equal((await call('GET', `/projects/${pid}`)).status, 200);
  assert.ok((await call('GET', '/skill')).body.backups.length >= 3);
});

test('découverte : jamais écrite pour une instance PH_DATA_DIR sans PH_DISCOVERY', () => {
  assert.ok(existsSync(DISC));
  const d = JSON.parse(readFileSync(DISC, 'utf8'));
  assert.equal(d.url, `http://127.0.0.1:${PORT}`);
  assert.equal(d.token, undefined);
  const r = spawnSync(process.execPath, ['--import', 'tsx', '-e', "import('./server/discovery.ts').then(m=>console.log(String(m.DISCOVERY_PATH)))"], { env: { ...process.env, PH_DATA_DIR: dataDir, PH_DISCOVERY: '' }, encoding: 'utf8' });
  assert.match(r.stdout, /^(null|)\s*$/m);
});

test('ph.py mémoire : remember, recall, show ; doublon signalé', () => {
  const a = ph(['remember', 'decision', 'Export en CSV plutôt qu’en XLSX', '--source', 'user', '--topic', 'export', '--why', 'Aucune dépendance, lisible partout']);
  assert.equal(a.code, 0, a.stdout);
  const bad = ph(['remember', 'decision', 'Sans raison', '--source', 'inference']);
  assert.equal(bad.code, 1);
  const r = ph(['recall', 'pourquoi le format CSV ?']);
  assert.equal(r.json.memory[0].id, a.json.id);
  assert.match(r.json.memory[0].why, /Aucune dépendance/);
  const s = ph(['show', String(a.json.id)]);
  assert.equal(s.json.trust, 'stated');
  const dup = ph(['remember', 'decision', 'Export en CSV plutôt qu’en XLSX (rappel)', '--source', 'code', '--why', 'vu dans le code']);
  assert.ok(dup.json.similar?.length, dup.stdout);
});

test('Project Hub indisponible : rien n’est perdu, envoi à la session suivante', async () => {
  await stop();
  const q = ph(['remember', 'knowledge', 'Le séparateur « ; » est requis pour Excel français', '--source', 'test', '--evidence', 'ouvert dans Excel FR', '--topic', 'export']);
  assert.equal(q.code, 1);
  assert.ok(q.json.details.queued, q.stdout);
  const s = ph(['sync', '-', '--done', 'Séparateur corrigé', '--next', 'Tester avec LibreOffice'], { input: JSON.stringify([{ op: 'note', data: { text: 'hors ligne' } }]) });
  assert.ok(s.json.details.queued);
  await start();
  const c = ph(['context', '--start']);
  assert.equal(c.json.queue_flushed.length, 2, c.stdout);
  assert.ok(c.json.queue_flushed.every((x: any) => x.ok));
  assert.ok(ph(['recall', 'séparateur excel']).json.memory.some((m: any) => /séparateur/.test(m.title)));
  assert.equal(ph(['flush']).json.still_queued, 0);
});
