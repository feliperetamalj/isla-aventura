// Salida de audio de Isla Aventura: el DSP recompilado del juego (wiiparty-recomp, engine/src/audio) entrega S16 estéreo a 32 o 48 kHz; este
// módulo es el `Mixer` del engine (audio.cpp) portado tal cual: cola → remuestreo con el mismo núcleo (16 tomas, 512 fases, corte 0,95,
// ventana Blackman) hasta la tasa del dispositivo, latencia objetivo 60 ms, tope 200 ms, corrección de tasa ±0,5 % según el nivel de la
// cola, y fundido de 4 ms al quedarse sin datos o recuperarse. Se usa dentro de un AudioWorklet (al final se registra el procesador) y en
// Node para las pruebas (`Mezclador` exportado). Sin dependencias: el worklet carga este archivo solo.
//   const m = new Mezclador(sampleRate); m.push(int16Entrelazado, cuadros, tasaFuente); m.fill(izq, der, n);
// Diferencias con el nativo: el altavoz del Wii Remote (push_speaker) no se mezcla; la web no lo usa. Y la cola objetivo empieza en 60 ms
// como el nativo, pero sube 20 ms cada vez que se queda sin datos (tope 160 ms): en un celular el sonido llega en ráfagas de 2–4 cuadros
// cuando el juego salta el dibujo (shell/play.js) y una cola de 60 ms se cortaba entre ráfaga y ráfaga (isla-iphone 23-12).
const OBJETIVO_MAX = 0.16, OBJETIVO_PASO = 0.02;
const TAPS = 16, PHASES = 512, CUTOFF = 0.95, PI = Math.PI;
const TARGET = 0.06, MAX_LATENCY = 0.2, MAX_CORRECTION = 0.005, FADE_SECONDS = 0.004;
const f = Math.fround;

let kernel = null;
function nucleo() {
  if (kernel) return kernel;
  kernel = new Float32Array((PHASES + 1) * TAPS);
  for (let phase = 0; phase <= PHASES; phase++) {
    const fraction = phase / PHASES;
    let sum = 0;
    const w = new Float64Array(TAPS);
    for (let tap = 0; tap < TAPS; tap++) {
      const x = tap - (TAPS / 2 - 1) - fraction;
      const sinc = x === 0 ? CUTOFF : Math.sin(PI * CUTOFF * x) / (PI * x);
      const t = (x + TAPS / 2) / TAPS;
      const window = 0.42 - 0.5 * Math.cos(2 * PI * t) + 0.08 * Math.cos(4 * PI * t);
      kernel[phase * TAPS + tap] = f(sinc * window);   // el nativo guarda float antes de normalizar
      w[tap] = kernel[phase * TAPS + tap];
      sum += sinc * window;
    }
    for (let tap = 0; tap < TAPS; tap++) kernel[phase * TAPS + tap] = f(kernel[phase * TAPS + tap] / sum);
  }
  return kernel;
}

export class Mezclador {
  constructor(deviceRate) {
    this.deviceRate = deviceRate;
    this.sourceRate = 32000;
    this.cap = 1 << 16;                          // cuadros (≥ 0,2 s a 48 kHz con holgura)
    this.qL = new Float32Array(this.cap); this.qR = new Float32Array(this.cap);
    this.head = 0; this.size = 0;
    this.position = 0; this.gain = 0; this.primed = false;
    this.histL = new Float32Array(TAPS); this.histR = new Float32Array(TAPS);
    this.objetivo = TARGET;                      // s; sube con cada corte (arriba)
    this.stats = { faltan: 0, recortes: 0, min: Infinity, max: 0, objetivo: TARGET * 1000 };
    this.k = nucleo();
  }

