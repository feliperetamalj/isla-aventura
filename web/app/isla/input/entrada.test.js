import test from 'node:test';
import assert from 'node:assert/strict';
import { crearEntradaIsla, BIT, CRUZ_LADO, SACUDIDA_BIT, CUADROS_SACUDIDA, agitaCon } from './entrada.js';
import { irDePuntero } from './ir.js';
import { registroWpad, BOTON, IR_NINGUNO } from '../../golf/sim/wsr/wpad.js';
import { dsuDeMuestra } from '../../golf/input/celular.js';
import { crearTabla } from './tabla.js';

const ver = (r) => new DataView(r.buffer, r.byteOffset, r.byteLength);
const botones = (r) => ver(r).getUint16(0);
const acc = (r) => [ver(r).getInt16(2) + 512, ver(r).getInt16(4) + 512, ver(r).getInt16(6) + 512];   // cuentas del acelerómetro (cero 512)
const hex = (r, a, b) => Buffer.from(r.subarray(a, b)).toString('hex');
const T0 = 1000;

test('un reporte por muestra, 3, 3, 4 por cuadro (200 Hz sobre 60 Hz), de 0x40 bytes con MotionPlus', () => {
  const e = crearEntradaIsla();
  const n = [0, 1, 2, 3, 4, 5].map((c) => e.reportes(1, c, T0).length);
  assert.deepEqual(n, [3, 3, 4, 3, 3, 4]);
  for (const r of e.reportes(1, 6, T0)) { assert.equal(r.length, 0x40); assert.equal(r[0x28], 5); }
});

test('mismo cuadro = mismo resultado (la VM lo repite al hacer rollback)', () => {
  const e = crearEntradaIsla();
  e.asiento(1).boton('A', true);
  const a = e.reportes(1, 10, T0);
  e.asiento(1).boton('B', true);
  assert.equal(e.reportes(1, 10, T0), a);
  assert.equal(botones(e.reportes(1, 11, T0)[0]), BOTON.A | BOTON.B);
});

test('botones: cada nombre del celular pone su bit WPAD, y varias fuentes cuentan como una', () => {
  const e = crearEntradaIsla(), a = e.asiento(1);
  const esperado = { A: 0x0800, B: 0x0400, ONE: 0x0200, TWO: 0x0100, PLUS: 0x0010, MINUS: 0x1000, HOME: 0x8000, UP: 0x0008, DOWN: 0x0004, LEFT: 0x0001, RIGHT: 0x0002 };
  assert.deepEqual(Object.fromEntries(Object.entries(BIT)), esperado);
  let c = 0;
  for (const [nombre, bit] of Object.entries(esperado)) {
    a.boton(nombre, true);
    assert.equal(botones(e.reportes(1, c++, T0)[0]), bit, nombre);
    a.boton(nombre, false);
  }
  a.boton('A', true); a.boton('A', true); a.boton('A', false);   // teclado y mando a la vez; suelta uno: sigue apretado
  assert.equal(botones(e.reportes(1, c++, T0)[0]), BOTON.A);
  a.boton('A', false);
  assert.equal(botones(e.reportes(1, c++, T0)[0]), 0);
});

test('un toque corto (toque) dura 4 cuadros', () => {
  const e = crearEntradaIsla(), a = e.asiento(2);
  a.toque('TWO');
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((c) => botones(e.reportes(2, c, T0)[0])), [0x100, 0x100, 0x100, 0x100, 0, 0]);
});

test('cruceta de pantalla: en vertical es la del mando; en un minijuego de lado se gira (ARRIBA = DERECHA del mando…) y soltar suelta el mismo bit', () => {
  const e = crearEntradaIsla(), a = e.asiento(1);
  a.cruz('arriba', true);
  assert.equal(botones(e.reportes(1, 0, T0)[0]), BOTON.arriba);
  a.cruz('arriba', false);
  e.fijarPose('lado');
  let c = 1;
  for (const [dir, nombre] of Object.entries(CRUZ_LADO)) {
    a.cruz(dir, true);
    assert.equal(botones(e.reportes(1, c++, T0)[0]), BIT[nombre], dir);
    e.fijarPose('vertical');   // cambia la pose con la flecha apretada: suelta el bit que apretó
    a.cruz(dir, false);
    assert.equal(botones(e.reportes(1, c++, T0)[0]), 0, `${dir} suelto`);
    e.fijarPose('lado');
  }
  assert.deepEqual(Object.values(CRUZ_LADO).sort(), ['DOWN', 'LEFT', 'RIGHT', 'UP']);
});

