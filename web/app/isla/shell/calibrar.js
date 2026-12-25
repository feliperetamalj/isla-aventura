// Isla Aventura · mando sin mapeo estándar que el sitio no conoce: se pide una vez el botón de abajo (A) y el de la derecha (B) y se
// guarda como perfil Classic por el id del mando (wiimote/classicPad.js). Desde ahí entra como cualquier otro.
import { classicUsb, saveClassicProfile } from '../../wiimote/classicPad.js';

export const sinPerfil = (g) => !!g && g.connected !== false && g.mapping !== 'standard' && !/joy-?con/i.test(g.id) && classicUsb(g) === g;

// El perfil es el de un Classic (por letra: 0 = A, a la derecha; 1 = B, abajo); Isla los vuelve a cruzar por posición.
// shortcut: cruceta y sticks quedan por índice; si un mando los trae distintos, los arregla «Configurar botones» del sitio.
export function perfil(g, abajo, derecha) {
  const resto = [...g.buttons.keys()].filter((i) => i !== abajo && i !== derecha);
  return {
    buttons: [derecha, abajo, ...resto].slice(0, 17),
    axes: [...g.axes.keys()].slice(0, 4).map((axis) => ({ axis, sign: 1, min: -1, rest: 0, max: 1 })),
  };
}

// Se llama por cuadro con los mandos del navegador; devuelve qué pedir ('abajo' | 'derecha' | 'listo') o null
export function crearCalibracion({ guardar = saveClassicProfile, falta = sinPerfil } = {}) {
  let id = null, abajo = null, antes = new Set();
  const omitidos = new Set();
  const soltar = () => { id = abajo = null; };
  return {
    omitir(pads) { const g = pads.find((p) => p?.index === id); if (g) omitidos.add(g.id); soltar(); },
    paso(pads) {
      const g = id == null ? pads.find((p) => falta(p) && !omitidos.has(p.id) && p.buttons.some((b) => b.pressed)) : pads.find((p) => p?.index === id);
      if (!g) { soltar(); return null; }
      const apretados = new Set([...g.buttons.keys()].filter((i) => g.buttons[i].pressed));
      // el primer toque solo despierta al mando (así lo muestra el navegador): no cuenta
      const nuevo = id == null ? undefined : [...apretados].find((i) => !antes.has(i) && i !== abajo);
      id = g.index;
      antes = apretados;
      if (nuevo != null) {
        if (abajo == null) abajo = nuevo;
        else { guardar(g, perfil(g, abajo, nuevo)); soltar(); return 'listo'; }
      }
      return abajo == null ? 'abajo' : 'derecha';
    },
  };
}

const TEXTO = { abajo: 'Mando nuevo: toca el botón de abajo', derecha: 'Ahora toca el botón de la derecha', listo: 'Listo: abajo es A y derecha es B' };
const CSS = `
.isla-calibrar{position:fixed;left:50%;bottom:max(16px,env(safe-area-inset-bottom));translate:-50% 0;z-index:8;display:flex;gap:12px;align-items:center;
  width:max-content;max-width:calc(100% - 32px);padding:10px 12px 10px 16px;border-radius:999px;background:rgba(255,255,255,.95);color:#12384f;
  font:800 .95rem/1.25 system-ui,sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.28)}
.isla-calibrar[hidden]{display:none}
.isla-calibrar button{flex:0 0 auto;min-width:36px;min-height:36px;border:0;border-radius:999px;background:#eef4f8;color:inherit;font:inherit;cursor:pointer}`;

export function montarCalibracion({ host, doc = globalThis.document, pads = () => [...(navigator.getGamepads?.() ?? [])].filter(Boolean),
  raf = globalThis.requestAnimationFrame, caf = globalThis.cancelAnimationFrame, calibracion = crearCalibracion() }) {
  if (!doc.getElementById('isla-calibrar-css')) { const st = doc.createElement('style'); st.id = 'isla-calibrar-css'; st.textContent = CSS; doc.head.append(st); }
  const raiz = doc.createElement('div'), texto = doc.createElement('span'), cerrar = doc.createElement('button');
  raiz.className = 'isla-calibrar'; raiz.hidden = true; raiz.setAttribute('role', 'status');
  cerrar.type = 'button'; cerrar.textContent = '×'; cerrar.setAttribute('aria-label', 'Omitir');
  cerrar.addEventListener('pointerdown', (e) => e.stopPropagation());
  cerrar.addEventListener('click', () => { calibracion.omitir(pads()); raiz.hidden = true; });
  raiz.append(texto, cerrar);
  host.append(raiz);
  let id, ocultar = 0;
  const cuadro = (t = 0) => {
    const que = calibracion.paso(pads());
    if (que) { texto.textContent = TEXTO[que]; raiz.hidden = false; ocultar = que === 'listo' ? t + 2500 : 0; } else if (!ocultar || t > ocultar) raiz.hidden = true;
    id = raf(cuadro);
  };
  id = raf(cuadro);
  return { raiz, destroy() { caf(id); raiz.remove(); } };
}
