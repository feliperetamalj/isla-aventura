// clasificarIsla (net/simwasm.js) sobre una memoria sintética con las estructuras del MAPA (§ 4, § 5.1, ejemplo de los resultados):
// el ejemplo observado en Dolphin (gana J3, J1 y J2 empatan a 28 casillas, J4 a 33) y controles negativos que deben dar null.
import test from 'node:test';
import assert from 'node:assert/strict';
import { clasificarIsla, clasificarMinijuego } from './simwasm.js';

function memoria({ estado = 22, fin = 1, modo = 0, nombre = 'mr001', ganador = 2, victoria = 1, distancia = [28, 28, 0, 33] } = {}) {
  const m = new Map(), w32 = (p, v) => m.set(p, ['u32', v >>> 0]), w8 = (p, v) => m.set(p, ['u8', v]);
  const N = 0x80500000, O = 0x80500100, BSS = 0x80500200, S = 0x80500300, T = 0x80500400, B = 0x80500800, G = 0x80500c00, L = 0x80501000;
  const fichas = [0x80502000, 0x80502400, 0x80502800, 0x80502c00];
  w32(0x80231d6c, modo); w32(0x802f5d9c, N); w32(N, O); w8(N + 4, nombre.length);
  [...nombre].forEach((c, i) => w8(N + 5 + i, c.charCodeAt(0)));
  w32(O + 12, 0x80500f00); w32(0x800030c8, 0x80500f00);   // el REL de la escena, enlazado (primero de la lista)
  w32(O + 0x10, BSS); w32(BSS + 0x14, S); w32(S + 0x1c8, T); w32(T + 0x1bc, estado); w32(T + 0x1d4, B);
  w8(B + 0xe8, fin); w32(B + 0x98, G); w32(B + 0x11c, fichas[ganador]);
  w32(G + 0x1c0, L); w32(G + 0x1c4, 4);
  fichas.forEach((f, i) => { w32(L + 4 * i, f); w32(f + 0x2dc, i); w8(f + 0x326, i === ganador ? victoria : 0); w32(G + 0x1f4 + 4 * i, distancia[i]); });
  return (p, n) => { const v = m.get(p); if (!v) return 0; return n === 1 ? v[1] & 0xff : v[1] | 0; };
}

test('resultados de Isla: ganador primero, empates compartidos, puestos por asiento', () => {
  assert.deepEqual(clasificarIsla(memoria()), { orden: [2, 0, 1, 3], puesto: [2, 2, 1, 4], distancia: [28, 28, 0, 33] });
});

test('fuera de los resultados o con datos incoherentes: null', () => {
  for (const caso of [{ estado: 21 }, { fin: 0 }, { modo: 1 }, { nombre: 'mr002' }, { nombre: 'menu1' }, { victoria: 0 }]) assert.equal(clasificarIsla(memoria(caso)), null, JSON.stringify(caso));
  assert.equal(clasificarIsla(() => 0), null, 'memoria vacía');
});

// un minijuego suelto (Juego libre) en la escena inst: S+0x1c4 = 1 son las instrucciones, 0 los resultados
function suelto({ modo = 0x12, instrucciones = 0, grupo = [0, 1, 1, 1], puesto = [1, 0, 0, 0] } = {}) {
  const base = memoria({ modo, nombre: 'inst' }), S = 0x80503000, m = new Map([[0x80500208, S], [S + 0x1bc, 0x80503400], [S + 0x1c4, instrucciones], [0x80235d8c, 304], [0x80235d90, 2]]);
  for (let i = 0; i < 4; i++) { m.set(0x80231984 + 0x30 * i, grupo[i]); m.set(0x802319a8 + 0x30 * i, puesto[i]); }
  return (p, n) => m.get(p) ?? base(p, n);
}

test('un minijuego suelto: puestos desde 1 y null para quien mira el duelo', () => {
  assert.deepEqual(clasificarMinijuego(suelto()), { puesto: [2, 1, 1, 1] });
  assert.deepEqual(clasificarMinijuego(suelto({ grupo: [0, 1, -1, -1], puesto: [0, 1, 0, 0] })), { puesto: [1, 2, null, null] });
  for (const caso of [{ modo: 0 }, { instrucciones: 1 }]) assert.equal(clasificarMinijuego(suelto(caso)), null, JSON.stringify(caso));
  assert.equal(clasificarMinijuego(memoria()), null, 'la partida de Isla');
});