  // frames: Int16Array entrelazado L,R (count cuadros) a `rate`
  push(frames, count, rate) {
    this.sourceRate = rate;
    for (let i = 0; i < count; i++) {
      if (this.size === this.cap) { this.head = (this.head + 1) % this.cap; this.size--; }   // desborde: lo más viejo
      const at = (this.head + this.size) % this.cap;
      this.qL[at] = frames[2 * i] / 32768; this.qR[at] = frames[2 * i + 1] / 32768;
      this.size++;
    }
  }

  fill(outL, outR, n) {
    const src = this.sourceRate, st = this.stats;
    const limit = Math.trunc(Math.max(MAX_LATENCY, this.objetivo + 0.1) * src), target = Math.trunc(this.objetivo * src);
    st.min = Math.min(st.min, this.size); st.max = Math.max(st.max, this.size);
    if (this.size > limit) {
      const drop = this.size - target;
      this.head = (this.head + drop) % this.cap; this.size -= drop;
      this.gain = 0; st.recortes++;
    }
    if (!this.primed && this.size >= target) this.primed = true;
    const error = (this.size - target) / target;
    const correction = Math.min(MAX_CORRECTION, Math.max(-MAX_CORRECTION, error * MAX_CORRECTION));
    const step = (src / this.deviceRate) * (1 + correction);
    const fade = f(1 / (FADE_SECONDS * this.deviceRate));
    const hL = this.histL, hR = this.histR, k = this.k;
    for (let i = 0; i < n; i++) {
      if (this.primed) {
        this.position += step;
        while (this.position >= 1) {
          this.position -= 1;
          hL.copyWithin(0, 1); hR.copyWithin(0, 1);
          if (this.size > 0) {
            hL[TAPS - 1] = this.qL[this.head]; hR[TAPS - 1] = this.qR[this.head];
            this.head = (this.head + 1) % this.cap; this.size--;
          } else {
            st.faltan++; this.primed = false;
            this.objetivo = Math.min(OBJETIVO_MAX, this.objetivo + OBJETIVO_PASO);
            st.objetivo = Math.round(this.objetivo * 1000);
          }
        }
      }
      this.gain = this.primed ? Math.min(1, f(this.gain + fade)) : Math.max(0, f(this.gain - fade));
      const w = Math.trunc(this.position * PHASES) * TAPS;
      let l = 0, r = 0;
      for (let t = 0; t < TAPS; t++) { l = f(l + f(hL[t] * k[w + t])); r = f(r + f(hR[t] * k[w + t])); }
      outL[i] = f(l * this.gain); outR[i] = f(r * this.gain);
    }
  }
}

// Registro del procesador cuando este archivo corre dentro de un AudioWorklet
if (typeof AudioWorkletGlobalScope !== 'undefined' || typeof registerProcessor === 'function') {
  // eslint-disable-next-line no-undef
  registerProcessor('isla-salida', class extends AudioWorkletProcessor {
    constructor() {
      super();
      // sampleRate es global del worklet
      // eslint-disable-next-line no-undef
      this.m = new Mezclador(sampleRate);
      this.cuadros = 0;
      this.port.onmessage = (e) => {
        const d = e.data;
        if (d.tipo === 'pcm') { this.m.push(d.pcm, d.cuadros, d.tasa); this.port.postMessage({ tipo: 'cola', cola: this.m.size, sonando: this.m.primed }); }
        else if (d.tipo === 'vaciar') { this.m.size = 0; this.m.head = 0; this.m.primed = false; }
      };
    }
    process(_in, out) {
      const o = out[0];
      this.m.fill(o[0], o[1] ?? o[0], o[0].length);
      this.cuadros += o[0].length;
      // eslint-disable-next-line no-undef
      if (this.cuadros >= sampleRate) {
        this.cuadros = 0;
        const s = this.m.stats;
        this.port.postMessage({ tipo: 'estado', ...s, min: Number.isFinite(s.min) ? s.min : 0 });
        s.faltan = 0; s.recortes = 0; s.min = Infinity; s.max = 0;
      }
      return true;
    }
  });
}
