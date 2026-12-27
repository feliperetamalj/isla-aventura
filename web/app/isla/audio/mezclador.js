// Salida de audio de Isla Aventura: el DSP recompilado del juego (wiiparty-recomp, engine/src/audio) entrega S16 estéreo a 32 o 48 kHz; este
// módulo es el `Mixer` del engine (audio.cpp) portado tal cual: cola → remuestreo con el mismo núcleo (16 tomas, 512 fases, corte 0,95,
// ventana Blackman) hasta la tasa del dispositivo, latencia objetivo 60 ms, tope 200 ms, corrección de tasa ±0,5 % según el nivel de la
// cola, y fundido de 4 ms al recuperarse o al botar cola. Se usa dentro de un AudioWorklet (al final se registra el procesador) y en
// Node para las pruebas (`Mezclador` exportado). Sin dependencias: el worklet carga este archivo solo.
//   const m = new Mezclador(sampleRate); m.push(int16Entrelazado, cuadros, tasaFuente); m.fill(izq, der, n);
// Diferencias con el nativo: el altavoz del Wii Remote (push_speaker) no se mezcla; la web no lo usa. Y la cola objetivo empieza en 60 ms
// como el nativo, pero sube 20 ms cada vez que se queda sin datos (tope 160 ms): en un celular el sonido llega en ráfagas de 2–4 cuadros
// cuando el juego salta el dibujo (shell/play.js) y una cola de 60 ms se cortaba entre ráfaga y ráfaga (isla-iphone 23-12). Sin datos no hay
// hueco: se repite el último trocito (repite), porque cada hueco se oía como un crack (Felipe 25-12).
const OBJETIVO_MAX = 0.16, OBJETIVO_PASO = 0.02;
const TAPS = 16, PHASES = 512, CUTOFF = 0.95, PI = Math.PI;
const TARGET = 0.06, MAX_LATENCY = 0.2, MAX_CORRECTION = 0.005, FADE_SECONDS = 0.004;
const TAPA = 0.15, PARECIDO = 0.004, VUELTA = [0.008, 0.03], COSTURA = 0.002;   // s: ver repite()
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
    this.position = 0; this.gain = 0; this.primed = false; this.bota = false;
    this.repetido = false; this.vuelta = 0;      // lo que suena es un trozo ya tocado (repite) y su largo
    this.histL = new Float32Array(TAPS); this.histR = new Float32Array(TAPS);
    this.objetivo = TARGET;                      // s; sube con cada corte (arriba)
    this.stats = { faltan: 0, recortes: 0, min: Infinity, max: 0, objetivo: TARGET * 1000 };
    this.k = nucleo();
  }

  // Se acabó la cola: en vez de un hueco, vuelve a tocar el último trocito (8–30 ms, el largo cuya onda mejor calza con lo recién tocado). Termina justo
  // donde terminaba la cola, así que lo que llegue después sigue sin costura; si no llega nada, se apaga en 150 ms. Con un golpe o ruido ningún largo
  // calza: la diferencia en la costura se reparte en 2 ms, que si no cada vuelta era un clic tan fuerte como el sonido (isla-red 27-12).
  repite() {
    const c = this.cap - 1, q = this.qL, z = this.qR, fin = this.head + this.cap;
    if (this.repetido) { this.head = (fin - this.vuelta) & c; this.size = this.vuelta; return; }
    const W = Math.round(PARECIDO * this.sourceRate), V = Math.round(COSTURA * this.sourceRate);
    let mejor = Infinity, p = 0;
    for (let d = Math.round(VUELTA[0] * this.sourceRate), h = Math.round(VUELTA[1] * this.sourceRate); d <= h; d++) {
      let e = 0;
      for (let i = 1; i <= W && e < mejor; i++) { const a = (fin - i) & c, b = (fin - i - d) & c, x = q[a] - q[b], y = z[a] - z[b]; e += x * x + y * y; }
      if (e < mejor) { mejor = e; p = d; }
    }
    const dL = q[(fin - 1) & c] - q[(fin - p - 1) & c], dR = z[(fin - 1) & c] - z[(fin - p - 1) & c];
    for (let i = 0; i < V; i++) { q[(fin - p + i) & c] += dL * (1 - i / V); z[(fin - p + i) & c] += dR * (1 - i / V); }
    this.head = (fin - p) & c; this.size = this.vuelta = p; this.repetido = true;
  }

  // Cola llena (nadie la saca: el contexto está suspendido): se bota la mitad más vieja, menos sus primeros 5 ms, para que fill baje sobre lo que seguía
  desborda() {
    const c = this.cap - 1, D = this.cap >> 1;
    for (let i = Math.round(0.005 * this.sourceRate) - 1; i >= 0; i--) { const a = (this.head + i) & c, b = (a + D) & c; this.qL[b] = this.qL[a]; this.qR[b] = this.qR[a]; }
    this.head = (this.head + D) & c; this.size -= D;
  }

  // frames: Int16Array entrelazado L,R (count cuadros) a `rate`
  push(frames, count, rate) {
    this.sourceRate = rate; if (count) this.repetido = false;
    for (let i = 0; i < count; i++) {
      if (this.size === this.cap) this.desborda();
      const at = (this.head + this.size) % this.cap;
      this.qL[at] = frames[2 * i] / 32768; this.qR[at] = frames[2 * i + 1] / 32768;
      this.size++;
    }
  }

  fill(outL, outR, n) {
    const src = this.sourceRate, st = this.stats;
    const limit = Math.trunc(Math.max(MAX_LATENCY, this.objetivo + 0.1) * src), target = Math.trunc(this.objetivo * src);
    st.min = Math.min(st.min, this.size); st.max = Math.max(st.max, this.size);
    if (this.size > limit) this.bota = true;
    if (!this.primed && !this.gain && this.size >= target) this.primed = true;   // tras vaciar, primero termina de bajar lo que sonaba
    const error = (this.size - target) / target;
    const correction = Math.min(MAX_CORRECTION, Math.max(-MAX_CORRECTION, error * MAX_CORRECTION));
    const step = (src / this.deviceRate) * (1 + correction);
    const fade = f(1 / (FADE_SECONDS * this.deviceRate)), apaga = f(1 / (TAPA * this.deviceRate));
    const hL = this.histL, hR = this.histR, k = this.k;
    for (let i = 0; i < n; i++) {
      if (this.primed) {
        this.position += step;
        while (this.position >= 1) {
          this.position -= 1;
          hL.copyWithin(0, 1); hR.copyWithin(0, 1);
          if (!this.size) {
            if (!this.repetido) { st.faltan++; this.objetivo = Math.min(OBJETIVO_MAX, this.objetivo + OBJETIVO_PASO); st.objetivo = Math.round(this.objetivo * 1000); }
            this.repite();
          }
          hL[TAPS - 1] = this.qL[this.head]; hR[TAPS - 1] = this.qR[this.head];
          this.head = (this.head + 1) % this.cap; this.size--;
        }
      }
      if (this.bota && !this.gain) {   // ya en silencio: se bota lo que sobra y vuelve a subir
        const drop = Math.max(0, this.size - target);
        this.head = (this.head + drop) % this.cap; this.size -= drop; this.bota = false; st.recortes++;
      }
      this.gain = this.primed && !this.bota && !this.repetido ? Math.min(1, f(this.gain + fade)) : Math.max(0, f(this.gain - (this.repetido ? apaga : fade)));
      if (this.repetido && !this.gain) { this.primed = this.repetido = false; this.head = (this.head + this.size) % this.cap; this.size = 0; }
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
        else if (d.tipo === 'vaciar') { this.m.size = 0; this.m.head = 0; this.m.primed = this.m.repetido = false; }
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
