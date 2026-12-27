// Rollback de Isla con un simulador que se porta como el estado del wasm (isla-vm, state::mark/rewind): restaurar una ficha invalida las
// posteriores (usarlas falla), olvidarAntes(ficha) libera las anteriores. Casos de isla-re-astra (22-12): una carga que corta el rollback no
// deja instantáneas viejas para exportar, y la memoria de puntos queda acotada.
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearRollbackIsla, NEUTRO } from './rollback.js';
import { crearSimFalso } from './simfalso.js';

function simComoWasm(opciones) {
  const base = crearSimFalso(opciones), puntos = new Map();
  let id = 0;
  return {
    ...base, cuadro: base.cuadro, huella: base.huella, exportar: base.exportar, importar: base.importar, cpu: base.cpu, fin: base.fin,
    falta: () => base.falta(),
    guardar() { puntos.set(++id, base.guardar()); return id; },
    restaurar(t) {
      if (!puntos.has(t)) throw new Error(`ficha caducada ${t}`);
      base.restaurar(puntos.get(t));
      for (const k of puntos.keys()) if (k > t) puntos.delete(k);
    },
    partes: (punto) => base.partes(() => puntos.get(punto())),
    olvidarAntes(t) { for (const k of puntos.keys()) if (k < t) puntos.delete(k); },
    get vivos() { return puntos.size; },
    get cuadroActual() { return base.cuadroActual; },
  };
}
const A = (n) => ((n % 24) < 3 ? '00080000' : '00000000') + '0000000000000000000080';

test('carga que corta el rollback (repro de isla-re-astra): exportar(29) da el estado con la CPU que llegó tarde, sin fichas caducadas', () => {
  let hayArchivo = false;
  const sim = simComoWasm({ semilla: 3, humanos: 2 });
  // el juego pide un archivo al comenzar el cuadro 30 solo si el asiento 1 ya es de la CPU (depende del estado, como el wasm)
  const esCpu1 = () => new Int32Array(sim.exportar().buffer)[16] === 1;
  sim.falta = () => (!hayArchivo && sim.cuadroActual === 30 && esCpu1() ? 'mg406.rel' : null);
  const rb = crearRollbackIsla({ sim, humanos: 2 });
  const regs = [];
  for (let c = 0; c < 60; c += 3) regs.push([0, [c, A(c)]], [1, [c + 1, A(c + 7)]]);
  for (const [s, r] of regs) rb.registro(s, r);
  rb.avanzar(42);
  assert.equal(rb.cuadro, 42, 'sin la CPU no hay carga en 30');
  // llega tarde [16, 'cpu'] del asiento 1: al rehacer, la carga corta antes del 30
  regs.push([1, [16, 'cpu']]);
  rb.registro(1, [16, 'cpu']);
  assert.equal(rb.avanzar(43), 'falta');
  assert.equal(rb.cuadro, 30);
  const exp = rb.exportar(29);
  assert.ok(exp, 'exporta 29');
  const recto = crearSimFalso({ semilla: 3, humanos: 2 });
  const ents = (k) => [0, 1, 2, 3].map((s) => {
    let v = [-1, NEUTRO];
    for (const [ss, r] of regs) if (ss === s && r[0] <= k && r[0] >= v[0]) v = r;
    if (s >= 2 || v[1] === 'cpu') return null;
    return Uint8Array.from(v[1].match(/../g).map((x) => parseInt(x, 16)));
  });
  for (let k = 0; k < 30; k++) { if (k === 16) recto.cpu(1); recto.cuadro(ents(k)); }
  assert.deepEqual([...exp], [...recto.exportar()], 'el estado exportado es el de la partida recta (con la CPU)');
  hayArchivo = true;
  rb.avanzar(60);
  assert.equal(rb.cuadro, 60);
});

test('la memoria de puntos queda acotada: podar llama a olvidarAntes con la ficha más vieja que queda', () => {
  const sim = simComoWasm({ semilla: 5, humanos: 1 });
  const rb = crearRollbackIsla({ sim, humanos: 1 });
  for (let c = 0; c < 3600; c++) {
    rb.registro(0, [c, A(c)]);
    if (c % 7 === 0 && c > 40) rb.registro(0, [c - 30, A(c + 1)]);   // correcciones de 30 cuadros
    rb.avanzar(c + 1);
    if (c % 600 === 599) rb.exportar(c - 30);
  }
  assert.ok(sim.vivos < 60, `puntos vivos: ${sim.vivos}`);
});

