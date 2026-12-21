// Fournisseurs de modèle pour l'assistant. Pour en changer : écrire un autre `Provider` et l'ajouter à PROVIDERS.
// La clé n'est transmise qu'en en-tête HTTP : jamais dans l'URL, un journal ou un message d'erreur.
import { HttpError } from './http.ts';

export type ToolDef = { name: string; description: string; parameters: Record<string, unknown> };
export type ToolCall = { id?: string; name: string; args: Record<string, unknown> };
export type Turn = { role: 'user' | 'assistant'; text: string };
export type ToolResult = { call: ToolCall; result: Record<string, unknown> };
export type Reply = { text: string; calls: ToolCall[] };

export type ChatOptions = { key: string; model: string; system: string; tools: ToolDef[]; history: Turn[] };
/** Un échange : `next()` envoie les résultats d'outils de la réponse précédente et lit la suivante. */
export type Chat = { next(results?: ToolResult[]): Promise<Reply> };

export type Provider = {
  id: string;
  label: string;
  /** Vérifie la clé et renvoie les modèles utilisables, le préféré en premier. */
  models(key: string): Promise<string[]>;
  chat(o: ChatOptions): Chat;
};

/* ── Google Gemini (API generateContent) ── */
const GEMINI = () => (process.env.PH_GEMINI_API ?? 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '');
const PREFERRED = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.1-flash-lite'];

async function gemini(key: string, path: string, body?: unknown): Promise<any> {
  let r: Response;
  try {
    r = await fetch(GEMINI() + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'x-goog-api-key': key, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(60_000),
    });
  } catch { throw new HttpError(502, 'Gemini injoignable (connexion Internet ?) ou réponse trop longue.'); }
  const data: any = await r.json().catch(() => null);
  if (r.ok && data) return data;
  const detail = String(data?.error?.message ?? '').split(key).join('***').slice(0, 300);
  if (r.status === 429) throw new HttpError(429, 'Quota gratuit Gemini atteint. Réessayez plus tard (le quota journalier repart à minuit, heure du Pacifique).');
  if (r.status === 401) throw new HttpError(409, 'Gemini refuse la clé. Une clé toute neuve peut mettre une minute à s’activer ; sinon, enregistrez-en une autre.');
  if (r.status === 403 || (r.status === 400 && /api[ _]key/i.test(detail))) throw new HttpError(409, `Gemini refuse la clé : ${detail || 'accès interdit'}`);
  if (r.status === 404) throw new HttpError(409, 'Ce modèle n’est plus disponible : choisissez-en un autre dans les réglages de l’assistant.');
  throw new HttpError(502, `Gemini a répondu ${r.status}${detail ? ' : ' + detail : ''}`);
}

export const geminiProvider: Provider = {
  id: 'gemini',
  label: 'Google Gemini',
  async models(key) {
    const data = await gemini(key, '/models?pageSize=200');
    const ids: string[] = (data.models ?? [])
      .filter((m: any) => m.supportedGenerationMethods?.includes('generateContent'))
      .map((m: any) => String(m.name).replace(/^models\//, ''))
      // Seuls les modèles « Flash » ont un palier gratuit ; les variantes image, audio… n'ont pas d'intérêt ici.
      .filter((m: string) => /^gemini-[\d.]+-flash(-lite)?$/.test(m));
    const rank = (m: string) => { const i = PREFERRED.indexOf(m); return i < 0 ? PREFERRED.length : i; };
    return ids.sort((a, b) => rank(a) - rank(b) || b.localeCompare(a));
  },
  chat({ key, model, system, tools, history }) {
    const contents: any[] = history.map((t) => ({ role: t.role === 'user' ? 'user' : 'model', parts: [{ text: t.text }] }));
    return {
      async next(results) {
        if (results?.length) {
          contents.push({ role: 'user', parts: results.map((x) => ({ functionResponse: { ...(x.call.id ? { id: x.call.id } : {}), name: x.call.name, response: x.result } })) });
        }
        const data = await gemini(key, `/models/${encodeURIComponent(model)}:generateContent`, {
          systemInstruction: { parts: [{ text: system }] },
          contents,
          tools: [{ functionDeclarations: tools.map((t) => ({ name: t.name, description: t.description, parametersJsonSchema: t.parameters })) }],
          store: false, // pas de journalisation de la requête côté Google
        });
        const c = data.candidates?.[0];
        const parts: any[] = c?.content?.parts ?? [];
        if (!parts.length) throw new HttpError(502, `Gemini n'a rien répondu (${data.promptFeedback?.blockReason ?? c?.finishReason ?? 'raison inconnue'}).`);
        // Le tour du modèle est renvoyé tel quel : les « thoughtSignature » doivent revenir intactes.
        contents.push(c.content);
        return {
          text: parts.filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('').trim(),
          calls: parts.filter((p) => p.functionCall).map((p) => ({ id: p.functionCall.id, name: String(p.functionCall.name), args: p.functionCall.args ?? {} })),
        };
      },
    };
  },
};

export const PROVIDERS: Record<string, Provider> = { gemini: geminiProvider };
