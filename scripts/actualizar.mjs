// ./actualizar — trae las mejoras de la plantilla y las instala. No toca tu conocimiento, tus flujos ni tus llaves:
// esos viven en tu base de datos y en .env.local, no en el código.
import { correr, gris, negrita, rojo } from './comun.mjs';

const remotos = correr('git', ['remote']).split(/\s+/);
if (!remotos.includes('plantilla')) {
  console.log('Primero conecta la plantilla original (una sola vez):');
  console.log(gris('  git remote add plantilla https://github.com/alexander-hub30/plantilla-crm-e2e.git'));
  process.exit(1);
}
if (correr('git', ['status', '--porcelain']).trim()) {
  console.log(rojo('Tienes cambios sin guardar. Pídele a Claude que haga commit y vuelve a correr ./actualizar.'));
  process.exit(1);
}
console.log(negrita('\nTrayendo mejoras de la plantilla…'));
correr('git', ['fetch', 'plantilla']);
const r = correr('git', ['merge', '--no-edit', 'plantilla/main'], { permitirError: true });
if (/CONFLICT/.test(r)) {
  console.log(rojo('Hay cambios tuyos que chocan con la plantilla. Pídele a Claude: "resuelve el conflicto de ./actualizar".'));
  process.exit(1);
}
console.log('Instalando…');
correr('node', ['scripts/instalar.mjs'], { silencioso: false });
