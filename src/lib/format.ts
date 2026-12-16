const rtf = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' });
export function ago(sqlDate?: string | null) {
  if (!sqlDate) return '—';
  const t = Date.parse(sqlDate.replace(' ', 'T') + 'Z');
  const s = (t - Date.now()) / 1000;
  const a = Math.abs(s);
  if (a < 60) return "à l'instant";
  if (a < 3600) return rtf.format(Math.round(s / 60), 'minute');
  if (a < 86400) return rtf.format(Math.round(s / 3600), 'hour');
  if (a < 86400 * 30) return rtf.format(Math.round(s / 86400), 'day');
  return new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}
export function date(sqlDate?: string | null) {
  if (!sqlDate) return '—';
  return new Date(Date.parse(sqlDate.replace(' ', 'T') + 'Z')).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}
export const plural = (n: number, one: string, many = one + 's') => `${n} ${n > 1 ? many : one}`;
