// Installation du skill Project Hub dans Claude Code (~/.claude/skills/project-hub).
// - Ne touche jamais aux données de Project Hub ni aux projets suivis.
// - Un manifeste (.project-hub-skill.json) mémorise l'empreinte de chaque fichier installé :
//   un fichier modifié par l'utilisateur n'est jamais écrasé sans son choix explicite.
// - Toute mise à jour, réinstallation ou désinstallation est précédée d'une copie restaurable
//   dans data/skill-backups/.
import { Router } from 'express';
import { z } from 'zod';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, rmdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { DATA_DIR, log } from './db.ts';
import { wrap, parse, HttpError } from './http.ts';
import { API_VERSION } from './version.ts';

const NAME = 'project-hub';
const MANIFEST = '.project-hub-skill.json';
export const SKILL_SRC = path.resolve(process.env.PH_SKILL_SRC ?? path.join('skill', NAME));
const BACKUPS = path.join(DATA_DIR, 'skill-backups');

export function claudeDir() {
  // Claude Code honore CLAUDE_CONFIG_DIR ; sinon ~/.claude (C:\Users\<nom>\.claude sous Windows).
  return path.resolve(process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), '.claude'));
}
const target = () => path.join(claudeDir(), 'skills', NAME);
const sha = (p: string) => createHash('sha256').update(readFileSync(p)).digest('hex');

function files(root: string): string[] {
  const out: string[] = [];
  const visit = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (e.name !== '__pycache__') visit(p); }
      else if (e.name !== MANIFEST) out.push(path.relative(root, p).split(path.sep).join('/'));
    }
  };
  if (existsSync(root)) visit(root);
  return out.sort();
}

/** Version et API requise, lues dans l'en-tête YAML de SKILL.md (metadata.version / metadata.requires-api). */
function meta(dir: string) {
  const p = path.join(dir, 'SKILL.md');
  if (!existsSync(p)) return null;
  const head = readFileSync(p, 'utf8').split(/^---\s*$/m)[1] ?? '';
  const pick = (k: string) => head.match(new RegExp(`^\\s*${k}:\\s*["']?([^"'\\n]+)`, 'm'))?.[1]?.trim() ?? null;
  return { name: pick('name'), version: pick('version'), requires_api: Number(pick('requires-api') ?? 0) || null };
}

let pythonCache: string | null | undefined;
function python() {
  if (pythonCache !== undefined) return pythonCache;
  for (const cmd of process.platform === 'win32' ? ['py', 'python', 'python3'] : ['python3', 'python']) {
    try { pythonCache = execFileSync(cmd, ['--version'], { encoding: 'utf8', windowsHide: true, timeout: 5000 }).trim(); return pythonCache; } catch { /* suivant */ }
  }
  return (pythonCache = null);
}

export function status() {
  const t = target();
  const src = meta(SKILL_SRC);
  const manifestPath = path.join(t, MANIFEST);
  const present = existsSync(path.join(t, 'SKILL.md'));
  const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : null;
  const inst = present ? meta(t) : null;
  const modified: string[] = [], missing: string[] = [];
  if (manifest) for (const [rel, h] of Object.entries<string>(manifest.files)) {
    const p = path.join(t, rel);
    if (!existsSync(p)) missing.push(rel); else if (sha(p) !== h) modified.push(rel);
  }
  const extra = manifest ? files(t).filter((r) => !(r in manifest.files)) : [];
  const py = python();
  const apiOk = !src?.requires_api || src.requires_api <= API_VERSION;
  return {
    claude_dir: claudeDir(), claude_dir_exists: existsSync(claudeDir()), target: t,
    installed: present, managed: !!manifest, installed_version: inst?.version ?? null, installed_at: manifest?.installed_at ?? null,
    available_version: src?.version ?? null, update_available: !!(present && manifest && src?.version && inst?.version !== src.version),
    modified, missing, extra,
    compatibility: { ok: apiOk && !!py, api_version: API_VERSION, requires_api: src?.requires_api ?? null, python: py,
      problems: [...(!apiOk ? [`Le skill demande l'API ${src?.requires_api}, ce serveur fournit la ${API_VERSION}.`] : []), ...(!py ? ["Python 3 introuvable : le script ph.py du skill ne pourra pas s'exécuter (installer Python depuis python.org)."] : [])] },
    backups: listBackups(),
  };
}

function listBackups() {
  if (!existsSync(BACKUPS)) return [];
  return readdirSync(BACKUPS).filter((n) => /^[\w.-]+$/.test(n)).sort().reverse().slice(0, 20).map((n) => ({ name: n, version: meta(path.join(BACKUPS, n))?.version ?? null }));
}

function backup(label: string) {
  const t = target();
  if (!existsSync(t)) return null;
  const name = `${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}-${label}`;
  cpSync(t, path.join(BACKUPS, name), { recursive: true });
  return name;
}

