import { temaDeMenu } from '../../shell/sound.js';

// STRM_WP_26, menú principal. El inicio se oye una vez antes del bucle del disco.
export const { precargar: precargarMenuIsla, tocar: musicaIsla } = temaDeMenu('ISLA_MENU', {
  file: '../isla/menu/principal.m4a', kind: 'bgm', volume: 90 / 127,
  durationSec: 2320211 / 32000, loop: { start: 86016 / 32000, end: 2320211 / 32000 },
  sampleRate: 32000, aacPriming: 1024,
});
