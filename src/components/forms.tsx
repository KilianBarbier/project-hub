import { ReactNode, useEffect, useState } from 'react';
import { api, ApiError } from '../lib/api';
import { invalidate } from '../lib/hooks';
import { Modal, Field, useToast } from './ui';

/** Description déclarative d'un champ de formulaire. */
export type FieldDef =
  | { key: string; label: string; type: 'text' | 'textarea' | 'mono'; placeholder?: string; hint?: string; half?: boolean; rows?: number }
  | { key: string; label: string; type: 'select'; options: [string, string][]; half?: boolean; hint?: string }
  | { key: string; label: string; type: 'checkbox'; hint?: string }
  | { key: string; label: string; type: 'multi'; options: [number, string][]; hint?: string };

export function EntityForm({ open, onClose, title, fields, initial, url, method, onSaved, extra, danger, successText }: {
  open: boolean; onClose: () => void; title: string; fields: FieldDef[]; initial: Record<string, any>;
  url: string; method: 'post' | 'patch'; onSaved?: (r: any) => void; extra?: ReactNode; successText: string;
  danger?: { label: string; url: string; confirm: string };
}) {
  const [f, setF] = useState<Record<string, any>>(initial);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const toast = useToast();
  useEffect(() => { if (open) { setF(initial); setErr(null); setConfirming(false); } }, [open]); // eslint-disable-line

  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true); setErr(null);
    try {
      const body: Record<string, any> = {};
      for (const d of fields) {
        let v = f[d.key];
        if (d.type === 'select' && (d.key.endsWith('_id') || d.key === 'depends_on')) v = v === '' || v == null ? null : Number(v);
        if (method === 'patch' && JSON.stringify(v) === JSON.stringify(initial[d.key])) continue;
        body[d.key] = v;
      }
      if (method === 'post' && initial.position != null) body.position = initial.position;
      const r = await api[method](url, body);
      toast(successText); invalidate(); onClose(); onSaved?.(r);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message + (Array.isArray(e.details) ? ' — ' + e.details.map((d: any) => d.message ?? d).join(', ') : '') : String(e));
    } finally { setBusy(false); }
  }
  async function remove() {
    if (!danger) return;
    try { await api.del(danger.url); toast('Supprimé'); invalidate(); onClose(); }
    catch (e: any) { setErr(e.message); }
  }

  const set = (k: string, v: any) => setF((x) => ({ ...x, [k]: v }));
  const rows: FieldDef[][] = [];
  for (const d of fields) {
    const last = rows[rows.length - 1];
    if ('half' in d && d.half && last?.length === 1 && 'half' in last[0] && last[0].half) last.push(d); else rows.push([d]);
  }

  return (
    <Modal open={open} onClose={onClose} title={title} width={600}
      footer={<>
        {danger && (confirming
          ? <span className="mr-auto flex items-center gap-2 text-[13px]">{danger.confirm}<button className="btn btn-sm btn-danger" onClick={remove}>Confirmer</button><button className="btn btn-sm btn-ghost" onClick={() => setConfirming(false)}>Non</button></span>
          : <button className="btn btn-ghost btn-danger mr-auto" onClick={() => setConfirming(true)}>{danger.label}</button>)}
        <button className="btn" onClick={onClose}>Annuler</button>
        <button className="btn btn-primary" onClick={() => submit()} disabled={busy}>Enregistrer</button>
      </>}>
      <form onSubmit={submit} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit(); }}>
        {rows.map((row, i) => (
          <div key={i} className={row.length > 1 ? 'grid grid-cols-2 gap-3' : ''}>
            {row.map((d) => <Input key={d.key} d={d} v={f[d.key]} set={(v) => set(d.key, v)} />)}
          </div>
        ))}
        {extra}
        {err && <div className="text-[13px] text-bad mt-1">{err}</div>}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function Input({ d, v, set }: { d: FieldDef; v: any; set: (v: any) => void }) {
  if (d.type === 'checkbox') return (
    <label className="flex items-start gap-2.5 mb-3.5 cursor-pointer">
      <input type="checkbox" className="mt-[3px] accent-[var(--accent)] size-4" checked={!!v} onChange={(e) => set(e.target.checked)} />
      <span><span className="text-[13.5px]">{d.label}</span>{d.hint && <span className="block text-[12px] text-text-3">{d.hint}</span>}</span>
    </label>
  );
  if (d.type === 'multi') return (
    <Field label={d.label} hint={d.hint}>
      <div className="border border-line-strong rounded-md max-h-[140px] overflow-y-auto divide-y divide-line">
        {d.options.length ? d.options.map(([id, l]) => (
          <label key={id} className="flex items-center gap-2 px-2.5 py-1.5 text-[13px] hover:bg-hover cursor-pointer">
            <input type="checkbox" className="accent-[var(--accent)]" checked={(v ?? []).includes(id)}
              onChange={(e) => set(e.target.checked ? [...(v ?? []), id] : (v ?? []).filter((x: number) => x !== id))} />
            {l}
          </label>
        )) : <div className="px-2.5 py-2 text-[12.5px] text-text-3">Aucune autre tâche</div>}
      </div>
    </Field>
  );
  return (
    <Field label={d.label} hint={'hint' in d ? d.hint : undefined}>
      {d.type === 'select' ? (
        <select className="select" value={v ?? ''} onChange={(e) => set(e.target.value)}>
          {d.options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      ) : d.type === 'textarea' ? (
        <textarea className="textarea" rows={d.rows ?? 3} value={v ?? ''} placeholder={d.placeholder} onChange={(e) => set(e.target.value)} />
      ) : (
        <input className={`input ${d.type === 'mono' ? 'num !text-[12.5px]' : ''}`} value={v ?? ''} placeholder={d.placeholder} onChange={(e) => set(e.target.value)} />
      )}
    </Field>
  );
}

export const opts = (m: Record<string, string>): [string, string][] => Object.entries(m);

/** Sélecteur de statut compact, utilisable directement dans un tableau. */
export function StatusSelect({ value, options, url, field = 'status', tones, onError }: {
  value: string; options: Record<string, string>; url: string; field?: string; tones: Record<string, string>; onError?: (m: string) => void;
}) {
  const toast = useToast();
  const color = `var(--${({ muted: 'text-3', neutral: 'text-2' } as any)[tones[value]] ?? tones[value]})`;
  return (
    <span className="relative inline-flex items-center">
      <span className="absolute left-2 size-[7px] rounded-full pointer-events-none" style={{ background: color }} />
      <select aria-label="Statut" value={value}
        className="appearance-none h-[26px] pl-[22px] pr-6 rounded-[5px] text-[13px] text-text-2 bg-transparent border border-transparent hover:border-line-strong hover:bg-surface focus:border-[var(--focus)] cursor-pointer bg-no-repeat bg-[right_6px_center] bg-[length:10px]"
        style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Cpath d='M2 4l3 3 3-3' fill='none' stroke='%238d8980' stroke-width='1.4'/%3E%3C/svg%3E\")" }}
        onChange={async (e) => {
          try { await api.patch(url, { [field]: e.target.value }); toast(`Statut : ${options[e.target.value]}`); invalidate(); }
          catch (err: any) { (onError ?? ((m: string) => toast(m, 'bad')))(err.message); }
        }}>
        {Object.entries(options).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
    </span>
  );
}

/** Barre de filtres segmentée. */
export function Segmented<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: [T, string, number?][] }) {
  return (
    <div className="inline-flex p-0.5 rounded-md bg-sunken border border-line" role="tablist">
      {items.map(([k, l, n]) => (
        <button key={k} role="tab" aria-selected={value === k} onClick={() => onChange(k)}
          className={`h-[26px] px-2.5 rounded-[4px] text-[13px] transition-colors ${value === k ? 'bg-surface text-text font-medium shadow-[0_0_0_1px_var(--line)]' : 'text-text-2 hover:text-text'}`}>
          {l}{n !== undefined && <span className="num text-[11.5px] text-text-3 ml-1.5">{n}</span>}
        </button>
      ))}
    </div>
  );
}
