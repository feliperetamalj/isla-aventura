// Diagnóstico de il.fin con dos pantallas y reloj virtual. Solo requiere el árbol del sitio.
import assert from 'node:assert/strict';
import { createIslaSalas, DT } from '../../../server/isla/salas.js';
import { crearRedIsla } from '../../../web/app/isla/net/red.js';
import { NEUTRO } from '../../../web/app/isla/net/rollback.js';

// Dos cambios de entrada de J2 desplazan la victoria prevista de 27 a 34 y luego a 53.
function partida() {
  let f = 0, ganador = -1;
  return {
    cuadro(entradas) {
      const marca = entradas[1][0];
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

function probar(demora) {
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
    hub, db: { prepare: () => ({ get: () => null }) }, clock: () => ahora, tick: false,
    alTerminar: (_, r) => resultados.push(r.ganador),
  });
  const [a, b] = pantallas;
  acciones['il.create'](a, { visibility: 'public' });
  const code = api.roomOf(a.userId);
  acciones['il.join'](b, { code });
  acciones['il.ready'](b);
  acciones['il.start'](a);
  const sala = api.sala(code);
  try {
    for (const [yo, p] of pantallas.entries()) {
      const ws = {
        state: 'open',
        on(tipo, fn) { p.recibir[tipo] = fn; },
        send(m) {
          if (m.t === 'il.fin') votos.push({ yo, cuadro: m.f, ganador: m.r.ganador });
          if (m.t === 'il.h') p.huellas.push([m.f, m.h]);
          // Retener desde el registro de 33, incluidos los mensajes posteriores en ese sentido.
          if (demora && p === b && (salientes.length || (m.t === 'il.in' && m.d[0][0] === 33))) {
            salientes.push(structuredClone(m));
          } else acciones[m.t](p, structuredClone(m));
        },
      };
      const entrada = f => {
        const muestra = Uint8Array.from(Buffer.from(NEUTRO, 'hex'));
        if (p === b) muestra[0] = Number(f >= 26) + Number(f >= 33);
        return muestra;
      };
      p.red = crearRedIsla({ ws, start: sala.start, yo, sim: partida(), entrada, now: () => ahora });
    }
    for (let c = 0; c <= 122 && sala.status === 'playing'; c++) {
      ahora = sala.startsAt + (c + 0.25) * DT;
      api.avanzar(code);
      if (c === 39) for (const m of salientes.splice(0)) acciones[m.t](b, m);
      for (const p of pantallas) {
        if (!(demora && p === a && c >= 24 && c < 38)) {
          for (const m of p.cola.splice(0)) p.recibir[m.t]?.(m);
        }
        p.red.paso();
      }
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

const normal = probar(false), tardia = probar(true);
assert.deepEqual(normal, [0]);
assert.deepEqual(tardia, normal, 'La sala debe confirmar una sola victoria de J1 también con demora');
