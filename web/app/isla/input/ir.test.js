import test from 'node:test';
import assert from 'node:assert/strict';
import { irDePuntero, rotacionDePuntero, conIr } from './ir.js';
import { IR_NINGUNO } from '../../golf/sim/wsr/wpad.js';
import { getCameraPoints, getTotalTransformation, pointerFromIr } from '../../../remote/fusion.js';

// hex de 32 B → los dos LED en coordenadas de la cámara (y sin el 767 − y que guarda el juego)
const puntos = (hex) => [0, 1].map((i) => { const o = i * 16; return hex.slice(o, o + 8) === '000002ff' ? null : { x: parseInt(hex.slice(o, o + 4), 16), y: 767 - parseInt(hex.slice(o + 4, o + 8), 16) }; });
const camaraDe = (x, y, verticalOffset) => getCameraPoints(getTotalTransformation({ rotation: rotacionDePuntero(x, y), recenteredPitch: 0 }, { verticalOffset }));

test('el puntero del celular (±1 = borde) vuelve a salir de la cámara de Dolphin sin barra elevada (inverso de pointerFromIr)', () => {
  for (const [x, y] of [[0, 0], [0.5, 0], [-0.75, 0.25], [1, 1], [-1, -1], [0.1, -0.9]]) {
    const p = pointerFromIr(camaraDe(x, y, 0));
    assert.ok(Math.abs(p.x - x) < 0.02 && Math.abs(p.y - y) < 0.03, `(${x}, ${y}) → (${p.x.toFixed(3)}, ${p.y.toFixed(3)})`);
  }
});

test('los dos puntos son los de Dolphin con la barra 10 cm arriba (IrDolphin = fusion.js con verticalOffset 0,1) a ±1 px', () => {
  for (const [x, y] of [[0, 0], [0.5, 0.3], [-1, 0], [0.2, -1]]) {
    const mio = puntos(irDePuntero(x, y)), ref = camaraDe(x, y, 0.1);
    for (const i of [0, 1]) {
      assert.ok(mio[i] && ref[i], `(${x}, ${y}) punto ${i} visible`);
      assert.ok(Math.abs(mio[i].x - ref[i].x) <= 1 && Math.abs(mio[i].y - ref[i].y) <= 1, `(${x}, ${y}) punto ${i}: ${JSON.stringify(mio[i])} vs ${JSON.stringify(ref[i])}`);
    }
  }
});

test('apuntar a la derecha mueve la barra a la izquierda de la cámara y hacia abajo la mueve en y; al centro, simétrica', () => {
  const c = puntos(irDePuntero(0, 0)), d = puntos(irDePuntero(1, 0)), b = puntos(irDePuntero(0, 1));
  assert.ok(Math.abs((c[0].x + c[1].x) / 2 - 512) <= 1.5, 'centrada en x');
  assert.ok((d[0].x + d[1].x) / 2 < (c[0].x + c[1].x) / 2 - 200);
  assert.ok((b[0].y + b[1].y) / 2 > (c[0].y + c[1].y) / 2 + 100);
  assert.ok(c[0].x - c[1].x > 100 && c[0].x - c[1].x < 160, 'separación de los dos LED en la cámara');
});

test('fuera de la cámara no hay puntos (el juego pierde el puntero); sin puntero (NaN) tampoco', () => {
  assert.equal(irDePuntero(5, 0), IR_NINGUNO);
  assert.equal(irDePuntero(NaN, 0), IR_NINGUNO);
  assert.equal(irDePuntero(0, 40), IR_NINGUNO);
});

test('conIr escribe los 32 bytes IR del registro WPAD (0x08–0x27) y no toca el resto', () => {
  const r = new Uint8Array(0x40).fill(0xaa), hex = irDePuntero(0.3, -0.2);
  conIr(r, hex);
  assert.equal(Buffer.from(r.subarray(8, 0x28)).toString('hex'), hex);
  assert.ok(r.subarray(0, 8).every((v) => v === 0xaa) && r.subarray(0x28).every((v) => v === 0xaa));
});
