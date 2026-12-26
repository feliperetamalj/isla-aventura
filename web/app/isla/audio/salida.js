// Salida de audio de Isla Aventura hacia WebAudio: el wasm del juego (wiiparty-recomp) deja el audio del DSP en un anillo S16 estéreo
// (pipeline/isla/recomp/audio/0001-audio-anillo-wasm.patch: wp_audio_leer / wp_audio_tasa / wp_audio_descartar) y aquí se manda a un
// AudioWorklet (mezclador.js = el Mixer del engine) que remuestrea a la tasa del dispositivo.
//   const salida = await crearSalida({ contexto });          // contexto: AudioContext (ya creado con un gesto del usuario)
//   const bomba = bombaWasm(Module, salida);                   // Module = módulo emscripten con _wp_audio_* y _malloc/HEAP16
//   … en cada cuadro del juego: bomba();                      // vacía el anillo del wasm hacia el worklet
// El volumen y el silencio del sitio salen solos: shell/masterVolume.js sustituye `destination` del contexto por su bus maestro, así que
// el nodo se conecta a `contexto.destination` y queda bajo ese control (también al ocultar la pestaña).

const MAX_CUADROS = 4096;

export async function crearSalida({ contexto, destino = null, url = new URL('./mezclador.js', import.meta.url) } = {}) {
  await contexto.audioWorklet.addModule(url);
  const nodo = new AudioWorkletNode(contexto, 'isla-salida', { numberOfInputs: 0, outputChannelCount: [2] });
  nodo.connect(destino ?? contexto.destination);
  const salida = {
    nodo,
    estado: { faltan: 0, recortes: 0, min: 0, max: 0, recibidos: 0 },   // y tras cada trozo recibido: cola (cuadros en la cola del parlante) y sonando
    // pcm: Int16Array entrelazado (L, R); se copia: el que llega suele ser una vista del heap del wasm
    alimentar(pcm, cuadros, tasa) {
      const copia = pcm.slice(0, cuadros * 2);
      nodo.port.postMessage({ tipo: 'pcm', pcm: copia, cuadros, tasa }, [copia.buffer]);
    },
    vaciar() { nodo.port.postMessage({ tipo: 'vaciar' }); },
    cerrar() { try { nodo.disconnect(); } catch { /* ya cerrado */ } },
  };
  nodo.port.onmessage = (e) => { if (e.data.tipo === 'cola') salida.estado.recibidos++; if (e.data.tipo === 'estado' || e.data.tipo === 'cola') Object.assign(salida.estado, e.data); };
  return salida;
}

// Función que se llama una vez por cuadro: pasa lo que el DSP produjo desde la última vez
export function bombaWasm(M, salida) {
  const ptr = M._malloc(MAX_CUADROS * 4);
  return () => {
    for (;;) {
      const n = M._wp_audio_leer(ptr, MAX_CUADROS);
      if (!n) return;
      salida.alimentar(new Int16Array(M.HEAP16.buffer, ptr, n * 2), n, M._wp_audio_tasa());
      if (n < MAX_CUADROS) return;
    }
  };
}