test('IR: el puntero sale como los dos LED de la barra de Dolphin; sin puntero no hay puntos', () => {
  const e = crearEntradaIsla(), a = e.asiento(1);
  assert.equal(hex(e.reportes(1, 0, T0)[0], 8, 0x28), IR_NINGUNO);
  a.puntero(0.3, -0.4);
  for (const r of e.reportes(1, 1, T0)) assert.equal(hex(r, 8, 0x28), irDePuntero(0.3, -0.4));
  a.puntero(null);
  assert.equal(hex(e.reportes(1, 2, T0)[0], 8, 0x28), IR_NINGUNO);
});

test('sin celular: reposo = Wii Remote con la cara arriba (0, 0, 1 g) y la fila DSU de wpad.js', () => {
  const e = crearEntradaIsla();
  const r = e.reportes(1, 0, T0)[0];
  assert.deepEqual(acc(r), [512, 512, 0x268]);   // 1 g = 0x268 − 0x200 = 104 sobre el cero (y sin los dos bits bajos de z)
  assert.equal(hex(r, 0, 0x40), hex(registroWpad({ acc: [0, -1, 0], giro: [0, 0, 0], botones: 0, ir: IR_NINGUNO }), 0, 0x40));
});

test('inclinar de lado: derecha sube la punta (y −), adelante baja el borde de la tele (x +); a 45° la gravedad se reparte', () => {
  const e = crearEntradaIsla(), a = e.asiento(1);
  e.fijarPose('lado');
  a.inclinar(1, 0);
  const [x, y, z] = acc(e.reportes(1, 0, T0)[0]);
  assert.equal(x, 512);
  assert.ok(y < 512 - 60 && y > 512 - 80, `y=${y}`);   // sin 45° · 104 ≈ 73
  assert.ok(z > 0x200 + 60 && z < 0x200 + 80, `z=${z}`);
  a.inclinar(0, 1);
  assert.ok(acc(e.reportes(1, 1, T0)[0])[0] > 512 + 60);
});

test('agitar sostenido pasa de 2 g de pico y al soltar vuelve a reposo; sacudir() da un ciclo completo y para', () => {
  const e = crearEntradaIsla(), a = e.asiento(1);
  const z = (c) => e.reportes(1, c, T0).map((r) => acc(r)[2]);
  a.agitar(true);
  const durante = Array.from({ length: 12 }, (_, c) => z(c)).flat();
  assert.ok(Math.max(...durante) - Math.min(...durante) > 4 * 104, 'ida y vuelta de más de 2 g');
  a.agitar(false);
  assert.deepEqual(z(12), [0x268, 0x268, 0x268]);
  a.sacudir();
  const ciclo = Array.from({ length: CUADROS_SACUDIDA }, (_, c) => z(20 + c)).flat();
  assert.ok(Math.max(...ciclo) - Math.min(...ciclo) > 4 * 104, 'un ciclo de ida y vuelta');
  assert.deepEqual(z(40), [0x268, 0x268, 0x268], 'y vuelve a reposo');
});

test('celular: sus muestras salen todas, en orden y una por registro, con las cuentas del Wii Remote emulado; sus botones se suman a los de otras fuentes', () => {
  const e = crearEntradaIsla(), a = e.asiento(1);
  const muestras = Array.from({ length: 60 }, (_, i) => [0, 0, 3, 0.02 * Math.sin(i / 3), -0.5 - 0.006 * i, 0.8, 0, 0, 0, 1]);
  a.rm({ t: 'rm', k: 'btn', b: 'ONE', down: true });
  a.rm({ t: 'rm', k: 'smp', ts: 0, s: muestras }, T0);
  a.boton('A', true);   // el teclado a la vez
  const salida = [];
  for (let c = 0; c < 20; c++) salida.push(...e.reportes(1, c, T0 + c * 16));
  // (con el mando quieto y sin botones la cola bota muestras viejas para no acumular demora; en movimiento no bota ninguna)
  const esperada = (m) => acc(registroWpad({ acc: dsuDeMuestra({ w: [m[0], m[1], m[2]], a: [m[3], m[4], m[5]] }).slice(0, 3), giro: [0, 0, 0], botones: 0, ir: IR_NINGUNO }));
  const ini = salida.findIndex((r) => acc(r).join() === esperada(muestras[0]).join());
  assert.ok(ini >= 0 && ini <= 6, `la primera muestra sale tras el colchón (${ini})`);   // antes, reposo mientras se junta COLA
  salida.slice(ini, ini + muestras.length).forEach((r, i) => assert.deepEqual(acc(r), esperada(muestras[i]), `muestra ${i}`));
  assert.equal(botones(salida[ini]), BOTON.uno | BOTON.A);
  a.rm({ t: 'rm', k: 'btn', b: 'ONE', down: false });
  a.rm({ t: 'rm', k: 'smp', ts: 0, s: muestras.slice(0, 12) }, T0 + 400);
  const despues = e.reportes(1, 21, T0 + 420).concat(e.reportes(1, 22, T0 + 436));
  assert.ok(despues.every((r) => botones(r) === BOTON.A), 'soltar el 1 del celular lo suelta');
});

