// isla-sonido: audio de Wii Party (SUPE01) → ~/wsr-assets-isla/sonido/{bgm,voice,sfx}/ (AAC en .m4a) + índices + tabla de ids del juego.
//   node pipeline/isla/audio/build-audio.mjs [bgm|voice|sfx|tabla|merge|all] [regex sobre el nombre del sonido]
//   Variables: SND (carpeta sound del disco, por defecto ~/WiiPartyRE/disc/files/sound), OUT (por defecto ~/wsr-assets-isla/sonido),
//   FFMPEG, SHARD=k/n (solo los sonidos con índice % n == k; escribe index.k.json, `merge` los junta), RESUME=1, VERBOSE=1.
// - Música (BRSTM STRM_WP_*): bgm/<STRM_…>.m4a, estéreo 128 kb/s, 32 kHz, con puntos de loop en bgm/index.json.
// - Voces en stream (V_BINGO, V_TRUMP_KARTA, V_TELOP, V_WII; de las localizadas solo sp_US = español de América): voice/, mono 64 kb/s.
// - Efectos (wp_sound.brsar: secuencias RSEQ + bancos RBNK y sonidos "wave" RWSD; McVoice.brsar = voz del presentador): sfx/<SONIDO>.m4a
//   con el volumen del BRSAR aplicado. Motor: pipeline/audio (port de nw4r::snd). Notas: docs/isla/SONIDO.md
// - tabla: sonidos-datos.js (junto a los m4a, fuera de git) = id del BRSAR → [nombre, tipo, carpeta, archivo, volumen, prioridad, jugador, userParam, param3d]
//   (el id que recibe StartSound en la VM es el índice en la BRSAR; McVoice.brsar tiene su propia tabla)
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBrsar } from '../../audio/brsar.js';
import { parseRbnk } from '../../audio/rbnk.js';
import { parseRseq } from '../../audio/rseq.js';
import { parseRwar } from '../../audio/rwar.js';
import { parseRwsd, renderWaveSound } from '../../audio/rwsd.js';
import { renderSequence } from '../../audio/render.js';
import { DSP_RATE } from '../../audio/channel.js';
import { AAC_PRIMING } from '../../audio/encode.js';
import { decodeBrstm } from '../../audio/brstm.js';
import { homedir } from 'node:os';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const SND = process.env.SND ?? join(homedir(), 'WiiPartyRE/disc/files/sound');
const OUT = process.env.OUT ?? join(homedir(), 'wsr-assets-isla/sonido');
const FFMPEG = process.env.FFMPEG ?? (existsSync(join(homedir(), 'wsr-herr/ffmpeg/ffmpeg')) ? join(homedir(), 'wsr-herr/ffmpeg/ffmpeg') : 'ffmpeg');
const [SK, SN] = (process.env.SHARD ?? '0/1').split('/').map(Number);
const enTrozo = (id) => id % SN === SK;
const indexFile = (dir) => join(dir, SN > 1 ? `index.${SK}.json` : 'index.json');
const VARIANTS = 3;
const OTHER_LANG = /^(en|fr|du|ge|it)_(US|EU)_|^sp_EU_/; // localizaciones que no son sp_US

