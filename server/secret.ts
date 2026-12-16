// Chiffrement local des secrets (jeton GitHub).
// Windows : DPAPI (lié à la session Windows de l'utilisateur), via PowerShell, données passées par stdin.
// Autres systèmes : AES-256-GCM avec une clé locale (data/secret.key, droits 600).
import { execFileSync } from 'node:child_process';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './db.ts';

const PS = (op: 'Protect' | 'Unprotect') =>
  `Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()); ` +
  `[Convert]::ToBase64String([Security.Cryptography.ProtectedData]::${op}($b,$null,'CurrentUser'))`;
const dpapi = (op: 'Protect' | 'Unprotect', b64: string) =>
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', PS(op)], { input: b64, encoding: 'utf8', windowsHide: true }).trim();

function key() {
  const p = path.join(DATA_DIR, 'secret.key');
  if (!existsSync(p)) writeFileSync(p, randomBytes(32).toString('hex'), { mode: 0o600 });
  return Buffer.from(readFileSync(p, 'utf8').trim(), 'hex');
}

export function encrypt(plain: string): string {
  if (process.platform === 'win32') return 'dpapi:' + dpapi('Protect', Buffer.from(plain, 'utf8').toString('base64'));
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return 'aes:' + Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64');
}

export function decrypt(stored: string): string {
  if (stored.startsWith('dpapi:')) return Buffer.from(dpapi('Unprotect', stored.slice(6)), 'base64').toString('utf8');
  if (stored.startsWith('aes:')) {
    const b = Buffer.from(stored.slice(4), 'base64');
    const d = createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
  }
  throw new Error('Format de secret inconnu');
}
