// Isla Aventura como deporte del sitio: la ficha, la presencia de amigos, el ícono y los datos de la landing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DEPORTES, deporte } from '../../shell/deportes.js';
import { DEPORTE_IDS, actividadDe, textoPresencia } from '../../shell/presencia.js';
import { DATOS } from '../../../../scripts/landing-deportes-datos.mjs';

const web = (...p) => new URL(`../../../${p.join('/')}`, import.meta.url);

test('la ficha «Isla Aventura» tiene id isla y el servidor la deja pasar en la presencia', () => {
  assert.equal(deporte('isla')?.nombre, 'Isla Aventura');
  assert.equal(DEPORTES.filter((d) => d.id === 'isla').length, 1);
  assert.ok(DEPORTE_IDS.includes('isla'));
});

test('presencia: menú, preparación y juego de Isla Aventura', () => {
  for (const n of ['isla', 'islaPrep']) assert.deepEqual(actividadDe(n), { deporte: 'isla', modo: 'menu' });
  assert.deepEqual(actividadDe('islaPlay', { asientos: [] }), { deporte: 'isla', modo: 'jugando' });
  assert.equal(textoPresencia(actividadDe('isla')), 'En el menú de Isla Aventura');
  assert.equal(textoPresencia(actividadDe('islaPlay')), 'Jugando Isla Aventura');
  assert.deepEqual(actividadDe('pair', { next: { screen: 'islaPlay' } }), { deporte: 'isla', modo: 'menu' });
});

test('el ícono es un SVG propio con el mismo marco que los demás deportes', () => {
  const svg = fs.readFileSync(web('icons/deportes/isla.svg'), 'utf8');
  const basquet = fs.readFileSync(web('icons/deportes/basquet.svg'), 'utf8');
  assert.match(svg, /^<svg [^>]*viewBox="0 0 128 128"/);
  assert.ok(svg.includes('<rect width="128" height="128" rx="32" fill="#E4F3FF"/>') && basquet.includes('<rect width="128" height="128" rx="32" fill="#E4F3FF"/>'));
  assert.equal((svg.match(/<svg/g) ?? []).length, 1);
  assert.ok(!/<image|href=/.test(svg), 'sin imágenes incrustadas: nada del disco');
});

test('landing: la ficha de Isla Aventura es «Muy pronto», sin premios y con su ícono y foto', () => {
  const d = DATOS.find((x) => x.slug === 'isla');
  assert.equal(d.nombre, 'Isla Aventura');
  assert.equal(d.origen, 'Wii Party');
  assert.ok(!d.prueba, 'su marca es «Muy pronto», no «En pruebas» (el e2e de la landing cuenta las dos por separado)');
  assert.equal(d.pronto, true);
  assert.deepEqual(d.premios, []);
  assert.ok(fs.existsSync(web('icons/deportes', d.icono + '.svg')));
  assert.ok(d.slug.match(/^[a-z]+$/), 'el servidor solo acepta /home/<letras>');
  for (const w of [480, 864, 1440]) assert.ok(fs.existsSync(web('home/capturas', `isla-${w}.webp`)), `falta isla-${w}.webp`);
});
