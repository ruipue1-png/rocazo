// Revisión de salud cada 15 minutos (y aviso por correo si algo pasa a rojo).
import { esInterno, json, latido } from '../_compartido/base.ts';
import { revisar } from '../_compartido/salud.ts';

Deno.serve(async (req) => {
  if (!esInterno(req)) return json({ ok: false, error: 'clave' }, 401);
  await latido('salud');
  return json({ ok: true, salud: await revisar() });
});