test('acelerómetro extra: largo válido, se descarta al aquietar y un registro tardío deja el mismo estado', async () => {
  const { hexValido, quieto } = await import('./rollback.js');
  const agitado = NEUTRO + '001000200030'.repeat(2);
  assert.ok(hexValido(NEUTRO) && hexValido(agitado) && hexValido(NEUTRO + '00'.repeat(24)));
  assert.ok(!hexValido(NEUTRO + '00') && !hexValido(NEUTRO + '00'.repeat(30)) && !hexValido(NEUTRO.slice(2)));
  assert.equal(quieto(agitado), NEUTRO);
  const conA = '0008' + NEUTRO.slice(4);   // A apretado: el tablero avanza hasta un minijuego, donde el acelerómetro mueve
  const correr = (llega) => {
    const sim = crearSimFalso({ humanos: 2 }), rb = crearRollbackIsla({ sim, humanos: 2 });
    rb.registro(0, [0, conA]); rb.registro(1, [0, conA]);
    for (let c = 0; c < 400; c++) { if (c === llega) rb.registro(1, [100, conA + agitado.slice(30)]); rb.avanzar(c + 1); }
    return sim.huella();
  };
  assert.equal(correr(140), correr(90), 'tarde = a tiempo');
  assert.notEqual(correr(90), correr(2000), 'el extra cambia el juego');
});

test('fondo perdido: el cuadro sin dibujar que copió la pantalla se rehace dibujado, con el mismo estado y sin repetir sonido', () => {
  const correr = (fondos) => {
    const sim = simComoWasm({ semilla: 5, humanos: 2 }), cuadro = sim.cuadro, vistos = [], sonados = [];
    let ultimo = -1, dibujado = true;
    sim.cuadro = (e, rehecho, dibuja) => { ultimo = sim.cuadroActual; dibujado = dibuja; cuadro(e); if (dibuja) vistos.push(ultimo); if (!rehecho) sonados.push(ultimo); };
    sim.perdio = () => !dibujado && fondos.includes(ultimo);
    const rb = crearRollbackIsla({ sim, humanos: 2 });
    rb.avanzar(13); rb.registro(1, [8, A(0)]); rb.avanzar(20);
    return { vistos, sonados, huella: sim.huella(), stats: rb.stats };
  };
  const a = correr([]), b = correr([7, 10, 16]);
  // siempre los dos últimos del paso: un cuadro del juego se dibuja a caballo entre dos
  assert.deepEqual(a.vistos, [11, 12, 18, 19]);
  // cada fondo, con su cuadro previo; el 10 se dibuja otra vez al rehacer desde el 5 por el registro del 8 (el 7 también, desde el mismo punto)
  assert.deepEqual(b.vistos, [6, 7, 9, 10, 11, 12, 6, 7, 9, 10, 15, 16, 18, 19]);
  assert.equal(b.huella, a.huella);
  assert.deepEqual(b.sonados, a.sonados);
  assert.equal(b.stats.fondos, 5);
});

test('de a un cuadro por paso, un registro tardío no obliga a dibujar de nuevo el anterior', () => {
  const sim = simComoWasm({ semilla: 5, humanos: 2 }), cuadro = sim.cuadro, vistos = [];
  let fondo = -1, ultimo = -1, dibujado = true;
  sim.cuadro = (e, rehecho, dibuja) => { ultimo = sim.cuadroActual; dibujado = dibuja; cuadro(e); if (dibuja) vistos.push(ultimo); };
  sim.perdio = () => !dibujado && ultimo === fondo;
  const rb = crearRollbackIsla({ sim, humanos: 2 });
  for (let k = 1; k <= 13; k++) rb.avanzar(k);
  vistos.length = 0;
  rb.registro(1, [9, A(0)]); rb.avanzar(14);
  assert.deepEqual(vistos, [13]);
  fondo = 11; vistos.length = 0;   // rehacer el 11 pisó lo del 13: se dibuja de nuevo
  rb.registro(1, [10, NEUTRO]); rb.avanzar(15);
  assert.deepEqual(vistos, [10, 11, 13, 14]);
});