test('celular que deja de mandar: pasa al gesto sintético y se descarta lo viejo', () => {
  const e = crearEntradaIsla(), a = e.asiento(1);
  a.rm({ t: 'rm', k: 'smp', ts: 0, s: Array.from({ length: 30 }, () => [0, 0, 0, 0, -1, 0, 0, 0, 0, 1]) }, T0);
  for (let c = 0; c < 6; c++) e.reportes(1, c, T0 + c * 16);
  const r = e.reportes(1, 40, T0 + 2000)[0];   // 2 s sin muestras
  assert.deepEqual(acc(r), [512, 512, 0x268]);
});

test('cuatro asientos independientes', () => {
  const e = crearEntradaIsla({ asientos: 4 });
  for (let i = 1; i <= 4; i++) e.asiento(i).boton(['A', 'B', 'ONE', 'TWO'][i - 1], true);
  assert.deepEqual([1, 2, 3, 4].map((i) => botones(e.reportes(i, 0, T0)[0])), [0x800, 0x400, 0x200, 0x100]);
});

test('teclado: flechas = cruceta de pantalla, Enter = A, Shift = B, Z = 1, X = 2, M = −, y la repetición del teclado no cuenta', async () => {
  const { TECLAS } = await import('./entrada.js');
  const e = crearEntradaIsla(), a = e.asiento(1);
  const m = (c) => botones(e.reportes(1, c, T0)[0]);
  assert.ok(a.tecla('Enter', true) && a.tecla('Enter', true));   // el segundo keydown es la repetición
  assert.equal(m(0), BOTON.A);
  a.tecla('Enter', false);
  assert.equal(m(1), 0);
  let c = 2;
  for (const [code, bit] of [['ShiftLeft', BOTON.B], ['KeyZ', BOTON.uno], ['KeyX', BOTON.dos], ['KeyM', BOTON.menos], ['ArrowUp', BOTON.arriba], ['ArrowLeft', BOTON.izquierda]]) {
    a.tecla(code, true);
    assert.equal(m(c++), bit, code);
    a.tecla(code, false);
  }
  assert.equal(a.tecla('KeyP', true), false, 'una tecla que no es del juego no se toma');
  assert.ok(Object.keys(TECLAS).every((k) => /^(Arrow|Key|Enter|Shift|Space)/.test(k)));
  e.fijarPose('lado');
  a.tecla('ArrowUp', true);
  assert.equal(m(c), BOTON.derecha, 'en un minijuego de lado la flecha ↑ es el DERECHA del mando');
});

test('teclado: A/D inclinan, W/S inclinan adelante/atrás, Q/E giran y Espacio agita mientras se sostiene', () => {
  const e = crearEntradaIsla(), a = e.asiento(1);
  e.fijarPose('lado');
  let c = 0;
  const pasar = (n) => { let r; for (let i = 0; i < n; i++) r = e.reportes(1, c++, T0); return acc(r[0]); };   // la tecla inclina de a poco: 6° por cuadro
  a.tecla('KeyD', true);
  const poco = acc(e.reportes(1, c++, T0).at(-1))[1];
  assert.ok(poco < 512 && poco > 512 - 15, `un toque de un cuadro = 6° (y=${poco})`);
  const [, y, z] = pasar(12);
  assert.ok(y < 512 - 60, `y=${y}`); assert.ok(z < 0x268 - 20);
  a.tecla('KeyD', false); a.tecla('KeyA', true); a.tecla('KeyD', true);
  assert.deepEqual(pasar(12), [512, 512, 0x268], 'A y D a la vez se anulan');
  a.soltar();
  e.fijarPose('vertical');
  a.tecla('KeyE', true);
  assert.ok(pasar(12)[0] > 512 + 60, 'girar a la derecha carga el eje x');
  a.tecla('KeyE', false); pasar(12);
  a.tecla('Space', true);
  const z2 = Array.from({ length: 6 }, (_, i) => acc(e.reportes(1, 100 + i, T0)[0])[2]);
  assert.ok(Math.max(...z2) - Math.min(...z2) > 4 * 104);
  a.tecla('Space', false);
  assert.equal(acc(e.reportes(1, 130, T0)[0])[2], 0x268);
});

