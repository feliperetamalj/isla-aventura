// Diagnóstico de il.fin con dos pantallas y reloj virtual. Opciones --salidas o --resultados MEM1 (o - para stdin).
import { readFileSync } from 'node:fs';
import { clasificarIsla, simWasm } from '../../../web/app/isla/net/simwasm.js';
import assert from 'node:assert/strict';
import { createIslaSalas, DT, RECONEXION_MS } from '../../../server/isla/salas.js';
import { crearRedIsla } from '../../../web/app/isla/net/red.js';
import { NEUTRO } from '../../../web/app/isla/net/rollback.js';

// Dos cambios de entrada de J2 desplazan la victoria prevista de 27 a 34 y luego a 53.
function partida() {
  let f = 0, ganador = -1;
  return {
    cpu() {},
    cuadro(entradas) {
      const marca = entradas[1]?.[0] ?? 0;
      if (ganador < 0) {
        if (f === 27 && marca === 0) ganador = 0;
        if (f === 34 && marca === 1) ganador = 1;
        if (f === 53 && marca === 2) ganador = 0;
      }
      f++;
    },
    guardar: () => [f, ganador],
    restaurar(punto) { [f, ganador] = punto; },
    exportar: () => new Uint8Array([f, ganador + 1]),
    huella: () => f * 4 + ganador + 1,
    fin: () => ganador < 0 ? null : { ganador },
  };
}

// El puente simula el reloj del juego y el paso por resultados. El adaptador y la red son los del sitio.
function puente(leer, campoEstado, ultimo22) {
  let cuadro = -1;
  const estado = () => cuadro < 20 ? 21 : cuadro <= ultimo22 ? 22 : 26;
  const HEAPU8 = new Uint8Array(4096), vista = new DataView(HEAPU8.buffer);
  return simWasm({
    HEAPU8, _malloc: () => 0, _free() {}, _wp_entrada() {}, _wp_escribir8() {}, _wp_olvidar_antes() {},
    _wp_cuadro() { cuadro++; },
    _wp_leer: (p, n) => p === campoEstado ? estado() : leer(p, n),
    _wp_huella: i => i ? cuadro : estado(),
    _wp_guardar: () => cuadro,
    _wp_restaurar(id) { cuadro = id; },
    _wp_exportar() { vista.setInt32(64, cuadro); return 4; },
    _wp_exportado: () => 64,
    _wp_importar(p, n) { assert.equal(n, 4); cuadro = vista.getInt32(p); },
  });
}

