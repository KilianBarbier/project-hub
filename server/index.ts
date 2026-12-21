import express from 'express';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { errorHandler } from './http.ts';
import { projects } from './routes/projects.ts';
import { dashboard } from './routes/dashboard.ts';
import { entities } from './routes/entities.ts';
import { ai, token, TOKEN_PATH, decideProposal, proposalOut } from './ai.ts';
import { backups, autoBackup } from './backup.ts';
import { locations } from './locations.ts';
import { github, startAutoSync } from './github.ts';
import { writeDiscovery } from './discovery.ts';
import { skill } from './skill.ts';
import { memory } from './memory.ts';
import { scheduleRestart } from './restart.ts';
import { assistant } from './assistant.ts';
import { update } from './update.ts';
import { APP_VERSION } from './version.ts';
import { all, get } from './db.ts';
import { wrap, id } from './http.ts';

const PORT = Number(process.env.PH_PORT ?? 4317);
const HOST = '127.0.0.1';
const app = express();

// Protection locale : refuse les requêtes venant d'un autre site (CSRF, DNS rebinding).
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
app.use((req, res, next) => {
  if (!LOCAL.test(req.headers.host ?? '')) return res.status(403).json({ error: 'Hôte non autorisé' });
  const origin = req.headers.origin;
  if (origin && !LOCAL.test(origin.replace(/^https?:\/\//, ''))) return res.status(403).json({ error: 'Origine non autorisée' });
  next();
});
// JSON tolérant : sous Windows, certains clients (curl) envoient du Windows-1252 au lieu d'UTF-8.
const utf8 = new TextDecoder('utf-8', { fatal: true });
const cp1252 = new TextDecoder('windows-1252');
app.use(express.raw({ type: () => true, limit: '5mb' }));
app.use((req, _res, next) => {
  const buf = req.body as Buffer;
  if (!Buffer.isBuffer(buf) || !buf.length) { req.body = {}; return next(); }
  let text: string;
  try { text = utf8.decode(buf); } catch { text = cp1252.decode(buf); }
  try { req.body = JSON.parse(text.replace(/^\uFEFF/, '')); next(); }
  catch { next(Object.assign(new Error('JSON invalide'), { type: 'entity.parse.failed' })); }
});

app.use('/api/projects', projects);
app.use('/api/dashboard', dashboard);
app.use('/api', entities);
app.use('/api', locations);
app.use('/api', github);
app.use('/api/skill', skill);
app.use('/api', memory);
app.use('/api/ai', ai);
app.use('/api/backups', backups);
app.use('/api/assistant', assistant);
app.use('/api/update', update);
app.get('/api/proposals', wrap((req) => all(`SELECT pr.*, p.name project_name FROM proposals pr LEFT JOIN projects p ON p.id=pr.project_id
  WHERE (? = '' OR pr.status = ?) ORDER BY pr.id DESC LIMIT 100`, String(req.query.status ?? ''), String(req.query.status ?? '')).map(proposalOut)));
app.post('/api/restart', wrap(() => scheduleRestart())); // interface seulement (Host/Origin vérifiés), pas l'API IA
app.post('/api/proposals/:id/accept', wrap((req) => decideProposal(id(req.params.id), true, req.body?.reason)));
app.post('/api/proposals/:id/reject', wrap((req) => decideProposal(id(req.params.id), false, req.body?.reason)));
app.get('/api/settings', wrap(() => ({ app_version: APP_VERSION, beta: /-(beta|rc|alpha)/.test(APP_VERSION), token_path: TOKEN_PATH, api: `http://127.0.0.1:${PORT}/api/ai`, pending_proposals: get("SELECT COUNT(*) n FROM proposals WHERE status='pending'")!.n })));
app.use('/api', (_req, res) => res.status(404).json({ error: 'Endpoint inconnu. Voir GET /api/ai/help' }));
app.use(errorHandler);

const dist = path.resolve('dist');
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

token();
startAutoSync();
try { autoBackup(); } catch (e) { console.error('Sauvegarde automatique impossible :', e); }
app.listen(PORT, HOST, () => { writeDiscovery(`http://${HOST}:${PORT}`, TOKEN_PATH); console.log(`Project Hub → http://${HOST}:${PORT}  (jeton API Claude : ${TOKEN_PATH})`); });