test('mouse: clic izquierdo = A, derecho = B; punteroDe lleva el cursor al −1…1 de la pantalla', async () => {
  const { punteroDe } = await import('./entrada.js');
  const e = crearEntradaIsla(), a = e.asiento(1);
  a.mouse(0, true); a.mouse(2, true); a.mouse(1, true);
  assert.equal(botones(e.reportes(1, 0, T0)[0]), BOTON.A | BOTON.B);
  a.mouse(0, false); a.mouse(2, false);
  const r = { left: 100, top: 50, width: 800, height: 400 };
  assert.deepEqual(punteroDe(500, 250, r), [0, 0]);
  assert.deepEqual(punteroDe(900, 50, r), [1, -1]);
  assert.deepEqual(punteroDe(-9999, 9999, r), [-2, 2]);
});

test('Joy-Con: su stick (UP/DOWN/LEFT/RIGHT con disp joycon) es una dirección de pantalla en minijuegos de lado; el Wii Remote real manda sus bits tal cual', () => {
  const e = crearEntradaIsla(), a = e.asiento(1);
  const mov = (n) => ({ t: 'rm', k: 'smp', ts: 0, s: Array.from({ length: n }, () => [0, 0, 3, 0, -1, 0, 0, 0, 0, 1]) });
  let c = 0, t = T0;
  const prueba = (b, disp, down = true) => {
    a.rm({ t: 'rm', k: 'smp', ts: 0, s: mov(12).s }, t);       // colchón para que el cuadro lea muestras
    a.rm({ t: 'rm', k: 'btn', b, down, disp }, t);
    a.rm(mov(40), t);
    let r = 0;
    for (let i = 0; i < 10; i++) { r = botones(e.reportes(1, c++, t)[0]); t += 16; }
    return r;
  };
  e.fijarPose('lado');
  assert.equal(prueba('UP', 'joycon'), BOTON.derecha, 'Joy-Con ↑ = DERECHA');
  prueba('UP', 'joycon', false);
  assert.equal(prueba('UP', 'wiimote'), BOTON.arriba, 'Wii Remote UP = UP');
  prueba('UP', 'wiimote', false);
  e.fijarPose('vertical');
  assert.equal(prueba('UP', 'joycon'), BOTON.arriba, 'de pie, sin rotar');
});

// minijuegos de prueba con números inventados (la tabla real sale del disco y no va a git)
const TABLA = crearTabla({
  9001: { tipo: '4', nombre: 'de prueba, de lado con cruceta', roles: [{ rol: 0, cont: 1, pose: 'lado', botones: ['cruz'], mov: [] }] },
  9002: { tipo: '4', nombre: 'de prueba, apunta', roles: [{ rol: 0, cont: 2, pose: 'apuntar', botones: ['A'], mov: [] }] },
  9003: { tipo: '1c3', nombre: 'de prueba, dos roles', roles: [{ rol: 0, cont: 3, pose: 'vertical', botones: ['A', 'B'], mov: [] }, { rol: 2, cont: 4, pose: 'lado', botones: ['2'], mov: ['inclinar'] }] },
  9004: { tipo: '4', nombre: 'de prueba, agita con A', roles: [{ rol: 0, cont: 5, pose: 'vertical', botones: ['A'], mov: ['agitar'] }] },
});

