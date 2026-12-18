// El reloj: cada minuto detecta carritos abandonados y avanza los flujos.
import { esInterno, evento, json, latido } from '../_compartido/base.ts';
import { avanzar, detectarCarritos } from '../_compartido/flujos.ts';

Deno.serve(async (req) => {
  if (!esInterno(req)) return json({ ok: false, error: 'clave' }, 401);
  const inicio = Date.now();
  try {
    await latido('reloj');
    const carritos = await detectarCarritos();
    const ejecuciones = await avanzar();
    return json({ ok: true, carritos, ejecuciones, ms: Date.now() - inicio });
  } catch (e) {
    await evento('error', 'reloj', { error: String((e as Error)?.message ?? e) });
    return json({ ok: false, error: String((e as Error)?.message ?? e) }, 500);
  }
});
