// ./salud — el semáforo del CRM en la terminal.
import { accion, gris, leerEnv, negrita, rojo, semaforo } from './comun.mjs';

const e = leerEnv();
if (!e?.CRM_CLAVE) { console.log(rojo('Primero corre ./instalar.')); process.exit(1); }
const r = await accion(e, 'revisar_salud');
if (!r.ok) { console.log(rojo(`No pude revisar: ${r.error}`)); process.exit(1); }
console.log(negrita('\nCRM E2E · salud\n'));
semaforo(r.salud.revisiones);
console.log(gris(`\nRevisado ${new Date(r.salud.revisado).toLocaleString('es-CL')}. Si algo está en rojo, busca el síntoma en docs/PREGUNTAS_FRECUENTES.md.\n`));
process.exit(r.salud.revisiones.some((x) => x.estado === 'rojo') ? 1 : 0);
