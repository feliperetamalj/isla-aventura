// Celular de Isla Aventura (web/remote con data-juego="isla"): lo que la pantalla del celular necesita y no es CSS.
// El control es el Wii Remote de siempre; al girar el celular (o cuando el minijuego pide «de lado», remote.ui hold:'lado') se ve como el Wii Remote
// horizontal: cruceta a la izquierda, 1 y 2 a la derecha, con + y − en medio (web/remote/remote.css). La cruceta se dibuja girada y cada tecla manda
// el bit del Wii Remote físico: nada se rota por software. Aquí: los sensores del celular de lado y el aviso de girar.
export const POSES = Object.freeze(['lado', 'vertical', 'apuntar']);
export const poseDe = (data) => (data?.juego === 'isla' && POSES.includes(data.hold) ? data.hold : '');

// screen.orientation.angle (o window.orientation de iOS viejo): 90 = celular girado a la izquierda, con la punta a la izquierda (como el Wii Remote
// de lado, estilo NES, y como se dibuja el control); 270 / −90 = punta a la derecha: el mando está del revés respecto del dibujo
export const invertido = (angulo) => angulo === 270 || angulo === -90;
export const anguloDe = (entorno = globalThis) => entorno.screen?.orientation?.angle ?? entorno.orientation ?? 0;

// Giro de 180° sobre la normal de la pantalla (z): x e y cambian de signo, z queda. DeviceMotion: accelerationIncludingGravity {x, y, z} y
// rotationRate con alpha/beta/gamma = giros sobre z/x/y (W3C) o x/y/z (WebKit de iOS, fusion.js wiiphoneRaw) → los de un celular con la punta a la izquierda
export function girar180({ ai, rr }, { webkit = false } = {}) {
  const giro = webkit ? { alpha: -rr.alpha, beta: -rr.beta, gamma: rr.gamma } : { alpha: rr.alpha, beta: -rr.beta, gamma: -rr.gamma };
  return { ai: ai && ai.x != null ? { x: -ai.x, y: -ai.y, z: ai.z } : ai, rr: giro };
}

// Al girar el celular con Isla en pantalla: un toque de vibración y el aviso (CSS) cambia solo
export function montarIslaCelular({ entorno = globalThis, vibrar = () => {} } = {}) {
  const mq = entorno.matchMedia?.('(orientation: landscape)');
  const alGirar = () => vibrar(12);
  mq?.addEventListener?.('change', alGirar);
  return { destroy() { mq?.removeEventListener?.('change', alGirar); } };
}
