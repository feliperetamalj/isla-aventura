// Entrada «de jugador» para un minijuego, generada con la capa de entrada del SITIO (web/app/isla/input/entrada.js): teclas y puntero → muestras de
// 15 bytes por cuadro, según la pose y los botones de la tabla de controles (minijuegos.json, fuera de git). Salida: stdout = N × 15 bytes (cuadro 1…N).
//   node activo.mjs <mg> <cuadros> [F0] [tabla.json]
import fs from 'node:fs';
import os from 'node:os';
import { crearEntradaIsla } from '../../../web/app/isla/input/entrada.js';
import { crearTabla } from '../../../web/app/isla/input/tabla.js';

const [mgTxt, nTxt, f0Txt = '0', rutaTabla = '~/wsr-assets-isla/input/minijuegos.json'] = process.argv.slice(2);
const mg = +mgTxt, N = +nTxt, F0 = +f0Txt;   // F0: cuadro desde el que juega (los anteriores salen en cero)
const datos = JSON.parse(fs.readFileSync(rutaTabla.replace(/^~/, os.homedir()), 'utf8'));
const e = crearEntradaIsla({ asientos: 1, tabla: crearTabla(datos) });
e.fijarMinijuego(mg, 0);
const rol = e.minijuego, a = e.asiento(1);
const botones = new Set(rol.botones), movs = new Set(rol.mov), apunta = rol.pose === 'apuntar';
const salida = Buffer.alloc(N * 15);
let ciclo = 0;
const toque = (code) => { a.tecla(code, true); a.tecla(code, false); };
for (let c = 1; c <= N; c++) {
  if (c < F0) continue;
  const t = (c - F0) % 600;   // un ciclo de 10 s
  // apuntar: primero «Apunta a tu Mii y oprime A para comenzar» (el Mii está al centro, un poco arriba), luego barrer la pantalla
  if (apunta) {
    const listo = c - F0 < 3600, SITIOS = [[0, -0.11], [-0.52, -0.35], [0.52, -0.35], [-0.52, 0.35], [0.52, 0.35]];   // el icono sale al centro o en la esquina del asiento
    const p = listo ? SITIOS[Math.floor((c - F0) / 120) % 5] : [0.7 * Math.sin(c / 37), 0.5 * Math.sin(c / 53 + 1)];
    a.puntero(p[0], p[1]);
  }
  if (botones.has('A') && c % 24 === 0) toque('Enter');
  if (botones.has('B') && c % 40 === 0) toque('ShiftLeft');
  if (botones.has('1') && c % 8 === 0 && (c / 8) % 2 === 0) toque('KeyZ');
  if (botones.has('2') && c % 8 === 0 && (c / 8) % 2 === 1) toque('KeyX');
  if (botones.has('cruz') && c % 12 === 0) toque(['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'][(c / 12) % 4]);
  if (movs.has('agitar')) { const on = t % 90 < 60; if (on !== (a._ag ?? false)) { a.tecla('Space', on); a._ag = on; } }
  if (movs.has('inclinar')) { const fase = Math.floor(t / 90) % 4; const izq = fase === 0, der = fase === 2; if (izq !== (a._iz ?? false)) { a.tecla('KeyA', izq); a._iz = izq; } if (der !== (a._de ?? false)) { a.tecla('KeyD', der); a._de = der; } }
  if (movs.has('girar')) { const fase = Math.floor(t / 90) % 4; const q = fase === 0, e2 = fase === 2; if (q !== (a._q ?? false)) { a.tecla('KeyQ', q); a._q = q; } if (e2 !== (a._e ?? false)) { a.tecla('KeyE', e2); a._e = e2; } }
  e.paquete(1, c, 0).forEach((v, i) => { salida[(c - 1) * 15 + i] = v; });
}
process.stdout.write(salida);