export function ffmpegEncode(L, R, inRate, outPath, { bitrate = '128k', mono = false, outRate = inRate } = {}) {
  const n = L.length, ch = mono ? 1 : 2, b = Buffer.alloc(n * 4 * ch);
  // Sin muestras, spawnSync no cierra la entrada y ffmpeg queda esperando
  if (!n) throw new Error('sonido vacío (0 muestras)');
  for (let i = 0; i < n; i++) {
    if (mono) b.writeFloatLE(L[i], i * 4);
    else { b.writeFloatLE(L[i], i * 8); b.writeFloatLE(R[i], i * 8 + 4); }
  }
  const args = ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', String(inRate), '-ac', String(ch), '-i', 'pipe:0'];
  if (outRate !== inRate) args.push('-af', `aresample=${outRate}:filter_size=64:cutoff=0.97`, '-ar', String(outRate));
  args.push('-c:a', 'aac', '-b:a', bitrate, '-aac_pns', '0', '-movflags', '+faststart', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', outPath);
  const r = spawnSync(FFMPEG, args, { input: b, maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr}`);
}
const peakOf = (L, R) => { let p = 0; for (let i = 0; i < L.length; i++) p = Math.max(p, Math.abs(L[i]), Math.abs(R[i])); return p; };
const db = (x) => (x > 0 ? +(20 * Math.log10(x)).toFixed(1) : -Infinity);
const isMono = (L, R) => { for (let i = 0; i < L.length; i++) if (Math.abs(L[i] - R[i]) > 1e-6) return false; return true; };
const sec = (n, rate) => +(n / rate).toFixed(6);

// ---------- Streams (música y voces) ----------
function buildStreams(kind, filter, index, ar) {
  const dir = join(OUT, kind);
  mkdirSync(dir, { recursive: true });
  for (const s of ar.sounds) {
    if (s.type !== 'strm' || !enTrozo(s.id)) continue;
    const ext = ar.files[s.fileId]?.extPath ?? '';
    const isVoice = /(^|\/)(\w+_)?V_/.test(ext.split('/').pop());
    if ((kind === 'voice') !== isVoice) continue;
    if (OTHER_LANG.test(ext.split('/').pop()) || (filter && !filter.test(s.name))) continue;
    const src = join(SND, ext);
    if (!existsSync(src)) { index[s.name] = { error: `falta ${ext}` }; continue; }
    const { h, ch } = decodeBrstm(readFileSync(src));
    const L = ch[0], R = ch[1] ?? ch[0];
    const mono = h.channels === 1;
    const file = `${s.name}.m4a`;
    ffmpegEncode(L, R, h.sampleRate, join(dir, file), kind === 'voice' || mono ? { bitrate: '64k', mono: true } : { bitrate: '128k' });
    const extraTracks = [];
    for (let t = 1; t * 2 + 1 < h.channels; t++) {
      const f = `${s.name}_track${t}.m4a`;
      ffmpegEncode(ch[t * 2], ch[t * 2 + 1], h.sampleRate, join(dir, f));
      extraTracks.push(f);
    }
    index[s.name] = {
      file, source: ext, loop: h.loop, loopStart: h.loop ? sec(h.loopStart, h.sampleRate) : null, loopEnd: h.loop ? sec(h.totalSamples, h.sampleRate) : null,
      duration: sec(h.totalSamples, h.sampleRate), sampleRate: h.sampleRate, samples: h.totalSamples, loopStartSample: h.loop ? h.loopStart : null,
      codec: h.codecName, channels: h.channels, volume: +(s.volume / 127).toFixed(4), volumeApplied: false, player: ar.players[s.playerId]?.name ?? null,
      aacPriming: AAC_PRIMING, peakDb: db(peakOf(L, R)), ...(extraTracks.length ? { extraTracks } : {}),
    };
    console.log(`${s.name.padEnd(28)} ${index[s.name].duration.toFixed(2).padStart(7)} s ${h.channels} can.${h.loop ? ` loop ${index[s.name].loopStart.toFixed(3)}–fin` : ''}`);
  }
}

// ---------- Efectos ----------
const SFX_SKIP = /^SEQ_SETEST|_SPEAKER$/; // pruebas de sonido y variantes para el altavoz del Wii Remote
// save(index) se llama cada 20 sonidos (si el proceso muere, no se pierde lo hecho); con RESUME=1 se saltan los que ya
// están en el índice con su archivo
function buildSfx(filter, index, ars, save = () => {}) {
  let done = 0;
  const dir = join(OUT, 'sfx');
  mkdirSync(dir, { recursive: true });
  for (const { ar, brsar } of ars) {
    const bankCache = new Map(), seqCache = new Map(), wsdCache = new Map();
    const bankOf = (id) => {
      if (!bankCache.has(id)) { const f = ar.fileData(ar.banks[id].fileId); bankCache.set(id, parseRbnk(f.data, f.wave)); }
      return bankCache.get(id);
    };
    const wsdOf = (fileId) => {
      if (!wsdCache.has(fileId)) { const f = ar.fileData(fileId); wsdCache.set(fileId, { wsd: parseRwsd(f.data), waves: parseRwar(f.wave), wave: f.wave }); }
      return wsdCache.get(fileId);
    };
    for (const s of ar.sounds) {
      if (s.type === 'strm' || !enTrozo(s.id) || SFX_SKIP.test(s.name) || OTHER_LANG.test(s.name) || (filter && !filter.test(s.name))) continue;
      if (process.env.RESUME && index[s.name]?.file && existsSync(join(dir, index[s.name].file))) continue;
      if (++done % 20 === 0) save(index);
      const vol = s.volume / 127;
      const base = { brsar, kind: s.type, volume: +vol.toFixed(4), volumeApplied: true, player: ar.players[s.playerId]?.name ?? null, priority: s.playerPriority };
      try {
        let out;
        if (s.type === 'seq') {
          let seq = seqCache.get(s.fileId);
          if (!seq) { seq = parseRseq(ar.fileData(s.fileId).data); seqCache.set(s.fileId, seq); }
          const opts = { data: seq.data, offset: s.seq.dataOffset, allocTrack: s.seq.allocTrack, bank: bankOf(s.seq.bankId), channelPriority: s.seq.channelPriority,
            releasePriorityFix: s.seq.releasePriorityFix, panMode: s.panMode, panCurve: s.panCurve, maxSec: 12, loopSearchSec: 30, tailSec: 1, extraPasses: 1 };
          const render = (seed) => {
            const r = renderSequence({ ...opts, seed });
            let cut = r.length, loop = null;
            if (r.loop) { loop = { start: r.loop.start, end: r.loop.start + r.loop.length }; cut = Math.min(r.length, loop.end); }
            else if (!r.info.finished) {
              // Ambiente infinito sin período exacto: loop de 8 s con fundido cruzado de 300 ms (como WSR)
              const b = r.length - DSP_RATE, a = b - 8 * DSP_RATE, x = Math.round(0.3 * DSP_RATE);
              for (let i = 0; i < x; i++) {
                const t = (i + 0.5) / x, fo = Math.cos((t * Math.PI) / 2), fi = Math.sin((t * Math.PI) / 2), d = b - x + i, q = a - x + i;
                r.L[d] = r.L[d] * fo + r.L[q] * fi; r.R[d] = r.R[d] * fo + r.R[q] * fi;
              }
              loop = { start: a, end: b, crossfade: true }; cut = b;
            } else { while (cut > 1 && Math.abs(r.L[cut - 1]) < 1e-6 && Math.abs(r.R[cut - 1]) < 1e-6) cut--; }
            const L = r.L.slice(0, cut).map((v) => Math.max(-1, Math.min(1, v * vol))), R = r.R.slice(0, cut).map((v) => Math.max(-1, Math.min(1, v * vol)));
            return { L, R, loop, info: r.info };
          };
          const first = render();
          const mono = isMono(first.L, first.R);
          const enc = (x, f) => ffmpegEncode(x.L, x.R, DSP_RATE, join(dir, f), mono ? { bitrate: '64k', mono: true } : { bitrate: '128k' });
          const file = `${s.name}.m4a`;
          enc(first, file);
          const variants = [];
          if (first.info.usedRandom && first.info.finished && first.L.length / DSP_RATE <= 3) {
            variants.push(file);
            for (let v = 1; v < VARIANTS; v++) { const f = `${s.name}.v${v}.m4a`; enc(render((0x12345678 + v * 0x9e3779b9) | 0), f); variants.push(f); }
          }
          out = { file, ...base, duration: sec(first.L.length, DSP_RATE), sampleRate: DSP_RATE, channels: mono ? 1 : 2,
            loop: first.loop ? { start: sec(first.loop.start, DSP_RATE), end: sec(first.loop.end, DSP_RATE), ...(first.loop.crossfade ? { crossfade: true } : {}) } : null,
            peakDb: db(peakOf(first.L, first.R)), ...(variants.length ? { variants } : {}), ...(first.info.usedVars ? { usesVariables: true } : {}) };
        } else if (s.type === 'wave') {
          const { wsd, waves, wave } = wsdOf(s.fileId);
          const ws = wsd.sounds[s.wave.subNo];
          const r = renderWaveSound(ws, waves, wave);
          const L = r.L.map((v) => Math.max(-1, Math.min(1, v * vol))), R = r.R.map((v) => Math.max(-1, Math.min(1, v * vol)));
          const mono = isMono(L, R), file = `${s.name}.m4a`;
          const outRate = [22050, 32000, 44100, 48000].includes(r.rate) ? r.rate : DSP_RATE;
          ffmpegEncode(L, R, r.rate, join(dir, file), mono ? { bitrate: '64k', mono: true, outRate } : { bitrate: '128k', outRate });
          const note = ws.notes[ws.tracks.flat()[0]?.noteIndex ?? 0];
          out = { file, ...base, duration: sec(L.length, r.rate), sampleRate: outRate, channels: mono ? 1 : 2, loop: r.loop,
            pitch: +(ws.info.pitch * note.pitch).toFixed(4), noteVolume: note.volume, pan: note.pan, peakDb: db(peakOf(L, R)) };
        } else continue;
        index[s.name] = out;
        if (process.env.VERBOSE) console.log(`${s.name.padEnd(36)} ${s.type.padEnd(4)} ${out.duration.toFixed(2).padStart(6)} s pico ${String(out.peakDb).padStart(6)} dB${out.loop ? ' loop' : ''}${out.variants ? ` +${out.variants.length - 1} var.` : ''}`);
      } catch (err) {
        console.log(`${s.name}: ERROR ${err.message}`);
        index[s.name] = { error: err.message, ...base };
      }
    }
  }
}

// ---------- Tabla de ids ----------
// id → [nombre, tipo, carpeta, archivo, volumen 0–127, prioridad, jugador, userParam, param3d]; carpeta null = no convertido
// (localizaciones que no son sp_US, pruebas y variantes del altavoz del mando). Los efectos guardan el volumen ya aplicado en el m4a:
// el runtime toca sfx/ a volumen 1 y bgm/voice con volumen/127.
function tabla(ar, brsar, base = 0) {
  const fila = (s) => {
    const ext = ar.files[s.fileId]?.extPath?.split('/').pop() ?? '';
    const strm = s.type === 'strm';
    const otra = OTHER_LANG.test(strm ? ext : s.name) || (!strm && SFX_SKIP.test(s.name));
    const carpeta = otra ? null : strm ? (/(^|\/)(\w+_)?V_/.test(ext) ? 'voice' : 'bgm') : 'sfx';
    const p3 = s.param3d ? [s.param3d.flags, s.param3d.decayCurve, s.param3d.decayRatio, s.param3d.dopplerFactor] : null;
    return [s.name, s.type, carpeta, carpeta ? `${s.name}.m4a` : null, s.volume, s.playerPriority, base + s.playerId, s.userParam[0] >>> 0, p3];
  };
  const filas = ar.sounds.map((s) => `  ${s.id}: ${JSON.stringify(fila(s))},`);
  return `export const ${brsar === 'wp_sound' ? 'SONIDOS' : 'SONIDOS_MCVOICE'} = Object.freeze({\n${filas.join('\n')}\n});\n`;
}

const sortKeys = (idx) => Object.fromEntries(Object.entries(idx).sort(([a], [b]) => a.localeCompare(b)));
const load = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : {});
const save = (p, idx) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, JSON.stringify(sortKeys(idx), null, 1) + '\n'); };

function main() {
  const args = process.argv.slice(2);
  const what = ['bgm', 'voice', 'sfx', 'tabla', 'merge', 'all'].includes(args[0]) ? args.shift() : 'all';
  const filter = args[0] ? new RegExp(args[0]) : null;
  const wp = parseBrsar(readFileSync(join(SND, 'wp_sound.brsar')));
  const mc = parseBrsar(readFileSync(join(SND, 'McVoice.brsar')));
  const t0 = Date.now();
  if (what === 'merge') {
    for (const kind of ['bgm', 'voice', 'sfx']) {
      const dir = join(OUT, kind), all = load(join(dir, 'index.json'));
      for (const f of existsSync(dir) ? readdirSync(dir) : []) if (/^index\.\d+\.json$/.test(f)) Object.assign(all, load(join(dir, f)));
      save(join(dir, 'index.json'), all);
      console.log(`${kind}: ${Object.keys(all).length} en el índice`);
    }
    return;
  }
  if (what === 'tabla' || what === 'all') {
    const js = `// Generado por pipeline/isla/audio/build-audio.mjs desde wp_sound.brsar y McVoice.brsar (no editar a mano; sin datos del disco: solo nombres, ids y\n`
      + `// parámetros). id (índice en la BRSAR; el que recibe SoundArchivePlayer::StartSound) → [nombre, tipo (seq/strm/wave), carpeta de assets/isla/sonido\n`
      + `// (null = no convertido), archivo, volumen 0–127, prioridad del jugador, jugador (índice en JUGADORES), userParam, param3d [banderas, curva, razón, doppler]]\n`
      + `// JUGADORES = los de wp_sound y, detrás, los de McVoice (sus filas llevan el índice ya desplazado).\n`
      + tabla(wp, 'wp_sound') + tabla(mc, 'McVoice', wp.players.length)
      + `export const JUGADORES = Object.freeze(${JSON.stringify([...wp.players, ...mc.players].map((p) => [p.name, p.playableSoundCount]))});\n`;
    const out = join(OUT, 'sonidos-datos.js');   // fuera de git: la tabla de ids es derivada del disco
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, js);
    console.log(`tabla: ${wp.sounds.length} + ${mc.sounds.length} sonidos → ${out}`);
    if (what === 'tabla') return;
  }
  for (const kind of ['bgm', 'voice']) {
    if (what !== 'all' && what !== kind) continue;
    const p = indexFile(join(OUT, kind)), index = load(p);
    buildStreams(kind, filter, index, wp);
    save(p, index);
  }
  if (what === 'all' || what === 'sfx') {
    const p = indexFile(join(OUT, 'sfx')), index = load(p);
    buildSfx(filter, index, [{ ar: wp, brsar: 'wp_sound' }, { ar: mc, brsar: 'McVoice' }], (idx) => save(p, idx));
    save(p, index);
    const ok = Object.values(index).filter((e) => !e.error).length;
    console.log(`efectos: ${ok} convertidos, ${Object.keys(index).length - ok} con error`);
  }
  console.log(`listo en ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}

main();