test('un minijuego suelto termina cuando sus resultados ya se vieron un rato', async () => {
  const { simWasm } = await import('./simwasm.js');
  const sim = simWasm({ _malloc: () => 0, HEAPU8: new Uint8Array(64), _wp_entrada() {}, _wp_cuadro() {}, _wp_leer: suelto(),
    _wp_escribir8() {}, _wp_guardar() {}, _wp_restaurar() {}, _wp_olvidar_antes() {}, _wp_exportar() {}, _wp_exportado() {}, _wp_importar() {} });
  let n = 0;
  while (!sim.fin() && n < 1000) { sim.cuadro([null, null, null, null]); n++; }
  assert.ok(n >= 300 && n < 310, `terminó a los ${n} cuadros`);
  assert.deepEqual(sim.fin().puesto, [2, 1, 1, 1]);
});

// isla-re-astra 23-12 04:24: el resultado ya visto viaja en la instantánea (si el estado 22 terminó antes de la foto, quien la carga vota igual)
test('exportar/importar conserva el resultado', async () => {
  const { simWasm } = await import('./simwasm.js');
  const leer = memoria();
  const M = () => {
    const HEAPU8 = new Uint8Array(256);
    return { HEAPU8, _malloc: () => 128, _free() {}, _wp_entrada() {}, _wp_escribir8() {}, _wp_cuadro() {}, _wp_leer: leer, _wp_guardar: () => 0, _wp_restaurar() {}, _wp_olvidar_antes() {},
      _wp_exportar: () => { HEAPU8.set([7, 8, 9], 64); return 3; }, _wp_exportado: () => 64, _wp_importar(p, n) { this.importado = [...HEAPU8.subarray(p, p + n)]; } };
  };
  const origen = simWasm(M()), Mr = M(), destino = simWasm({ ...Mr, _wp_leer: () => 0, _wp_arranque_estado: () => 1 });
  destino.importar(origen.exportar());
  assert.equal(destino.tapado(), true, 'sin foto avanzada todavía se espera el arranque');
  origen.cuadro([null, null, null, null]);
  destino.importar(origen.exportar());
  assert.equal(destino.tapado(), false, 'al volver a mitad de partida ya no se silencia el juego');
  assert.deepEqual(destino.fin(), { orden: [2, 0, 1, 3], puesto: [2, 2, 1, 4], distancia: [28, 28, 0, 33] });
  assert.equal(destino.cuadroActual, 1);
});

// las texturas de una sola vez (caras, fondos) están solo en la GPU: van detrás del estado, y quien no las conoce carga el estado igual
test('la instantánea lleva las texturas copiadas de la pantalla y las carga después del estado', async () => {
  const { simWasm } = await import('./simwasm.js');
  const motor = (nuevo = true) => {
    const HEAPU8 = new Uint8Array(512), hecho = [];
    const M = { hecho, HEAPU8, _malloc: () => 256, _free() {}, _wp_entrada() {}, _wp_escribir8() {}, _wp_cuadro() {}, _wp_leer: () => 0, _wp_guardar: () => 0, _wp_restaurar() {}, _wp_olvidar_antes() {},
      _wp_exportar: () => { HEAPU8.set([7, 8, 9], 64); return 3; }, _wp_exportado: () => 64, _wp_importar(p, n) { hecho.push(['estado', ...HEAPU8.subarray(p, p + n)]); } };
    if (nuevo) Object.assign(M, { _wp_copias_exportar: () => { HEAPU8.set([1, 2, 3, 4], 128); return 4; }, _wp_copias_exportadas: () => 128, _wp_copias_importar(p, n) { hecho.push(['copias', ...HEAPU8.subarray(p, p + n)]); } });
    return M;
  };
  const casos = [[{}, true, true], [{ copias: async () => Uint8Array.of(1, 2, 3, 4) }, true, true], [{ copias: () => null }, true, false], [{}, false, false]];
  for (const [opciones, nuevo, lleva] of casos) {
    const origen = simWasm(motor(nuevo), opciones), b = new Uint8Array(await new Blob([].concat(await origen.conCopias(origen.exportar()))).arrayBuffer());
    for (const conoce of [true, false]) {
      const M = motor(conoce);
      simWasm(M).importar(b);
      assert.deepEqual(M.hecho, [['estado', 7, 8, 9], ...(lleva && conoce ? [['copias', 1, 2, 3, 4]] : [])]);
    }
  }
});

