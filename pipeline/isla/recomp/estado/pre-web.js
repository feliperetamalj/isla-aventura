// Para el build web de la prueba de determinismo: las WP_* (modo determinista, réplica) llegan en Module.env desde el trabajador.
Module.preRun = Module.preRun || [];
Module.preRun.push(() => {
  for (const [k, v] of Object.entries(Module.env || {})) ENV[k] = v;
});
