// SPDX-License-Identifier: GPL-3.0-or-later
// ¿JSC suelta la memoria de un módulo REL (SIDE_MODULE) inalcanzable? Instancia el mismo .wasm N veces con imports de relleno,
// guardando todas las instancias (modo «guardar») o soltándolas con fullGC (modo «soltar»). jsc -m rel-mem.mjs -- <rel.wasm> <N> <modo>
const [archivo, nTxt, modo] = [...(globalThis.scriptArgs ?? globalThis.arguments)];
const bytes = new Uint8Array(readFile(archivo, 'binary'));
const memoria = new WebAssembly.Memory({ initial: 8192 });   // 512 MB
const tabla = new WebAssembly.Table({ initial: 200000, element: 'anyfunc' });
const vivos = [];
for (let i = 0; i < +nTxt; i++) {
  const m = new WebAssembly.Module(bytes), imports = {};
  for (const { module, name, kind } of WebAssembly.Module.imports(m)) {
    imports[module] ??= {};
    imports[module][name] = kind === 'function' ? () => 0 : kind === 'memory' ? memoria : kind === 'table' ? tabla
      : new WebAssembly.Global({ value: 'i32', mutable: module.startsWith('GOT') || name === '__stack_pointer' }, name === '__memory_base' ? 0x1000000 : 0);
  }
  const inst = new WebAssembly.Instance(m, imports);
  // forzar compilación de todo: llamar no es posible sin estado; JSC compila al validar/instanciar (IPInt) y por función al llamar
  if (modo === 'guardar') vivos.push(inst, m);
  fullGC();
}
print(`listo ${nTxt} ${modo}`);
const fin = preciseTime() + 20; while (preciseTime() < fin);
