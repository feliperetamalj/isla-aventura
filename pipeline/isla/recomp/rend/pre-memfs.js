// SPDX-License-Identifier: GPL-3.0-or-later (como wiiparty-recomp, del que forma parte este build)
// Pre-js de la variante de medición (Node y jsc, sin NODERAWFS): pasa las WP_* y llena MEMFS con los archivos que el arnés dejó en
// globalThis.ISLA_ARCHIVOS = [[ruta, Uint8Array], …] (disco, sesión .wpin). La NAND queda en MEMFS (escrituras en memoria).
Module.preRun = Module.preRun || [];
Module.preRun.push(() => {
  const env = globalThis.ISLA_ENV ?? (typeof process !== 'undefined' ? process.env : {});
  for (const [k, v] of Object.entries(env)) if (k.startsWith('WP_')) ENV[k] = v;
  for (const [ruta, datos] of globalThis.ISLA_ARCHIVOS ?? []) {
    FS.mkdirTree(ruta.slice(0, ruta.lastIndexOf('/')));
    FS.writeFile(ruta, datos);
  }
  globalThis.ISLA_FS = FS;   // diagnóstico de memoria del arnés (soltar archivos ya usados)
  // para ubicar escenas en las mediciones: cada REL que abre el juego, con el cuadro en que lo abrió (ISLA_CUADRO lo pone el arnés)
  const abrir = FS.open;
  FS.open = (ruta, ...resto) => {
    if (typeof ruta === 'string' && ruta.endsWith('.rel.lz')) (globalThis.ISLA_RELS ??= []).push([globalThis.ISLA_CUADRO ?? 0, ruta.slice(ruta.lastIndexOf('/') + 1, -7)]);
    return abrir(ruta, ...resto);
  };
});
