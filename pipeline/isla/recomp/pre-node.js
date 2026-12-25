// Emscripten no copia process.env al getenv del wasm: pasamos las WP_* (modo determinista, réplica, tiempos, log).
Module.preRun = Module.preRun || [];
Module.preRun.push(() => {
  for (const [k, v] of Object.entries(process.env)) if (k.startsWith('WP_')) ENV[k] = v;
});
