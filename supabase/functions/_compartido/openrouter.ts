// El cerebro: OpenRouter (formato de chat compatible con OpenAI). Docs: https://openrouter.ai/docs
// deno-lint-ignore-file no-explicit-any
import { env } from './base.ts';

const API = 'https://openrouter.ai/api/v1';

export type Uso = { entrada: number; salida: number; cache: number; costo: number };
export type Respuesta = { texto: string; herramientas: any[]; mensaje: any; fin: string; modelo: string; uso: Uso };

export class SinSaldo extends Error {}

export async function chat(op: {
  modelo: string;
  mensajes: any[];
  herramientas?: any[];
  esfuerzo?: string;
  maxTokens?: number;
}): Promise<Respuesta> {
  const cuerpo: any = {
    model: op.modelo,
    messages: op.mensajes,
    max_tokens: op.maxTokens ?? 2000, // regla 7: con tope, sin que el razonamiento se coma la respuesta
    reasoning: { effort: op.esfuerzo ?? 'low' },
    usage: { include: true },
  };
  if (op.herramientas?.length) {
    cuerpo.tools = op.herramientas;
    cuerpo.tool_choice = 'auto';
  }
  const res = await fetch(`${API}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env('OPENROUTER_API_KEY')}`,
      'Content-Type': 'application/json',
      'X-Title': 'CRM E2E',
    },
    body: JSON.stringify(cuerpo),
  });
  const texto = await res.text();
  if (res.status === 402 || texto.includes('openrouter_credits')) throw new SinSaldo(`OpenRouter sin saldo: ${texto.slice(0, 200)}`);
  if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${texto.slice(0, 300)}`);
  const j = JSON.parse(texto);
  if (j.error) throw new Error(`OpenRouter: ${j.error.message ?? JSON.stringify(j.error)}`);
  const choice = j.choices?.[0] ?? {};
  const u = j.usage ?? {};
  return {
    texto: typeof choice.message?.content === 'string' ? choice.message.content : '',
    herramientas: choice.message?.tool_calls ?? [],
    mensaje: choice.message ?? {},
    fin: choice.finish_reason ?? '',
    modelo: j.model ?? op.modelo,
    uso: {
      entrada: u.prompt_tokens ?? 0,
      salida: u.completion_tokens ?? 0,
      cache: u.prompt_tokens_details?.cached_tokens ?? 0,
      costo: Number(u.cost ?? 0),
    },
  };
}

/** Saldo disponible en dólares (no cuesta nada consultarlo). */
/**
 * Lo que de verdad queda para gastar: el saldo de la cuenta o el tope de la llave, lo que sea menor.
 * (Una llave con tope de US$2 se corta aunque la cuenta tenga más.)
 */
export async function saldo(): Promise<number | null> {
  const h = { Authorization: `Bearer ${env('OPENROUTER_API_KEY')}` };
  try {
    const [cuenta, llave] = await Promise.all([
      fetch(`${API}/credits`, { headers: h }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch(`${API}/key`, { headers: h }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]);
    const enCuenta = cuenta?.data ? Number(cuenta.data.total_credits) - Number(cuenta.data.total_usage) : null;
    const enLlave = llave?.data?.limit_remaining ?? null;
    const valores = [enCuenta, enLlave === null ? null : Number(enLlave)].filter((x): x is number => x !== null && Number.isFinite(x));
    return valores.length ? Math.min(...valores) : null;
  } catch { return null; }
}
