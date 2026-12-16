export class ApiError extends Error {
  constructor(public status: number, message: string, public details?: any) { super(message); }
}

async function req<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch('/api' + url, {
    method,
    headers: body !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error ?? `Erreur ${res.status}`, data?.details);
  return data as T;
}

export const api = {
  get: <T = any>(u: string) => req<T>('GET', u),
  post: <T = any>(u: string, b?: unknown) => req<T>('POST', u, b ?? {}),
  patch: <T = any>(u: string, b: unknown) => req<T>('PATCH', u, b),
  put: <T = any>(u: string, b: unknown) => req<T>('PUT', u, b),
  del: <T = any>(u: string) => req<T>('DELETE', u),
};
