// Isla Aventura (GPL-3.0). Antes de arrancar el wasm en el trabajador: variables WP_* (Module.env) y el lienzo de WebGL2
// (Module.canvas, un OffscreenCanvas que manda la página) como «#canvas», que es lo que pide video_web.cpp.
Module.preRun = Module.preRun || [];
Module.preRun.push(() => {
  for (const [k, v] of Object.entries(Module.env || {})) ENV[k] = v;
  if (Module.canvas) specialHTMLTargets['#canvas'] = Module.canvas;
});

// WebKit en ARM64 a veces entra al catch del salto que cierra el cuadro (longjmp a run_frame) con un valor viejo del puntero de la pila, no
// reconoce el salto y este sale de wp_cuadro como excepción. Por eso cada cuadro parte con la misma pila (el valor viejo es igual al bueno)
// y, si aun así sale, wp_retomar termina el mismo cuadro: lo que necesita quedó escrito antes de saltar (0022).
Module.postRun = [].concat(Module.postRun || [], () => {
  const cuadro = Module._wp_cuadro, retomar = Module._wp_retomar, salto = wasmExports.__c_longjmp, pila = stackSave();
  if (!retomar || !salto) return;
  Module.saltosSueltos = 0;
  Module._wp_cuadro = () => {
    for (let paso = cuadro; ; paso = retomar) {
      stackRestore(pila);
      try { paso(); return; } catch (e) {
        if (!(e instanceof WebAssembly.Exception && e.is(salto))) throw e;
        if (++Module.saltosSueltos <= 5) console.warn('isla: salto sin atrapar en el cuadro, retomado', Module.saltosSueltos);
      }
    }
  };
});