test('fijarMinijuego: la pose y los botones salen de la tabla; ui() es lo que recibe el celular; sin tabla o con uno que no está, como el tablero', () => {
  const e = crearEntradaIsla({ tabla: TABLA }), visto = [];
  const off = e.alCambiar((m) => visto.push(m?.mg ?? null));
  assert.deepEqual(e.ui(), { juego: 'isla', hold: 'vertical' });
  assert.equal(e.fijarMinijuego(9001), true);
  assert.deepEqual(e.ui(), { juego: 'isla', hold: 'lado' });
  assert.deepEqual(e.minijuego.botones, ['cruz']);
  e.asiento(1).cruz('arriba', true);
  assert.equal(botones(e.reportes(1, 0, T0)[0]), BOTON.derecha);
  e.fijarMinijuego(9002);
  assert.equal(e.ui().hold, 'apuntar');
  e.fijarMinijuego(9003, 2);
  assert.equal(e.minijuego.rol, 2);
  assert.equal(e.fijarMinijuego(1234), false, 'un minijuego que no está en la tabla');
  assert.equal(e.minijuego, null);
  e.fijarMinijuego(null);
  assert.deepEqual(visto, [9001, 9002, 9003, null, null]);
  off();
  e.fijarMinijuego(9001);
  assert.equal(visto.length, 5, 'sin oyente no avisa');
  const sin = crearEntradaIsla();
  assert.equal(sin.fijarMinijuego(9001), false, 'sin tabla');
  sin.usarTabla(TABLA);
  assert.equal(sin.fijarMinijuego(9001), true);
});

test('muestra (ruta C): botones WPAD, puntero −1…1 y acelerómetro en g del Wii Remote; el paquete de 15 bytes es el de frame_input.h', async () => {
  const { desempaquetar, TAMANO } = await import('./muestra.js');
  const e = crearEntradaIsla(), a = e.asiento(1);
  let m = e.muestra(1, 0, T0);
  assert.deepEqual(m, { buttons: 0, pointer_valid: false, pointer_x: 0, pointer_y: 0, motion_valid: true, accel: [0, 0, 1] });
  a.boton('A', true); a.boton('TWO', true); a.puntero(0.25, -0.5);
  m = e.muestra(1, 1, T0);
  assert.equal(m.buttons, BOTON.A | BOTON.dos);
  assert.deepEqual([m.pointer_valid, m.pointer_x, m.pointer_y], [true, 0.25, -0.5]);
  const p = e.paquete(1, 1, T0);
  assert.equal(p.length, TAMANO);
  assert.deepEqual([...p], [0x00, 0x09, 0, 0, 0x00, 0x10, 0x00, 0xe0, 0, 0, 0, 0, 0x00, 0x10, 0x83], 'A|2 = 0x0900; 0,25 × 16384 = 4096; −0,5 × 16384 = −8192; z = 1 g = 4096; flags 0x83');
  assert.equal(e.paquete(1, 1, T0), p, 'mismo cuadro, mismo paquete');
  assert.deepEqual(desempaquetar(p), { buttons: 0x0900, pointer_valid: true, pointer_x: 0.25, pointer_y: -0.5, motion_valid: true, accel: [0, 0, 1], presente: true });
});

test('celular / Wii Remote: van las muestras de 200 Hz del cuadro (3, 3, 4) junto al paquete; con el botón «¡Agita!» no', () => {
  const e = crearEntradaIsla(), a = e.asiento(1);
  a.rm({ k: 'smp', s: Array.from({ length: 10 }, (_, i) => [0, 0, 0, i / 10, 0, 1]) }, T0);   // ≤ 11: no se bota ninguna
  const c = e.acel(1, 0, T0);
  assert.ok(c instanceof Int16Array);
  assert.deepEqual([...c], [0, 0, 4096, -410, 0, 4096, -819, 0, 4096], 'en orden, en el marco del Wii Remote (x e y cambian de signo), × 4096');
  assert.equal(e.acel(1, 0, T0), c, 'mismo cuadro, mismas muestras');
  assert.equal(e.paquete(1, 0, T0)[8] | (e.paquete(1, 0, T0)[9] << 8), 0x10000 - 819, 'el paquete lleva la de más sacudida y no consume de nuevo la cola');
  assert.equal(e.acel(1, 1, T0).length, 9);
  a.agitar(true);
  assert.equal(e.acel(1, 2, T0), null);
  assert.equal(crearEntradaIsla().acel(1, 0, T0), null, 'sin movimiento real no hay cola');
});

