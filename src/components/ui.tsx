import { ReactNode, useEffect, useRef, createContext, useContext, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';

/* ── Statuts ──
   Un point coloré + libellé. Couleur seulement si porteuse d'information. */
type Tone = 'neutral' | 'accent' | 'ok' | 'warn' | 'bad' | 'muted';
const toneColor: Record<Tone, string> = {
  neutral: 'var(--text-2)', accent: 'var(--accent)', ok: 'var(--ok)', warn: 'var(--warn)', bad: 'var(--bad)', muted: 'var(--text-3)',
};
export function Status({ tone = 'neutral', children, hollow }: { tone?: Tone; children: ReactNode; hollow?: boolean }) {
  const c = toneColor[tone];
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] whitespace-nowrap" style={{ color: tone === 'muted' ? c : 'var(--text-2)' }}>
      <span className="size-[7px] rounded-full shrink-0" style={hollow ? { boxShadow: `inset 0 0 0 1.5px ${c}` } : { background: c }} />
      {children}
    </span>
  );
}

export function Pill({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  const bg: Record<Tone, string> = { neutral: 'var(--sunken)', accent: 'var(--accent-soft)', ok: 'var(--ok-soft)', warn: 'var(--warn-soft)', bad: 'var(--bad-soft)', muted: 'var(--sunken)' };
  return <span className="inline-flex items-center h-[20px] px-1.5 rounded-[4px] text-[12px] font-medium whitespace-nowrap" style={{ background: bg[tone], color: toneColor[tone] }}>{children}</span>;
}

/* ── Progression ── */
export function Progress({ value, tone = 'accent', width = 96 }: { value: number; tone?: Tone; width?: number }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className="h-[4px] rounded-full bg-[var(--line)] overflow-hidden" style={{ width }} role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
        <span className="block h-full rounded-full transition-[width] duration-300" style={{ width: `${value}%`, background: toneColor[tone] }} />
      </span>
      <span className="num text-[12px] text-text-2 w-[34px]">{value}%</span>
    </span>
  );
}

/** Barre segmentée : répartition par statut (ex. fonctionnalités). */
export function SegmentBar({ parts, height = 6 }: { parts: { value: number; color: string; label: string }[]; height?: number }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  if (!total) return <div className="rounded-full bg-[var(--line)]" style={{ height }} />;
  return (
    <div className="flex gap-[2px] rounded-full overflow-hidden" style={{ height }}>
      {parts.filter((p) => p.value).map((p) => (
        <div key={p.label} title={`${p.label} : ${p.value}`} style={{ flexGrow: p.value, background: p.color }} />
      ))}
    </div>
  );
}

/* ── Modale ── */
export function Modal({ open, onClose, title, children, footer, width = 520 }: {
  open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; width?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const dialogs = document.querySelectorAll('[role=dialog]');
      if (dialogs[dialogs.length - 1] === ref.current) onClose(); // seule la modale du dessus se ferme
    };
    window.addEventListener('keydown', onKey);
    setTimeout(() => ref.current?.querySelector<HTMLElement>('input,textarea,select,button')?.focus(), 0);
    return () => { window.removeEventListener('keydown', onKey); prev?.focus(); };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-[color-mix(in_srgb,var(--text)_28%,transparent)]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title}
        className="anim-in w-full bg-surface border border-line rounded-[8px] shadow-[0_16px_48px_-12px_rgba(0,0,0,.25)]" style={{ maxWidth: width }}>
        <div className="px-5 pt-4 pb-3 text-[15px] font-semibold">{title}</div>
        <div className="px-5 pb-4 max-h-[60vh] overflow-y-auto">{children}</div>
        {footer && <div className="px-5 py-3 border-t border-line flex justify-end gap-2 bg-sunken rounded-b-[8px]">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block mb-3.5">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="block mt-1 text-[12px] text-text-3">{hint}</span>}
    </label>
  );
}

/* ── États vides / erreur / chargement ── */
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="py-10 px-6 text-center">
      <div className="font-medium">{title}</div>
      {children && <div className="text-text-2 text-[13px] mt-1 max-w-[420px] mx-auto">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
export function ErrorState({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  return (
    <div className="m-6 p-4 border border-[var(--bad)]/30 bg-bad-soft rounded-md text-[13px]">
      <div className="font-medium text-bad">Impossible de charger les données</div>
      <div className="text-text-2 mt-0.5">{error.message}. Vérifiez que le serveur Project Hub est lancé.</div>
      {onRetry && <button className="btn btn-sm mt-3" onClick={onRetry}>Réessayer</button>}
    </div>
  );
}
export function Skeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="p-6 space-y-3" aria-busy="true" aria-label="Chargement">
      {Array.from({ length: rows }, (_, i) => <div key={i} className="h-4 rounded bg-sunken animate-pulse" style={{ width: `${90 - i * 12}%` }} />)}
    </div>
  );
}

/* ── Notifications (feedback après action) ── */
type Toast = { id: number; text: string; tone: 'ok' | 'bad' };
const ToastCtx = createContext<(text: string, tone?: 'ok' | 'bad') => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: 'ok' | 'bad' = 'ok') => {
    const id = Date.now() + Math.random();
    setItems((t) => [...t, { id, text, tone }]);
    setTimeout(() => setItems((t) => t.filter((x) => x.id !== id)), tone === 'bad' ? 6000 : 3000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className="anim-in flex items-center gap-2 px-3.5 py-2.5 rounded-md bg-[var(--text)] text-[var(--bg)] text-[13px] shadow-lg max-w-[380px]">
            <span className="size-[7px] rounded-full shrink-0" style={{ background: t.tone === 'ok' ? 'var(--ok)' : 'var(--bad)' }} />
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
