// Isla Aventura (GPL-3.0) · WebGL2 «remoto»: el juego (wasm) corre en un trabajador y su dibujo se ejecuta en la página.
// Plan B para navegadores sin WebGL2 en OffscreenCanvas de trabajador (WebKit de Linux; quizá Safari de iOS): el
// renderizador del engine (gx_render_gl.cpp vía la biblioteca GL de Emscripten) habla con un contexto GRABADOR que anota
// cada llamada; al final de cada cuadro el trabajador manda la grabación (comandos + datos transferibles) y la página la
// reproduce en su WebGL2 real. No cambia nada del C++ ni del estado del juego.
//
//   página:      const info = infoContexto(gl);  const rep = crearReproductor(gl);  …  rep.ejecutar(grabacion)
//   trabajador:  const { canvas, tomar } = crearLienzoGrabador(info);  crear({ canvas, … });  … postMessage(tomar())
//   detección:   await webgl2EnTrabajador()  → false: usar este camino (sin transferir el lienzo)

// ---- página: lo que el trabajador necesita saber del contexto real (constantes, parámetros, extensiones) ----------
export function infoContexto(gl) {
  const constantes = {};
  for (const k in gl) if (/^[A-Z0-9_]+$/.test(k) && typeof gl[k] === 'number') constantes[k] = gl[k];
  const parametros = {};
  for (const k of ['VERSION', 'SHADING_LANGUAGE_VERSION', 'VENDOR', 'RENDERER', 'MAX_TEXTURE_SIZE', 'MAX_VERTEX_ATTRIBS',
    'MAX_TEXTURE_IMAGE_UNITS', 'MAX_COMBINED_TEXTURE_IMAGE_UNITS', 'MAX_VERTEX_TEXTURE_IMAGE_UNITS', 'MAX_DRAW_BUFFERS',
    'MAX_UNIFORM_BLOCK_SIZE', 'MAX_VERTEX_UNIFORM_BLOCKS', 'MAX_FRAGMENT_UNIFORM_BLOCKS', 'MAX_COLOR_ATTACHMENTS',
    'MAX_RENDERBUFFER_SIZE', 'MAX_VIEWPORT_DIMS', 'UNIFORM_BUFFER_OFFSET_ALIGNMENT', 'MAX_SAMPLES']) {
    const v = gl.getParameter(gl[k]);
    parametros[gl[k]] = v && v.length !== undefined && typeof v !== 'string' ? Array.from(v) : v;
  }
  // métodos reales del contexto: solo esos se graban (Emscripten también guarda y lee propiedades propias en el contexto,
  // p. ej. currentPixelUnpackBufferBinding, que tienen que comportarse como en un objeto normal)
  const metodos = [];
  for (let o = Object.getPrototypeOf(gl); o && o !== Object.prototype; o = Object.getPrototypeOf(o)) {
    for (const k of Object.getOwnPropertyNames(o)) if (typeof gl[k] === 'function' && !metodos.includes(k)) metodos.push(k);
  }
  return { constantes, parametros, metodos, extensiones: gl.getSupportedExtensions() ?? [], ancho: gl.drawingBufferWidth, alto: gl.drawingBufferHeight };
}

// ---- detección: ¿un trabajador puede crear WebGL2 en un OffscreenCanvas? (sin tocar el lienzo del juego) ------------
export function webgl2EnTrabajador() {
  if (typeof OffscreenCanvas === 'undefined' || typeof Worker === 'undefined') return Promise.resolve(false);
  const codigo = "onmessage = () => { let ok = false; try { ok = !!new OffscreenCanvas(4, 4).getContext('webgl2'); } catch {} postMessage(ok); };";
  return new Promise((resolver) => {
    try {
      const w = new Worker(URL.createObjectURL(new Blob([codigo], { type: 'text/javascript' })));
      const fin = (ok) => { w.terminate(); resolver(ok); };
      w.onmessage = ({ data }) => fin(!!data);
      w.onerror = () => fin(false);
      setTimeout(() => fin(false), 3000);
      w.postMessage(0);
    } catch { resolver(false); }
  });
}

// ---- trabajador: lienzo y contexto grabador ----------------------------------------------------------------------
// Uniformes activos sacados del GLSL (fuera de bloques uniform): lo que Emscripten pide con getActiveUniform
function uniformesDe(fuentes) {
  const r = [];
  for (const src of fuentes) {
    const sinBloques = src.replace(/uniform\s+\w+\s*\{[\s\S]*?\}\s*\w*\s*;/g, '');
    for (const m of sinBloques.matchAll(/\buniform\s+(?:(?:lowp|mediump|highp)\s+)?(\w+)\s+(\w+)\s*(?:\[\s*(\d+)\s*\])?\s*;/g)) {
      const [, , nombre, n] = m;
      if (!r.some((u) => u.nombre === nombre)) r.push({ nombre, n: n ? +n : 0 });
    }
  }
  return r;
}

