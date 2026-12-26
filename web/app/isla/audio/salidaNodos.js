// La misma salida de audio (salida.js) sin AudioWorklet, para Safari: en el iPhone WebKit pide al parlante bloques de 128 muestras (≈ 3 ms) y no
// hace caso a `latencyHint`; con el teléfono exigido, el JavaScript del worklet no alcanza a llenar cada bloque y cruje sin que ningún contador lo
// vea (bugs.webkit.org 226240). Aquí el mismo Mezclador corre en la página y deja el sonido programado por adelantado en trozos de 512 muestras:
// el hilo del audio solo copia. Se elige en salida.js; `?audio=worklet` vuelve al worklet y `?audio=trozos` fuerza este.
import { Mezclador } from './mezclador.js';

// s: lo programado por adelantado · bajo MINIMO se programa aunque la cola esté vacía (el Mezclador repite el último trocito) · cola objetivo que
// queda además en el Mezclador (sube sola con cada hueco) · menos de MARGEN por delante es tarde para tocar lo ya programado (a eso y a lo de arriba
// se suma el bloque del parlante, baseLatency) · CRUCE: de la tapa a lo nuevo
const BLOQUE = 512, ADELANTO = 0.09, MINIMO = 0.03, COLA = 0.03, MARGEN = 0.005, INICIO = 0.01, CRUCE = 0.004, TIC_MS = 10;
// la tapa: por si la página se detiene más que lo programado, detrás de lo último siempre queda en bucle su trocito final (8–30 ms, el largo cuya
// onda mejor calza, como Mezclador.repite) que se apaga en TAPA; si lo siguiente llega a tiempo, se quita sin que alcance a sonar
const TAPA = 0.15, PARECIDO = 0.004, VUELTA = [0.008, 0.03];

export function crearSalidaNodos({ contexto, destino = null }) {
  const R = contexto.sampleRate, B = contexto.baseLatency || 0, m = new Mezclador(R), bus = contexto.createGain();
  m.objetivo = COLA;
  bus.connect(destino ?? contexto.destination);
  let fin = 0, desde = 0, min = Infinity, max = 0, tapa = null;   // fin: hasta qué muestra del contexto hay sonido programado
  const N = Math.ceil((PARECIDO + VUELTA[1]) * R), ult = [new Float32Array(N + BLOQUE), new Float32Array(N + BLOQUE)];   // lo último que salió
  const estado = { faltan: 0, recortes: 0, min: 0, max: 0, recibidos: 0, huecos: 0 };
  const ahora = () => Math.round(contexto.currentTime * R);
  const total = () => m.size + Math.max(0, fin - ahora()) * m.sourceRate / R;   // en cuadros del juego, como la cola del worklet

  function tapar() {
    const W = Math.round(PARECIDO * R), [x, y] = ult, n = x.length;
    let mejor = Infinity, p = 0;
    for (let d = Math.round(VUELTA[0] * R), h = Math.round(VUELTA[1] * R); d <= h; d++) {
      let e = 0;
      for (let i = n - W; i < n && e < mejor; i++) { const a = x[i] - x[i - d], b = y[i] - y[i - d]; e += a * a + b * b; }
      if (e < mejor) { mejor = e; p = d; }
    }
    const trozo = contexto.createBuffer(2, p, R), nodo = contexto.createBufferSource(), vol = contexto.createGain();
    ult.forEach((u, c) => trozo.getChannelData(c).set(u.subarray(n - p)));
    nodo.buffer = trozo; nodo.loop = true; nodo.connect(vol); vol.connect(bus);
    vol.gain.setValueAtTime(1, fin / R); vol.gain.linearRampToValueAtTime(0, fin / R + TAPA);
    nodo.start(fin / R); nodo.stop(fin / R + TAPA);
    tapa = { nodo, vol, fin };
  }
  // la tapa ya suena: sigue por la misma recta hasta la muestra `en` y de ahí baja en CRUCE, mientras sube lo nuevo
  function destapar(en) {
    const t = (en - tapa.fin) / R;
    if (t + CRUCE < TAPA) { tapa.vol.gain.linearRampToValueAtTime(1 - t / TAPA, en / R); tapa.vol.gain.linearRampToValueAtTime(0, en / R + CRUCE); tapa.nodo.stop(en / R + CRUCE); }
    tapa = null;
  }

  function bombear() {
    const t = ahora(), src = m.sourceRate, objetivo = ADELANTO + m.objetivo;
    if (m.primed) { min = Math.min(min, total()); max = Math.max(max, total()); } else if (m.size < objetivo * src) return;
    if (fin < t + (MARGEN + B) * R) {   // empieza, o la página se detuvo más que lo programado
      if (m.primed) m.stats.faltan++;
      m.gain = 0; fin = t + Math.round((INICIO + B) * R);
      if (tapa) destapar(fin);
    }
    const antes = fin, pide = Math.ceil(BLOQUE * src / R) + 2;
    while (fin - t < ((m.size >= pide ? ADELANTO : MINIMO) + B) * R) {
      const trozo = contexto.createBuffer(2, BLOQUE, R), nodo = contexto.createBufferSource(), d = [trozo.getChannelData(0), trozo.getChannelData(1)];
      m.fill(d[0], d[1], BLOQUE);
      ult.forEach((u, c) => { u.copyWithin(0, BLOQUE); u.set(d[c], u.length - BLOQUE); });
      nodo.buffer = trozo; nodo.connect(bus); nodo.start(fin / R);
      fin += BLOQUE;
      if (!m.primed) break;   // no llegó nada más y ya se apagó
    }
    if (fin > antes) {
      if (tapa) { tapa.nodo.stop(); tapa.vol.disconnect(); tapa = null; }
      if (m.primed) tapar();
    }
    if (t - desde >= R) {
      const s = m.stats;
      Object.assign(estado, { faltan: s.faltan, recortes: s.recortes, min: Number.isFinite(min) ? min : 0, max, objetivo: Math.round(objetivo * 1000) });
      estado.huecos += s.faltan;
      s.faltan = s.recortes = max = 0; min = Infinity; desde = t;
    }
  }
  const reloj = setInterval(bombear, TIC_MS);
  return {
    nodo: bus,
    estado,
    alimentar(pcm, cuadros, tasa) {
      m.push(pcm, cuadros, tasa);
      bombear();
      estado.recibidos++; estado.cola = total(); estado.sonando = m.primed; estado.objetivo ??= Math.round((ADELANTO + COLA) * 1000);
    },
    vaciar() { m.size = 0; m.head = 0; m.primed = m.repetido = false; },
    cerrar() { clearInterval(reloj); bus.disconnect(); },
  };
}