test('muestra: de lado, la flecha ↑ es DERECHA; inclinar a la derecha carga el eje y (−); agitar es el bit de gesto del motor (la sacudida la hace él)', () => {
  const e = crearEntradaIsla(), a = e.asiento(1);
  e.fijarPose('lado');
  a.cruz('arriba', true); a.inclinar(1, 0);
  const m = e.muestra(1, 0, T0);
  assert.equal(m.buttons, BOTON.derecha);
  assert.ok(Math.abs(m.accel[1] + Math.sin(Math.PI / 4)) < 1e-9 && Math.abs(m.accel[2] - Math.cos(Math.PI / 4)) < 1e-9);
  a.soltar(); a.agitar(true);
  const ms = Array.from({ length: 10 }, (_, c) => e.muestra(1, 10 + c, T0));
  assert.ok(ms.every((m) => m.buttons === SACUDIDA_BIT), 'agitar sostenido = kMotionShake en cada cuadro');
  assert.ok(ms.every((m) => Math.abs(Math.hypot(...m.accel) - 1) < 1e-9), 'el acelerómetro queda en la pose, 1 g (sin la sacudida web encima)');
  a.agitar(false);
  assert.equal(e.muestra(1, 20, T0).buttons, 0);
  a.sacudir();
  const toque = Array.from({ length: CUADROS_SACUDIDA + 2 }, (_, c) => e.muestra(1, 30 + c, T0).buttons);
  assert.deepEqual(toque, [...Array(CUADROS_SACUDIDA).fill(SACUDIDA_BIT), 0, 0], 'un toque = un ciclo de 6 Hz (10 cuadros)');
  a.sacudir();
  assert.equal(e.paquete(1, 50, T0)[2], 1, 'el bit viaja en el paquete de 15 bytes (byte 2 = 0x01)');
});

test('minijuego de agitar: los botones que no usa también agitan (y conservan su bit); los que usa, no; el Wii Remote real nunca', () => {
  const e = crearEntradaIsla({ tabla: TABLA }), a = e.asiento(1);
  e.fijarMinijuego(9004);
  assert.equal(agitaCon(e.minijuego, 'A'), false, 'A es del minijuego');
  assert.equal(agitaCon(e.minijuego, 'TWO'), true);
  a.boton('A', true);
  assert.equal(e.muestra(1, 0, T0).buttons, BIT.A);
  a.boton('A', false); a.boton('TWO', true);
  assert.equal(e.muestra(1, 1, T0).buttons, BIT.TWO | SACUDIDA_BIT);
  e.fijarMinijuego(null);   // cambia el esquema con el botón apretado: al soltar deja de agitar igual
  a.boton('TWO', false);
  assert.equal(e.muestra(1, 2, T0).buttons, 0);
  e.fijarMinijuego(9004);
  a.rm({ k: 'btn', b: 'B', down: true });   // celular
  assert.equal(e.muestra(1, 3, T0).buttons & SACUDIDA_BIT, SACUDIDA_BIT);
  a.rm({ k: 'btn', b: 'B', down: false });
  a.rm({ k: 'btn', b: 'B', down: true, disp: 'wiimote' });
  assert.equal(e.muestra(1, 4, T0).buttons & SACUDIDA_BIT, 0, 'el Wii Remote agita de verdad');
});

test('1 contra 3: cada asiento recibe su rol (el solitario de pie, el trío de lado); quien mira un duelo queda como en el tablero', () => {
  const e = crearEntradaIsla({ tabla: TABLA });
  e.fijarMinijuego(9003, [2, 0, 2, 2]);
  assert.deepEqual([1, 2, 3, 4].map((n) => e.asiento(n).pose), ['lado', 'vertical', 'lado', 'lado']);
  assert.deepEqual([e.ui(1).hold, e.ui(2).hold], ['lado', 'vertical']);
  e.asiento(1).cruz('arriba', true); e.asiento(2).cruz('arriba', true);
  assert.equal(e.muestra(1, 0, T0).buttons, BIT.RIGHT, 'de lado se gira');
  assert.equal(e.muestra(2, 0, T0).buttons, BIT.UP);
  e.fijarMinijuego(9001, [0, null, null, 0]);
  assert.deepEqual([1, 2, 3, 4].map((n) => e.asiento(n).minijuego?.mg ?? null), [9001, null, null, 9001]);
});

