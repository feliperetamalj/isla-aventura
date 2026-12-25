// En un minijuego de apuntar, los cuatro asientos mueven su puntero con cualquier mezcla de controles y sin haberlo centrado nunca (Felipe: con tres
// Wii Remote y un celular, el mando 1 y el celular no podían). Cadena completa sin DOM: sensores → web/remote/fusion.js o motion/bridge.js → `rm` → IR.
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearEntradaIsla, punteroDe } from './entrada.js';
import { crearTabla } from './tabla.js';
import { irDePuntero } from './ir.js';
import { IR_NINGUNO } from '../../golf/sim/wsr/wpad.js';
import { createWiiPhone, G } from '../../../remote/fusion.js';
import { createRemoteBridge } from '../../motion/bridge.js';
import { Emitter } from '../../motion/emitter.js';
import { PointerManager } from '../../motion/pointer/pointers.js';
import { crearMandoIsla } from '../../shell/mando/isla.js';

const R = Math.PI / 180, PASO = 16;
const SIN_BARRA = Array.from({ length: 4 }, () => ({ x: 0, y: 0, valid: false }));
// La mano: 2 s quieta con el control a `base` grados sobre la horizontal y después barre ±10° de guiñada y ±6° de cabeceo
const mano = (base) => (t) => {
  const a = t < 2000 ? 0 : (t - 2000) * 0.004, v = t < 2000 ? 0 : 4;   // rad y rad/s del barrido
  return { cab: (base + 6 * Math.sin(a)) * R, dCab: 6 * R * Math.cos(a) * v, dGui: 10 * R * Math.cos(a) * v, giro: t < 2000 ? 0 : 20 * R * Math.sin(a) };
};
const celular = (base) => (as) => {
  const m = mano(base), w = createWiiPhone();
  return (t) => {
    const { cab, dCab, dGui } = m(t);
    w.motion({ x: 0, y: G * Math.sin(cab), z: G * Math.cos(cab) }, { beta: dCab / R, alpha: (dGui * Math.cos(cab)) / R, gamma: (dGui * Math.sin(cab)) / R });
    if (w.tick(t) && w.pointer) as.rm({ t: 'rm', k: 'pose', p: [w.pointer.x, w.pointer.y] }, t);
  };
};
const wiimote = (base, { mplus = true } = {}) => (as) => {
  const m = mano(base), remote = new Emitter(), pm = new PointerManager({ mode: 'hybrid' });
  remote.mplusActive = pm.hasGyro = mplus; remote.pointer = pm;
  createRemoteBridge(remote, { emit: (x) => as.rm(x, x.ts), pointerRecenter: null });
  return (t) => {
    const { cab, dCab, dGui, giro } = m(t);
    const w = mplus ? [-dCab, dGui * Math.sin(cab) * -1, dGui * Math.cos(cab)] : [0, 0, 0];   // marco de Dolphin: x a la izquierda, la punta en −y
    const g = [Math.sin(giro) * Math.cos(cab) * (mplus ? 0 : 1), -Math.sin(cab), Math.cos(cab)];
    pm.update({ w, gravity: g, dt: PASO / 1000, t, held: null, dots: SIN_BARRA, rollAccel: 0 });
    remote.emit('sample', { t, angVel: w, accel: { x: g[0], y: g[1], z: g[2] }, pointer: pm.state });
  };
};
const raton = (as) => (t) => as.puntero(...punteroDe(400 + 300 * Math.sin(t / 250), 200 + 100 * Math.cos(t / 250), { left: 0, top: 0, width: 800, height: 400 }));   // mouse y dedo
const mando = (as) => { const m = crearMandoIsla(as, { pose: () => as.pose }); return (t) => m.cuadro({ puesto: 1, estado: { b: {}, l: { x: 0, y: 0 }, r: { x: Math.sin(t / 250), y: Math.cos(t / 250) } } }); };

const altura = (ir) => Buffer.from(ir, 'hex').readInt16BE(2);   // y del primer LED: dice si el puntero está dentro de la pantalla
const BORDES = [altura(irDePuntero(0, -1)), altura(irDePuntero(0, 1))].sort((a, b) => a - b);
const tabla = crearTabla({ 900: { tipo: '4', nombre: 'inventado', roles: [{ rol: 0, cont: 0, pose: 'apuntar', botones: ['A'], mov: [] }] } });

for (const [nombre, fuentes] of Object.entries({
  '3 Wii Remote + 1 celular, todos bien puestos': [wiimote(0), wiimote(0), wiimote(0), celular(0)],
  '3 Wii Remote + 1 celular; el 1 y el celular, inclinados': [wiimote(35), wiimote(0), wiimote(-30), celular(40)],
  'Wii Remote sin MotionPlus ni barra + celular apuntando hacia abajo + mouse + mando': [wiimote(0, { mplus: false }), celular(-40), raton, mando],
  'dedo + 3 celulares en posturas distintas': [raton, celular(20), celular(45), celular(60)],
})) {
  test(`todos apuntan: ${nombre}`, () => {
    const e = crearEntradaIsla({ asientos: 4 });
    e.usarTabla(tabla);
    assert.ok(e.fijarMinijuego(900));
    const pasos = fuentes.map((f, i) => f(e.asiento(i + 1))), vistos = [1, 2, 3, 4].map(() => new Set());
    for (let c = 0, t = 1000; t < 7000; t += PASO, c++) {
      pasos.forEach((p) => p(t));
      for (let n = 1; n <= 4; n++) {
        const ir = Buffer.from(e.reportes(n, c, t).at(-1).subarray(8, 0x28)).toString('hex');
        if (t > 3000 && ir !== IR_NINGUNO && altura(ir) >= BORDES[0] && altura(ir) <= BORDES[1]) vistos[n - 1].add(ir);
      }
    }
    vistos.forEach((v, i) => assert.ok(v.size > 100, `asiento ${i + 1}: ${v.size} posiciones dentro de la pantalla`));
  });
}
