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