test('muestra con el celular: la muestra del cuadro con más sacudida (no se pierde un pico a 60 Hz), en el marco del Wii Remote (−x, −y, z del celular)', () => {
  const e = crearEntradaIsla(), a = e.asiento(1);
  const s = Array.from({ length: 60 }, (_, i) => [0, 0, 3, 0, -1, 0.0, 0, 0, 0, 1]);   // celular de pie, cara arriba: a = (0, −1, 0) = punta abajo
  s[12 + 1] = [0, 0, 3, 0.5, -2.5, 1, 0, 0, 0, 1];   // un pico en una muestra del cuadro 4 (después del colchón)
  a.rm({ t: 'rm', k: 'smp', ts: 0, s }, T0);
  const salida = [];
  for (let c = 0; c < 14; c++) salida.push(e.muestra(1, c, T0 + c * 16).accel);
  const pico = salida.find((v) => Math.abs(v[1] - 2.5) < 1e-9);
  assert.ok(pico, 'el pico llegó a algún cuadro');
  assert.deepEqual(pico, [-0.5, 2.5, 1]);
  assert.ok(salida.some((v) => v[0] === 0 && v[1] === 1 && v[2] === 0), 'y el resto sale en reposo del celular (0, 1, 0 en el marco del Wii Remote)');
});

test('de lado, la palanca y el teclado mandan lo mismo que un celular inclinado igual (en mg433, raw y + lleva a la izquierda)', () => {
  const s = Math.SQRT1_2;   // 45°. Celular con la punta (y +) a la izquierda y el costado derecho (x +) hacia la tele: lo que queda arriba lee +
  const casos = { KeyD: [[1, 0], [0, s, s]], KeyA: [[-1, 0], [0, -s, s]], KeyW: [[0, 1], [-s, 0, s]], KeyS: [[0, -1], [s, 0, s]] };
  const igual = (x, y, m) => assert.ok(x.every((v, i) => Math.abs(v - y[i]) < 1e-6), `${m}: ${x} ≠ ${y}`);
  for (const [tecla, [palanca, a]] of Object.entries(casos)) {
    const e = crearEntradaIsla({ asientos: 3 });
    e.fijarPose('lado');
    e.asiento(1).rm({ t: 'rm', k: 'smp', ts: 0, s: Array.from({ length: 60 }, () => [0, 0, 0, ...a, 0, 0, 0, 1]) }, T0);
    e.asiento(2).inclinar(...palanca); e.asiento(3).tecla(tecla, true);
    const fin = [];
    for (let c = 0; c < 14; c++) for (const n of [1, 2, 3]) fin[n] = e.muestra(n, c, T0 + c * 16).accel;
    igual(fin[2], fin[1], `palanca ${tecla}`); igual(fin[3], fin[1], `tecla ${tecla}`);
  }
});

test('la palanca a fondo llega a donde el minijuego deja de leer: 1 g en mg404, 90° de giro en mg403, 60° en mg104; los demás, 45°', () => {
  const de = (pose, mov) => ({ tipo: '4', nombre: 'de prueba', roles: [{ rol: 0, cont: 1, pose, botones: [], mov: [mov] }] });
  const tabla = crearTabla({ 104: de('lado', 'inclinar'), 109: de('lado', 'inclinar'), 403: de('vertical', 'girar'), 404: de('lado', 'inclinar') });
  const e = crearEntradaIsla({ asientos: 1, tabla }), a = e.asiento(1);
  const grados = (mg, eje, mover) => { e.fijarMinijuego(mg, 0); mover(); return Math.round(Math.asin(a.muestra(1, T0).accel[eje]) * 180 / Math.PI); };
  const lado = () => a.inclinar(1, 0);
  assert.deepEqual([104, 109, 404].map((mg) => grados(mg, 1, lado)), [-60, -45, -90]);
  assert.equal(grados(404, 1, () => a.inclinar(-1, 0)), 90);
  assert.equal(grados(403, 0, () => a.girar(1)), 90);
});

test('teclado graduado: a 6° por cuadro llega al tope del minijuego, se queda ahí y vuelve a cero al soltar; soltar() la corta', () => {
  const tabla = crearTabla({ 404: { tipo: '4', nombre: 'de prueba', roles: [{ rol: 0, cont: 1, pose: 'lado', botones: [], mov: ['inclinar'] }] } });
  const e = crearEntradaIsla({ asientos: 1, tabla }), a = e.asiento(1);
  e.fijarMinijuego(404, 0);
  const grados = () => -Math.round(Math.asin(a.muestra(1, T0).accel[1]) * 180 / Math.PI) || 0, seguidos = (n) => Array.from({ length: n }, grados);
  a.tecla('KeyD', true);
  assert.deepEqual(seguidos(3), [6, 12, 18]);
  assert.equal(seguidos(20).at(-1), 90);
  a.tecla('KeyD', false);
  assert.deepEqual(seguidos(2), [84, 78]);
  assert.equal(seguidos(20).at(-1), 0);
  a.tecla('KeyA', true); seguidos(5); a.soltar();
  assert.equal(grados(), 0);
});

