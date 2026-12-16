import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';

/** Chargement simple avec rechargement manuel et rafraîchissement global. */
const listeners = new Set<() => void>();
export const invalidate = () => listeners.forEach((l) => l());

export function useQuery<T = any>(url: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  const load = useCallback(() => {
    if (!url) return;
    const n = ++seq.current;
    api.get<T>(url).then(
      (d) => { if (n === seq.current) { setData(d); setError(null); setLoading(false); } },
      (e) => { if (n === seq.current) { setError(e); setLoading(false); } },
    );
  }, [url]);
  useEffect(() => { setLoading(true); load(); }, [load]);
  useEffect(() => { listeners.add(load); return () => { listeners.delete(load); }; }, [load]);
  return { data, error, loading, reload: load };
}
