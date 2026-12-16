import express from 'express';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { errorHandler } from './http.ts';
import { projects } from './routes/projects.ts';
import { dashboard } from './routes/dashboard.ts';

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
app.use(express.json({ limit: '5mb' }));

app.use('/api/projects', projects);
app.use('/api/dashboard', dashboard);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Endpoint inconnu. Voir GET /api/ai/help' }));
app.use(errorHandler);

const dist = path.resolve('dist');
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.listen(PORT, HOST, () => console.log(`Project Hub → http://${HOST}:${PORT}`));