export function crearLienzoGrabador(info) {
  let id = 0, cmds = [], transferir = [];
  const objetos = new Map();                       // id → objeto falso (para programas: fuentes y bloques)
  const nuevo = (tipo, extra = {}) => { const o = { __gl: ++id, tipo, ...extra }; objetos.set(o.__gl, o); return o; };
  const arg = (a) => {
    if (a && typeof a === 'object') {
      if (a.__gl) return { __gl: a.__gl };
      if (a.__u) return { __u: a.__u, n: a.n, i: a.i };
      if (ArrayBuffer.isView(a)) { const c = new a.constructor(a); transferir.push(c.buffer); return c; }   // copia: es una vista del heap
      if (Array.isArray(a)) return a.slice();
    }
    return a;
  };
  // La biblioteca GL de Emscripten (WebGL2) pasa el heap entero + desplazamiento + largo: se copia solo el tramo usado
  const tramo = (v, desde, n) => v.subarray(desde, desde + n);
  const C0 = info.constantes;
  const bytesPixel = (formato, tipo) => {
    const canales = formato === C0.RGBA || formato === C0.RGBA_INTEGER ? 4 : formato === C0.RGB ? 3 : formato === C0.RG ? 2 : 1;
    const t = tipo === C0.FLOAT ? 4 : tipo === C0.HALF_FLOAT || tipo === C0.UNSIGNED_SHORT ? 2 : tipo === C0.UNSIGNED_INT ? 4 : 1;
    return canales * t;
  };
  const anotar = (nombre, a) => {
    a = Array.from(a);
    const vista = (i) => ArrayBuffer.isView(a[i]);
    if (nombre === 'bufferData' && vista(1) && a.length >= 5) a = [a[0], tramo(a[1], a[3], a[4]), a[2]];
    else if (nombre === 'bufferSubData' && vista(2) && a.length >= 5) a = [a[0], a[1], tramo(a[2], a[3], a[4])];
    else if ((nombre === 'texImage2D' || nombre === 'texSubImage2D') && a.length === 10 && vista(8)) {
      const [w, h] = nombre === 'texImage2D' ? [a[3], a[4]] : [a[4], a[5]];
      const n = (w * h * bytesPixel(a[6], a[7])) / a[8].BYTES_PER_ELEMENT;
      a = [...a.slice(0, 8), tramo(a[8], a[9], n)];
    } else if (/^uniform(Matrix)?\d(x\d)?[fiu]v$/.test(nombre)) {
      const iv = nombre.includes('Matrix') ? 2 : 1;
      if (vista(iv) && a.length >= iv + 3) a = [...a.slice(0, iv), tramo(a[iv], a[iv + 1], a[iv + 2])];
    }
    cmds.push([nombre, ...a.map(arg)]);
  };
  const lienzo = { width: info.ancho, height: info.alto, style: {}, addEventListener() {}, removeEventListener() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: lienzo.width, height: lienzo.height }) };
  const C = info.constantes;
  const especiales = {
    canvas: lienzo,
    get drawingBufferWidth() { return lienzo.width; },
    get drawingBufferHeight() { return lienzo.height; },
    getContextAttributes: () => ({ alpha: false, depth: false, stencil: false, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: false }),
    isContextLost: () => false,
    getError: () => 0,
    getSupportedExtensions: () => info.extensiones.slice(),
    getExtension(nombre) { if (!info.extensiones.includes(nombre)) return null; anotar('getExtension', [nombre]); return {}; },
    getParameter: (p) => info.parametros[p] ?? (p === C.MAJOR_VERSION ? 3 : p === C.MINOR_VERSION ? 0 : 0),
    getShaderParameter: (s, p) => (p === C.COMPILE_STATUS ? true : p === C.SHADER_TYPE ? s.clase : 0),
    getShaderInfoLog: () => '',
    getProgramInfoLog: () => '',
    getProgramParameter(prog, p) {
      if (p === C.LINK_STATUS || p === C.VALIDATE_STATUS) return true;
      if (p === C.ACTIVE_UNIFORMS) { prog.uniformes ??= uniformesDe(prog.fuentes()); return prog.uniformes.length; }
      if (p === C.ACTIVE_UNIFORM_BLOCKS) return 0;
      if (p === C.ACTIVE_ATTRIBUTES) return 0;
      return 0;
    },
    getActiveUniform(prog, i) {
      prog.uniformes ??= uniformesDe(prog.fuentes());
      const u = prog.uniformes[i];
      return u && { name: u.n ? `${u.nombre}[0]` : u.nombre, size: u.n || 1, type: 0 };
    },
    getUniformLocation(prog, nombre) {   // ficha que la página resuelve con el nombre (y el índice de arreglo)
      const m = /^(\w+)(?:\[(\d+)\])?$/.exec(nombre);
      return { __u: prog.__gl, n: m ? m[1] : nombre, i: m && m[2] ? +m[2] : 0 };
    },
    getUniformBlockIndex(prog, nombre) {
      prog.bloques ??= [];
      let i = prog.bloques.indexOf(nombre);
      if (i < 0) { i = prog.bloques.push(nombre) - 1; anotar('__bloque', [prog, nombre, i]); }
      return i;
    },
    getAttribLocation: () => -1,
    checkFramebufferStatus: () => C.FRAMEBUFFER_COMPLETE,
    fenceSync: () => nuevo('sync'),
    clientWaitSync: () => C.ALREADY_SIGNALED,
    getSyncParameter: () => C.SIGNALED,
    deleteSync() {},
    getBufferSubData() {},               // las copias del EFB no se leen a la RAM en la web (WP_EFB_RAM=0)
    readPixels() {},
    createShader(clase) { const o = nuevo('shader', { clase, fuente: '' }); anotar('createShader', [o, clase]); return o; },
    shaderSource(s, fuente) { s.fuente = fuente; anotar('shaderSource', [s, fuente]); },
    createProgram() {
      const o = nuevo('program', { shaders: [] });
      o.fuentes = () => o.shaders.map((s) => s.fuente);
      anotar('createProgram', [o]); return o;
    },
    attachShader(p, s) { p.shaders.push(s); anotar('attachShader', [p, s]); },
  };
  for (const tipo of ['Buffer', 'Framebuffer', 'Renderbuffer', 'Texture', 'Sampler', 'VertexArray', 'Query', 'TransformFeedback']) {
    especiales['create' + tipo] = () => { const o = nuevo(tipo); anotar('create' + tipo, [o]); return o; };
  }
  const metodos = new Set(info.metodos);
  const grabadores = {};
  const contexto = new Proxy(especiales, {
    get(t, nombre) {
      if (nombre in t) return t[nombre];
      if (typeof nombre !== 'string') return undefined;
      if (nombre in C) return C[nombre];
      if (metodos.has(nombre)) return (grabadores[nombre] ??= (...args) => anotar(nombre, args));
      return undefined;                     // propiedad propia que Emscripten todavía no guardó
    },
  });
  lienzo.getContext = (tipo) => (tipo === 'webgl2' ? contexto : null);
  return {
    canvas: lienzo,
    // Grabación del cuadro (y vacía el registro). Mandar con postMessage(g, g.transferir).
    tomar() { const g = { cmds, transferir }; cmds = []; transferir = []; return g; },
    // La página cambió de tamaño: el engine lee drawingBuffer* en cada cuadro
    tamano(ancho, alto) { lienzo.width = ancho; lienzo.height = alto; anotar('__tamano', [ancho, alto]); },
  };
}