test('con el dibujo atrasado en otro trabajador el paso no se dibuja; el siguiente vuelve a dibujar también el cuadro anterior', () => {
  const correr = (atraso) => {
    const sim = simComoWasm({ semilla: 5, humanos: 2 }), cuadro = sim.cuadro, vistos = [];
    let k = 0;
    sim.cuadro = (e, rehecho, dibuja) => { if (dibuja) vistos.push(sim.cuadroActual); cuadro(e); };
    sim.alDia = () => !atraso.includes(k);
    const rb = crearRollbackIsla({ sim, humanos: 2 });
    for (k = 1; k <= 12; k++) rb.avanzar(k);
    return { vistos, huella: sim.huella() };
  };
  const a = correr([]), b = correr([6, 7]);   // los pasos 6 y 7 simulan los cuadros 5 y 6
  assert.deepEqual(a.vistos, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.deepEqual(b.vistos, [0, 1, 2, 3, 4, 6, 7, 8, 9, 10, 11]);
  assert.equal(b.huella, a.huella);
});

test('exportar por partes entre cuadro y cuadro, con retrocesos: el mismo estado; el punto no se poda mientras dura y un reinicio lo corta', () => {
  const sim = simComoWasm({ semilla: 5, humanos: 2 }), rb = crearRollbackIsla({ sim, humanos: 2, maxAtras: 40 }), partes = [];
  rb.avanzar(60);
  const it = rb.partes(29);
  let r;
  for (let c = 60; !(r = it.next()).done; c += 20) {
    partes.push(r.value);
    rb.registro(1, [c - 5, A(c)]);   // tarde: rehace desde c - 5
    rb.avanzar(c + 20);
  }
  assert.equal(r.value, true);
  const recto = crearRollbackIsla({ sim: simComoWasm({ semilla: 5, humanos: 2 }), humanos: 2 });
  recto.avanzar(60);
  assert.deepEqual(Buffer.concat(partes), Buffer.from(recto.exportar(29)));
  rb.avanzar(rb.cuadro + 60);
  assert.equal(rb.partes(29), null, 'al terminar se poda');
  const f = Math.floor(rb.cuadro / 30) * 30 - 1, corta = rb.partes(f);
  corta.next();
  rb.reiniciar(-1, sim.exportar(), []);
  assert.deepEqual(corta.next(), { value: false, done: true });
});

test('carga tapada: lo que llegue de esos cuadros no cambia nada, se detiene al destaparse y calentar deja el mismo estado sin sonar', () => {
  const correr = (llega, calienta) => {
    const sim = simComoWasm({ semilla: 5, humanos: 2 }), cuadro = sim.cuadro, sonados = [];
    let corridos = 0;
    sim.tapado = () => corridos < 50;
    sim.cuadro = (e, rehecho) => { if (!rehecho) sonados.push(sim.cuadroActual); corridos++; cuadro(e); };
    const rb = crearRollbackIsla({ sim, humanos: 2 });
    if (llega === 'antes') rb.registro(0, [20, A(0)]);
    rb.avanzar(30);
    if (llega === 'tarde') rb.registro(0, [20, A(0)]);
    rb.avanzar(200);
    assert.equal(rb.cuadro, 50); assert.equal(rb.quietos, 50);
    if (calienta) { rb.calentar(12); assert.equal(rb.cuadro, 50); assert.equal(sim.cuadroActual, 50); }
    const alDestapar = sim.huella();
    rb.avanzar(60); rb.registro(0, [52, A(0)]); rb.avanzar(120);
    assert.deepEqual(sonados, Array.from({ length: 120 }, (_, c) => c));
    return [alDestapar, sim.huella(), rb.huella(89)];
  };
  const bien = correr('antes', false);
  assert.deepEqual(correr('tarde', false), bien);
  assert.deepEqual(correr('tarde', true), bien);
  assert.equal(correr(null, false)[0], bien[0], 'tapado, todos quietos');
});
