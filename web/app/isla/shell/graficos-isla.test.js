import test from 'node:test';
import assert from 'node:assert/strict';
import { graficosIsla } from './graficos-isla.js';
import { normalizar } from '../../engine/graficos.js';

test('la calidad del aparato llega al motor, con 30 fps solo si alguien los eligió; en modo prueba sin preset, lo original', () => {
  const de = (raw, om, prueba = false) => graficosIsla(normalizar(raw, om), prueba);
  assert.deepEqual(de({ preset: 'alta' }), { escala: 2, muestras: 4, cada: 1 });
  assert.deepEqual(de({ preset: 'muybaja' }), { escala: 0.75, muestras: 0, cada: 2 });
  assert.deepEqual(de(null, 'baja'), { escala: 1, muestras: 0, cada: 1 });   // el celular parte en Baja sin elegirla: 60
  assert.deepEqual(de({ preset: 'baja' }), { escala: 1, muestras: 0, cada: 2 });
  assert.deepEqual(de({ preset: 'personalizado', avanzado: { resolucion: 1.25, antialias: false, fps: 30 } }, 'alta'), { escala: 1.25, muestras: 0, cada: 2 });
  assert.deepEqual(de(null, 'alta', true), { escala: 1, muestras: 0, cada: 1 });
  assert.deepEqual(de({ preset: 'alta' }, 'alta', true), { escala: 2, muestras: 4, cada: 1 });
});

test('en computador sin elección, las integradas reconocidas usan 1× con suavizado y sin tope', () => {
  const de = (nombre) => graficosIsla(normalizar(null, 'alta'), false, () => nombre);
  for (const gpu of ['ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11)', 'AMD Radeon Vega 8 Graphics',
    'AMD Radeon 780M', 'Intel(R) UHD Graphics 620', 'Intel(R) Iris(R) Xe Graphics', 'Intel HD Graphics 530']) {
    assert.deepEqual(de(gpu), { escala: 1, muestras: 4, cada: 1 }, gpu);
  }
  for (const gpu of ['', 'WebKit WebGL', 'NVIDIA GeForce RTX 3080', 'Intel Arc A770', 'Intel Iris Xe MAX Graphics',
    'AMD Radeon RX Vega 56', 'AMD Radeon RX 6800M', 'Apple GPU']) {
    assert.deepEqual(de(gpu), { escala: 2, muestras: 4, cada: 1 }, gpu);
  }
});

test('no se consulta la GPU con elección manual, en modo prueba ni en los ajustes móviles', () => {
  const de = (raw, om = 'alta', prueba = false) => graficosIsla(normalizar(raw, om), prueba, () => assert.fail('leyó la GPU'));
  assert.deepEqual(de({ preset: 'alta' }), { escala: 2, muestras: 4, cada: 1 });
  assert.deepEqual(de({ preset: 'baja' }), { escala: 1, muestras: 0, cada: 2 });
  assert.deepEqual(de({ preset: 'personalizado', avanzado: { resolucion: 1.25, antialias: false, fps: 30 } }), { escala: 1.25, muestras: 0, cada: 2 });
  assert.deepEqual(de(null, 'alta', true), { escala: 1, muestras: 0, cada: 1 });
  assert.deepEqual(de(null, 'baja'), { escala: 1, muestras: 0, cada: 1 });
  assert.deepEqual(de(null, 'media'), { escala: 1.5, muestras: 4, cada: 1 });
});

test('el panel deja elegir los fps solo con el motor que sabe cumplirlos', async () => {
  const { limitesIsla } = await import('./graficos-isla.js');
  assert.ok(!limitesIsla(true).campos.includes('fps')); assert.ok(limitesIsla(false).campos.includes('fps'));
});
