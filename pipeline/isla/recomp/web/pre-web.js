// Isla Aventura (GPL-3.0). Antes de arrancar el wasm en el trabajador: variables WP_* (Module.env) y el lienzo de WebGL2
// (Module.canvas, un OffscreenCanvas que manda la página) como «#canvas», que es lo que pide video_web.cpp.
Module.preRun = Module.preRun || [];
Module.preRun.push(() => {
  for (const [k, v] of Object.entries(Module.env || {})) ENV[k] = v;
  if (Module.canvas) specialHTMLTargets['#canvas'] = Module.canvas;
});
