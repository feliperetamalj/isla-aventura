// La barra de carga: MB de verdad, sin retroceder, con el reparto y el texto que ve quien juega (kart/shell/partida.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearAvance } from './avance.js';
import { avanceDeCarga } from '../../kart/shell/partida.js';

const armar = (cada = 0) => { let t = 0; const vistos = [], a = crearAvance((p) => vistos.push(p), { ahora: () => t, cada }); return { a, vistos, pasa: (ms) => { t += ms; } }; };
const luego = () => new Promise((ok) => setTimeout(ok));

test('baja, prepara y nunca retrocede; el texto lleva los MB reales', async () => {
  const { a, vistos } = armar();
  a.pide('motor', Promise.resolve(19e6)); a.pide('disco', 29e6);
  a.llega('disco', 5e6);
  assert.equal(vistos.length, 0);   // falta el tamaño del motor: el total todavía mentiría
  await luego();
  a.llega('motor', 7e6);
  assert.equal(avanceDeCarga(vistos.at(-1))[1], 'Bajando Isla Aventura · 12 de 48 MB');
  a.prepara(0.1);
  assert.equal(avanceDeCarga(vistos.at(-1))[1], 'Bajando Isla Aventura · 12 de 48 MB');   // el juego ya corre tapado, pero manda lo que falta bajar
  a.termina('motor'); a.llega('disco', 24e6); a.termina('disco');
  assert.equal(avanceDeCarga(vistos.at(-1))[1], 'Preparando el juego (la primera vez tarda unos segundos)…');
  a.prepara(0.6, 'Preparando gráficos');
  assert.equal(avanceDeCarga(vistos.at(-1))[1], 'Preparando gráficos…');
  a.pide('tarde', 1e6); a.prepara(0.7);   // algo que se pide al final: se espera, la barra se queda
  a.prepara(0.2); a.termina('tarde'); a.prepara(1);
  const barra = vistos.map((p) => avanceDeCarga(p)[0]);
  assert.deepEqual(barra, [...barra].sort((x, y) => x - y));
  assert.equal(+barra.at(-1).toFixed(3), 0.95);
  assert.deepEqual([vistos.at(-1).bytes, vistos.at(-1).total], [49e6, 49e6]);
});

test('un archivo que falla, uno sin tamaño y uno más largo de lo dicho no dejan la barra a medias', async () => {
  const { a, vistos } = armar();
  a.pide('falla', 10); a.pide('sin', Promise.resolve(0)); a.pide('largo', 10);
  a.llega('sin', 7); a.termina('sin');
  await luego();
  a.llega('falla', 3); a.termina('falla'); a.llega('falla', 5);
  a.llega('largo', 12); a.termina('largo');
  assert.deepEqual([vistos.at(-1).bytes, vistos.at(-1).total], [29, 29]);
});

test('avisa cada tanto, y al instante cuando cambia lo que está haciendo', () => {
  const { a, vistos, pasa } = armar(100);
  a.pide('x', 100);
  for (let i = 0; i < 50; i++) { a.llega('x', 1); pasa(10); }
  assert.equal(vistos.length, 5);
  a.termina('x'); a.prepara(0.5, 'Preparando gráficos');
  assert.equal(vistos.length, 7);
});
