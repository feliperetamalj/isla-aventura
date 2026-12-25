// RAM física de la Wii vista por el GX, con la MISMA disposición que la VM (vm-ppc.js): un búfer de 88 MB con MEM2 en
// 0–64 MB y MEM1 en 64–88 MB. Así el GX lee directo la memoria de la VM, sin copias:
//   crearMemoria({ u8: new Uint8Array(vm.mem.buffer) })
// Las direcciones del FIFO son físicas (0x0…/0x1…) o virtuales (0x8…/0x9…/0xC…/0xD…): el índice ignora los bits altos.

export const indice = (a) => (a & 0x3ffffff) | (~a >>> 2 & 0x4000000);

export function crearMemoria({ u8 = new Uint8Array(0x5800000) } = {}) {
  return {
    u8, indice,
    leer: (dir, n) => { const i = indice(dir); return u8.subarray(i, i + n); },
    escribir: (dir, datos) => { u8.set(datos, indice(dir)); },
    u32: (dir) => { const i = indice(dir); return ((u8[i] << 24) | (u8[i + 1] << 16) | (u8[i + 2] << 8) | u8[i + 3]) >>> 0; },
  };
}
