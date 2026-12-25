// Lectura de arranque entre cuadros. Ejecución opcional sobre una captura del menú principal.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { leerArranque } from './escena.mjs';

const ram = new Map();
const leer = (p, n) => {
  assert.ok((p >= 0x80000000 && p + n <= 0x81800000) || (p >= 0x90000000 && p + n <= 0x94000000));
  return (ram.get(p) ?? 0) | 0; // El wasm entrega i32 con signo.
};
const ver = () => leerArranque(leer);
function transicion(p, valor) {
  const previo = ram.get(p);
  ram.set(p, valor);
  assert.equal(ver(), null, 'puntero o estado transitorio en ' + p.toString(16));
  ram.set(p, previo);
}

const nodo = 0x80004000, objeto = 0x80004100, rel = 0x80004200, tabla = 0x80004300;
const codigo = 0x80100000, datos = 0x90100000, bss = 0x90200000, tarea = 0x90300000;
function enlazar(nombre, id) {
  ram.set(0x802f5d9c, nodo).set(nodo, objeto).set(objeto + 12, rel);
  ram.set(nodo + 4, nombre.length);
  for (let i = 0; i < nombre.length; i++) ram.set(nodo + 5 + i, nombre.charCodeAt(i));
  ram.set(0x800030c8, rel).set(rel, id).set(rel + 16, tabla);
  ram.set(tabla + 8, codigo + 1).set(tabla + 40, datos).set(tabla + 48, bss);
}

assert.equal(ver(), null);
enlazar('boot', 1);
ram.set(bss, tarea).set(tarea, datos + 0x88).set(datos + 0x94, codigo);
const marca = tarea + 0x1b8;
for (const pulsado of [0, 1]) {
  ram.set(marca, pulsado);
  assert.deepEqual(ver(), { escena: 'boot', marca, pulsado });
}
transicion(0x800030c8, 0);
transicion(rel, 3);
transicion(rel + 16, 0x817ffff0);
transicion(tabla + 48, 0);
transicion(bss, 0x93fffff0);
transicion(tarea, datos + 0x68);
transicion(datos + 0x94, codigo + 4);
transicion(marca, 255);

enlazar('menu', 3);
assert.equal(ver(), null);
const gestor = 0x90400000, pantalla = 0x90500000;
ram.set(tabla + 44, 0x30fa8).set(bss + 8, tarea).set(tarea, datos + 0x68);
ram.set(tarea + 0x1bc, gestor).set(gestor, datos + 0x128).set(gestor + 0x1f4, pantalla);
ram.set(pantalla + 0x37c, 2).set(pantalla + 0x33c, 0xffffffff);
const cuenta = 0x90600000, aviso = 0x90700000;
ram.set(pantalla + 0x398, cuenta);
for (const [id, desplazamiento] of [[1, 0x22f8], [2, 0x1d08], [7, 0x6d90]]) {
  ram.set(gestor + 0x1f0, id).set(pantalla, datos + desplazamiento);
  const esperado = { escena: 'menu', pantalla: id, fase: 2, eleccion: -1 };
  if (id === 7) {
    ram.set(pantalla + 0x39c, 13).set(pantalla + 0x3a0, 1);
    Object.assign(esperado, { mascara: 13, consecutivos: 1 });
  }
  assert.deepEqual(ver(), esperado);
  transicion(pantalla, datos + 0x88);
  transicion(gestor + 0x1f4, 0);
  if (id === 1) {
    transicion(pantalla + 0x398, 0);
    ram.set(cuenta + 8, aviso).set(aviso, datos + 0x2798);
    ram.set(aviso + 0x37c, 2).set(aviso + 0x33c, 0xffffffff);
    for (const escritura of [0, 1]) {
      ram.set(bss + 0x4430, escritura);
      assert.deepEqual(ver().aviso, {
        tipo: 'alta', fase: 2, eleccion: -1, resultadoNand: 0, escritura, direccionEleccion: aviso + 0x33c,
      });
    }
    transicion(aviso, datos + 0x3060);
    transicion(cuenta + 4, aviso);
    ram.set(cuenta + 8, 0).set(cuenta + 4, aviso).set(aviso, datos + 0x3060);
    ram.set(bss + 0x4434, -5);
    assert.deepEqual(ver().aviso, { tipo: 'error', fase: 2, eleccion: -1, resultadoNand: -5 });
    transicion(aviso, datos + 0x2798);
    ram.set(cuenta + 4, 0);
  }
}
if (process.argv[2]) {
  const mem1 = readFileSync(process.argv[2]);
  const actual = leerArranque((p, n) => mem1.readUIntBE(p - 0x80000000, n));
  assert.deepEqual(actual, { escena: 'menu', pantalla: 3, fase: 2, eleccion: -1 });
  console.log('Menú principal de la captura confirmado');
}
console.log('Aviso, carga, alta, error, título, número de jugadores y transiciones comprobados');