// ---- página: reproductor ---------------------------------------------------------------------------------------
export function crearReproductor(gl) {
  const reales = new Map();                       // id falso → objeto WebGL
  const ubicaciones = new Map();                  // "programa/nombre/i" → WebGLUniformLocation
  const bloques = new Map();                      // "programa/i falso" → índice real
  const fichaPrograma = new Map();                // objeto WebGL de programa → id falso
  const real = (a) => {
    if (a && typeof a === 'object') {
      if (a.__gl) return reales.get(a.__gl) ?? null;
      if (a.__u) {
        const k = `${a.__u}/${a.n}/${a.i}`;
        if (!ubicaciones.has(k)) ubicaciones.set(k, gl.getUniformLocation(reales.get(a.__u), a.i ? `${a.n}[${a.i}]` : a.n));
        return ubicaciones.get(k);
      }
    }
    return a;
  };
  const crea = { createShader: (o, clase) => gl.createShader(clase), createProgram: () => gl.createProgram() };
  return {
    ejecutar({ cmds }) {
      for (const c of cmds) {
        const nombre = c[0];
        if (nombre.startsWith('create')) {
          const o = (crea[nombre] ?? ((x) => gl[nombre]()))(c[1], c[2]);
          reales.set(c[1].__gl, o);
          if (nombre === 'createProgram') fichaPrograma.set(o, c[1].__gl);
          continue;
        }
        if (nombre === '__bloque') { bloques.set(`${c[1].__gl}/${c[3]}`, gl.getUniformBlockIndex(reales.get(c[1].__gl), c[2])); continue; }
        if (nombre === '__tamano') { gl.canvas.width = c[1]; gl.canvas.height = c[2]; continue; }
        if (nombre === 'uniformBlockBinding') { gl.uniformBlockBinding(reales.get(c[1].__gl), bloques.get(`${c[1].__gl}/${c[2]}`), c[3]); continue; }
        if (nombre === 'linkProgram') {   // un programa vuelto a enlazar invalida sus ubicaciones
          gl.linkProgram(reales.get(c[1].__gl));
          for (const k of ubicaciones.keys()) if (k.startsWith(`${c[1].__gl}/`)) ubicaciones.delete(k);
          continue;
        }
        if (nombre.startsWith('delete')) { gl[nombre](real(c[1])); reales.delete(c[1]?.__gl); continue; }
        const f = gl[nombre];
        if (typeof f !== 'function') continue;
        const args = new Array(c.length - 1);
        for (let i = 1; i < c.length; i++) args[i - 1] = real(c[i]);
        f.apply(gl, args);
      }
    },
  };
}
