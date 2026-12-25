import test from 'node:test';
import assert from 'node:assert/strict';
import { graficosIsla } from './graficos-isla.js';
import { normalizar } from '../../engine/graficos.js';

test('la calidad del aparato llega al motor sin límite de fps (todos los presets); en modo prueba sin preset, lo original', () => {
  const de = (raw, om, prueba = false) => graficosIsla(normalizar(raw, om), prueba);
  assert.deepEqual(de({ preset: 'alta' }), { escala: 2, muestras: 4, cada: 1 });
  assert.deepEqual(de({ preset: 'muybaja' }), { escala: 0.75, muestras: 0, cada: 1 });   // sin límite de fps: parpadeaba en el iPhone
  assert.deepEqual(de(null, 'baja'), { escala: 1, muestras: 0, cada: 1 });
  assert.deepEqual(de({ preset: 'personalizado', avanzado: { resolucion: 1.25, antialias: false, fps: 30 } }, 'alta'), { escala: 1.25, muestras: 0, cada: 1 });
  assert.deepEqual(de(null, 'alta', true), { escala: 1, muestras: 0, cada: 1 });
  assert.deepEqual(de({ preset: 'alta' }, 'alta', true), { escala: 2, muestras: 4, cada: 1 });
});

test('el panel muestra el límite de fps apagado también con el motor nuevo', async () => {
  const { limitesIsla } = await import('./graficos-isla.js');
  assert.ok(limitesIsla(true).campos.includes('fps')); assert.ok(limitesIsla(false).campos.includes('fps'));
});