async function probar({ demora = false, crear = partida, ultimo22 = null, regreso = 355, foto = null, salida = null } = {}) {
  const atraso = ultimo22 !== null;
  const pantallas = [1, 2].map(userId => ({
    userId, username: 'u' + userId, ws: { open: true }, cola: [], recibir: {}, huellas: [],
  }));
  let ahora = 0;
  const acciones = {}, salientes = [], votos = [], resultados = [];
  const hub = {
    on(tipo, fn) { acciones[tipo] = fn; },
    send(p, mensaje) { p.cola.push(structuredClone(mensaje)); },
    profileOf: id => ({ username: 'u' + id }),
    allow: () => true, hooks: { close: [] }, broadcastPresence() {},
  };
  const api = createIslaSalas({
    hub, db: { prepare: () => ({ get: () => null, run: () => ({ changes: 1 }) }) }, clock: () => ahora, tick: false,
    alTerminar: (_, r) => resultados.push(r),
  });
  const [a, b] = pantallas;
  acciones['il.create'](a, { visibility: 'public' });
  const code = api.roomOf(a.userId);
  acciones['il.join'](b, { code });
  acciones['il.ready'](b);
  acciones['il.start'](a);
  const sala = api.sala(code);
  let salio = false;
  function salirJ2() {
    salio = true;
    if (salida.corte) {
      for (const cerrar of hub.hooks.close) cerrar(b);
    } else acciones['il.leave'](b);
  }
  try {
    for (const [yo, p] of pantallas.entries()) {
      const ws = {
        state: 'open',
        on(tipo, fn) { p.recibir[tipo] = fn; },
        send(m) {
          if (m.t === 'il.fin') votos.push({ yo, cuadro: m.f, ganador: m.r.ganador ?? m.r.orden[0] });
          if (m.t === 'il.h') p.huellas.push([m.f, m.h]);
          // Solo cambia el orden de entrega al servidor, sin avanzar el reloj entre ambos mensajes.
          const salir = salida && !salio && p === a && m.t === 'il.fin';
          if (salir && !salida.despues) salirJ2();
          // Retener desde el registro de 33, incluidos los mensajes posteriores en ese sentido.
          if (demora && p === b && (salientes.length || (m.t === 'il.in' && m.d[0][0] === 33))) {
            salientes.push(structuredClone(m));
          } else acciones[m.t](p, structuredClone(m));
          if (salir && salida.despues) salirJ2();
        },
      };
      const entrada = f => {
        const muestra = Uint8Array.from(Buffer.from(NEUTRO, 'hex'));
        if (!atraso && p === b) muestra[0] = Number(f >= 26) + Number(f >= 33);
        return muestra;
      };
      const transporte = {
        async subir({ partida, f }, bytes) { return api.subirInstantanea(p.userId, { partida, f, bytes }); },
        async bajar({ partida }) { return api.instantanea(p.userId, partida); },
      };
      p.red = crearRedIsla({ ws, start: sala.start, yo, sim: crear(), entrada, transporte, now: () => ahora });
    }
    const limite = salida ? Math.ceil(RECONEXION_MS / DT) + 122 : atraso ? 710 : 122;
    for (let c = 0; c <= limite && sala.status === 'playing'; c++) {
      ahora = sala.startsAt + (c + 0.25) * DT;
      api.avanzar(code);
      if (c === 39) for (const m of salientes.splice(0)) acciones[m.t](b, m);
      for (const p of pantallas) {
        if (p === b && salio) continue;
        // J2 conserva la conexión mientras deja de procesar mensajes y cuadros.
        if (atraso && p === b && c >= 16 && c < regreso) continue;
        if (!(demora && p === a && c >= 24 && c < 38)) {
          for (const m of p.cola.splice(0)) {
            if (m.t === 'il.snap') assert.equal(m.f, foto);
            p.recibir[m.t]?.(m);
          }
          await Promise.resolve(); // completar la descarga en memoria antes de avanzar
        }
        p.red.paso();
      }
    }
    if (salida) {
      assert.ok(salio);
      assert.ok(votos.length && votos.every(v => v.yo === 0 && v.ganador === 0));
      if (resultados.length) assert.equal(sala.fin?.motivo, 'fin');
      assert.equal(sala.desvios, 0);
      console.log({ ...salida, votos, frente: sala.frente, estado: sala.status, registros: resultados.length });
      return resultados;
    }
    if (atraso) {
      assert.equal(b.red.dbg.snaps, Number(foto !== null));
      assert.ok(b.huellas.length);
      const propias = new Map(a.huellas);
      for (const [f, h] of b.huellas) assert.equal(h, propias.get(f));
      console.log({ ultimo22, regreso, foto, votos, estado: sala.status, paresDeHuellas: b.huellas.length });
      return resultados;
    }
    assert.deepEqual(pantallas.map(p => p.red.sim.fin()?.ganador), [0, 0]);
    assert.ok(a.huellas.length >= 2);
    assert.deepEqual(a.huellas, b.huellas);
    console.log({ demora, votos, resultados, estado: sala.status, paresDeHuellas: a.huellas.length });
    return resultados;
  } finally {
    for (const p of pantallas) p.red?.cerrar();
  }
}

if (process.argv[2] === '--salidas') {
  const fallos = [];
  for (const despues of [false, true]) for (const corte of [false, true]) {
    const registros = await probar({ salida: { despues, corte } });
    if (registros.length !== 1) fallos.push({ despues, corte, registros: registros.length });
    else assert.deepEqual(registros[0], { ganador: 0 });
  }
  assert.deepEqual(fallos, [], 'El voto de J1 debe cerrar la sala aunque J2 salga antes de votar');
} else if (process.argv[2] === '--resultados') {
  const memoria = readFileSync(process.argv[3] === '-' ? 0 : process.argv[3]);
  assert.equal(memoria.length, 0x1800000);
  const leer = (p, n) => memoria.readUIntBE(p - 0x80000000, n) | 0;
  const esperado = clasificarIsla(leer);
  assert.ok(esperado, 'Se requiere una captura de Isla en estado 22 con ganador');
  const ptr = p => leer(p, 4) >>> 0;
  const objeto = ptr(ptr(0x802f5d9c)), escena = ptr(ptr(objeto + 0x10) + 0x14);
  const campoEstado = ptr(escena + 0x1c8) + 0x1bc;
  // Atrasos de 300 y 301 cuadros. Después, variar el último cuadro de resultados respecto a la foto.
  const casos = [[180, 316, null], [180, 317, 299], [330, 355, 329], [329, 355, 329], [328, 355, 329]];
  const fallos = [];
  for (const [ultimo22, regreso, foto] of casos) {
    const registros = await probar({ ultimo22, regreso, foto, crear: () => puente(leer, campoEstado, ultimo22) });
    if (registros.length !== 1) fallos.push({ ultimo22, regreso, foto, registros: registros.length });
    else assert.deepEqual(registros[0], esperado);
  }
  assert.deepEqual(fallos, [], 'Cada sala debe registrar una vez la victoria de la captura');
} else {
  const normal = await probar(), tardia = await probar({ demora: true });
  assert.deepEqual(normal, [{ ganador: 0 }]);
  assert.deepEqual(tardia, normal, 'La sala debe confirmar una sola victoria de J1 también con demora');
}
