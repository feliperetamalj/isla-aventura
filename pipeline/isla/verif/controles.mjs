// Tabla minijuego × control, con las mismas funciones que la guía del sitio. El resultado sale del disco: NO va a git.
//   node pipeline/isla/verif/controles.mjs ~/wsr-assets-isla/input/minijuegos.json > ~/isla-verif/controles-por-minijuego.md
import { readFileSync } from 'node:fs';

globalThis.localStorage ??= { getItem: () => null, setItem() {} };
const { filasDe, NOMBRE_CONTROL, poseDe } = await import('../../../web/app/isla/shell/guia.js');

const datos = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const controles = Object.keys(NOMBRE_CONTROL);
const celda = (rol, c) => filasDe(rol, c, 'playstation').map((f) => `${f.que}: ${f.como.map((x) => x.t).join(' / ')}`).join('; ') || '—';
console.log(`| Minijuego | Rol | Se sostiene | ${Object.values(NOMBRE_CONTROL).join(' | ')} |\n|${'---|'.repeat(3 + controles.length)}`);
for (const [mg, m] of Object.entries(datos)) {
  for (const rol of m.roles) console.log(`| ${mg} ${m.nombre} | ${rol.rol} | ${poseDe(rol, 'wiimote')} | ${controles.map((c) => celda(rol, c)).join(' | ')} |`);
}