function writeManifest(version: string | null, hashes: Record<string, string>, kept: string[]) {
  writeFileSync(path.join(target(), MANIFEST), JSON.stringify({ name: NAME, version, installed_at: new Date().toISOString(), files: hashes, kept_user_versions: kept }, null, 2));
}

const Mode = z.object({ mode: z.enum(['auto', 'keep', 'replace']).default('auto') });

/**
 * Installe ou met à jour.
 * auto : refuse (409) s'il y a des fichiers modifiés par l'utilisateur ou un skill du même nom non géré.
 * keep : met à jour le reste mais conserve les fichiers personnalisés.
 * replace : remplace tout (copie de sauvegarde préalable, restaurable).
 * Les fichiers ajoutés par l'utilisateur ne sont jamais supprimés.
 */
export function install(input: unknown) {
  const { mode } = parse(Mode, input ?? {});
  if (!existsSync(path.join(SKILL_SRC, 'SKILL.md'))) throw new HttpError(500, `Skill source introuvable : ${SKILL_SRC}`);
  const s = status();
  if (s.installed && !s.managed && mode !== 'replace') throw new HttpError(409, `Un skill « ${NAME} » non installé par Project Hub existe déjà dans ${s.target}. Choisir « remplacer » (une copie sera conservée).`);
  if (s.modified.length && mode === 'auto') throw Object.assign(new HttpError(409, `Fichiers personnalisés détectés : ${s.modified.join(', ')}. Choisir « conserver mes modifications » ou « remplacer ».`), { details: { modified: s.modified } });
  const saved = s.installed ? backup(s.managed ? `avant-${s.available_version === s.installed_version ? 'reinstallation' : 'maj'}` : 'non-gere') : null;
  const t = target();
  mkdirSync(t, { recursive: true });
  const keep = mode === 'keep' ? new Set(s.modified) : new Set<string>();
  const hashes: Record<string, string> = {};
  for (const rel of files(SKILL_SRC)) {
    const from = path.join(SKILL_SRC, rel), to = path.join(t, rel);
    hashes[rel] = sha(from);
    if (keep.has(rel)) continue;
    mkdirSync(path.dirname(to), { recursive: true });
    cpSync(from, to);
  }
  writeManifest(meta(SKILL_SRC)?.version ?? null, hashes, [...keep]);
  const v = meta(SKILL_SRC)?.version;
  log({ entity: 'skill', action: s.installed ? 'update' : 'install', summary: `Skill Claude Code ${s.installed ? 'mis à jour' : 'installé'} (v${v})${keep.size ? ` — personnalisations conservées : ${[...keep].join(', ')}` : ''}${saved ? ` — copie : ${saved}` : ''}` });
  return { ...status(), backup: saved, kept: [...keep] };
}

/** Retire les fichiers installés par Project Hub (copie préalable). Les fichiers ajoutés par l'utilisateur restent. */
export function uninstall() {
  const s = status();
  if (!s.installed && !s.managed) return s;
  if (!s.managed) throw new HttpError(409, `Le skill présent dans ${s.target} n'a pas été installé par Project Hub : il n'est pas supprimé.`);
  const saved = backup('avant-desinstallation');
  const t = target();
  const manifest = JSON.parse(readFileSync(path.join(t, MANIFEST), 'utf8'));
  for (const rel of Object.keys(manifest.files)) rmSync(path.join(t, rel), { force: true });
  rmSync(path.join(t, MANIFEST), { force: true });
  rmSync(path.join(t, 'scripts', '__pycache__'), { recursive: true, force: true });
  // Supprime les dossiers devenus vides, jamais un fichier de l'utilisateur.
  const prune = (d: string): boolean => {
    for (const e of readdirSync(d, { withFileTypes: true })) if (e.isDirectory()) prune(path.join(d, e.name));
    if (!readdirSync(d).length) { rmdirSync(d); return true; }
    return false;
  };
  prune(t);
  const left = existsSync(t) ? files(t) : [];
  log({ entity: 'skill', action: 'uninstall', summary: `Skill Claude Code désinstallé — copie : ${saved}${left.length ? ` — fichiers personnels conservés : ${left.join(', ')}` : ''}` });
  return { ...status(), backup: saved, kept: left };
}

export function restore(name: string) {
  if (!/^[\w.-]+$/.test(name) || !existsSync(path.join(BACKUPS, name, 'SKILL.md'))) throw new HttpError(404, 'Copie introuvable');
  const saved = backup('avant-restauration');
  const t = target();
  rmSync(t, { recursive: true, force: true });
  cpSync(path.join(BACKUPS, name), t, { recursive: true });
  log({ entity: 'skill', action: 'restore', summary: `Skill Claude Code restauré depuis ${name}${saved ? ` — copie de l'état précédent : ${saved}` : ''}` });
  return status();
}

export const skill = Router();
skill.get('/', wrap(() => status()));
skill.post('/install', wrap((req) => install(req.body)));
skill.post('/uninstall', wrap(() => uninstall()));
skill.post('/restore', wrap((req) => restore(String(req.body?.name ?? ''))));