test('vertical con inclinar (mg416): inclinar hacia el lado gira la muñeca; si ya viene girar, no se suman', () => {
  const tabla = crearTabla({ 9004: { tipo: '4', nombre: 'de prueba, inclinar', roles: [{ rol: 0, cont: 1, pose: 'vertical', botones: [], mov: ['inclinar'] }] } });
  const e = crearEntradaIsla({ asientos: 1, tabla }), a = e.asiento(1);
  e.fijarMinijuego(9004, 0);
  a.inclinar(1, 0);
  const solo = a.muestra(1, T0).accel[0];
  assert.ok(solo > 0.7, `x = ${solo}`);
  a.girar(1);
  assert.ok(Math.abs(a.muestra(2, T0).accel[0] - Math.sin(Math.PI / 3)) < 1e-9);
});

test('soltar() suelta también lo que sostenía el celular (se levantó durante la pausa o al desconectarse)', () => {
  const e = crearEntradaIsla(), a = e.asiento(1);
  a.rm({ t: 'rm', k: 'btn', b: 'TWO', down: true }, T0);
  assert.equal(e.muestra(1, 0, T0 + 1000).buttons, BIT.TWO);
  e.soltarTodo();
  assert.equal(e.muestra(1, 1, T0 + 1016).buttons, 0);
  a.rm({ t: 'rm', k: 'btn', b: 'TWO', down: true }, T0 + 1020);
  a.soltar();   // con el botón todavía en la cola
  assert.equal(e.muestra(1, 2, T0 + 2032).buttons, 0);
});

// Con el juego a 9 cuadros por segundo pasan ~110 ms entre dos lecturas: un toque de 100 ms baja y sube sin que nadie lo mire
test('un toque que empieza y termina entre dos lecturas llega al juego igual, desde cualquier control, y después se suelta', () => {
  const toques = {
    teclado: (a) => { a.tecla('Enter', true); a.tecla('Enter', false); },
    mouse: (a) => { a.mouse(0, true); a.mouse(0, false); },
    táctil: (a) => { a.boton('A', true); a.boton('A', false); },
    celular: (a, t) => { for (const down of [true, false]) a.rm({ t: 'rm', k: 'btn', b: 'A', down }, t); },
    'celular con sensores': (a, t) => {
      a.rm({ t: 'rm', k: 'smp', s: Array(12).fill([0, 0, 0, 0, 0, 1]) }, t);
      for (const down of [true, false]) a.rm({ t: 'rm', k: 'btn', b: 'A', down }, t);
      a.rm({ t: 'rm', k: 'smp', s: Array(12).fill([0, 0, 0, 0, 0, 1]) }, t);
    },
  };
  for (const [control, toque] of Object.entries(toques)) {
    const e = crearEntradaIsla(), a = e.asiento(1), ve = [];
    e.muestra(1, 0, T0);
    toque(a, T0 + 50);
    for (let c = 1; c <= 12; c++) ve.push(!!(e.muestra(1, c, T0 + 110 * c).buttons & BIT.A));
    assert.ok(ve.includes(true), `${control}: el juego no vio el toque`);
    assert.equal(ve.lastIndexOf(true) - ve.indexOf(true) + 1, 2, `${control}: dura dos lecturas`);
    assert.equal(ve.at(-1), false, `${control}: quedó apretado`);
  }
});

test('la cruceta y el agitar de un toque entre dos lecturas también llegan', () => {
  const e = crearEntradaIsla(), a = e.asiento(1);
  a.tecla('ArrowUp', true); a.tecla('ArrowUp', false);
  a.tecla('Space', true); a.tecla('Space', false);
  assert.equal(e.muestra(1, 0, T0).buttons, BIT.UP | SACUDIDA_BIT);
  for (let c = 1; c < CUADROS_SACUDIDA; c++) assert.ok(e.muestra(1, c, T0 + 16 * c).buttons & SACUDIDA_BIT);
  assert.equal(e.muestra(1, CUADROS_SACUDIDA, T0 + 200).buttons, 0);
});