test('arranque directo: no suena hasta que el tablero está enlazado', async () => {
  const { simWasm } = await import('./simwasm.js');
  let estado = 1, leer = () => 0;
  const sim = simWasm({ _malloc: () => 0, HEAPU8: new Uint8Array(64), _wp_entrada() {}, _wp_cuadro() {}, _wp_leer: (d, n) => leer(d, n), _wp_arranque_estado: () => estado,
    _wp_escribir8() {}, _wp_guardar() {}, _wp_restaurar() {}, _wp_olvidar_antes() {}, _wp_exportar() {}, _wp_exportado() {}, _wp_importar() {} }, { audio: () => ['pcm'] });
  const paso = () => { sim.cuadro([null, null, null, null]); return sim.sonido().length; };
  assert.equal(paso(), 0, 'esperando');
  estado = 2;
  assert.equal(paso(), 0, 'hecho, tablero sin enlazar');
  leer = memoria();   // escena mr001
  assert.equal(paso(), 1, 'tablero');
});

test('acelerómetro extra: wp_entrada_acel en cada cuadro con las muestras de cada asiento', async () => {
  const { simWasm } = await import('./simwasm.js');
  const HEAPU8 = new Uint8Array(512), vistos = [];
  const sim = simWasm({ _malloc: () => 16, HEAPU8, _wp_entrada() {}, _wp_cuadro() {}, _wp_leer: () => 0, _wp_escribir8() {}, _wp_guardar: () => 0, _wp_restaurar() {}, _wp_olvidar_antes() {},
    _wp_exportar: () => 0, _wp_exportado: () => 0, _wp_importar() {}, _wp_entrada_acel: (s, p, n) => vistos.push([s, p % 2, n, [...HEAPU8.subarray(p, p + 6 * n)]]) });
  const agitando = new Uint8Array(21).fill(0); agitando.set([1, 2, 3, 4, 5, 6], 15);
  sim.cuadro([new Uint8Array(15), agitando, null, null]);
  assert.deepEqual(vistos, [[0, 0, 0, []], [1, 0, 1, [1, 2, 3, 4, 5, 6]], [2, 0, 0, []], [3, 0, 0, []]]);
});

test('copias de la pantalla sin dibujar: avisa la de una sola vez, no las que se repiten', async () => {
  const { simWasm } = await import('./simwasm.js');
  let dibujar = 1, saltadas = 0, copia = 0;
  const sim = simWasm({ _malloc: () => 0, HEAPU8: new Uint8Array(64), _wp_entrada() {}, _wp_leer: () => 0, _wp_dibujar: (v) => { dibujar = v; }, _wp_cuadro() { if (!dibujar) saltadas += copia; },
    _wp_copias_saltadas: () => saltadas, _wp_escribir8() {}, _wp_guardar() {}, _wp_restaurar() {}, _wp_olvidar_antes() {}, _wp_exportar() {}, _wp_exportado() {}, _wp_importar() {} });
  const cuadro = (n, dibuja = false) => { copia = n; sim.cuadro([null, null, null, null], false, dibuja); return sim.perdio(); };
  assert.equal(cuadro(0), false);
  assert.equal(cuadro(1), true, 'un fondo');
  assert.equal(cuadro(1, true), false, 'dibujado no se pierde nada');
  for (let i = 0; i < 8; i++) cuadro(i % 2);   // a 30 cuadros por segundo: uno sí y uno no
  assert.equal(cuadro(1), false, 'la de siempre');
  assert.equal(cuadro(2), true, 'la de siempre y un fondo');
});
