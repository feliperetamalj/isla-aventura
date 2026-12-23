# Arma guiones .wpin de «Juego libre» (isla-verif-a). Prefijo = menú → Minijuegos → Juego libre → 1 jugador + 3 CPU hasta
# «Seleccione el tipo de minijuego» (copiado de session1.wpin del runtime, cuadros 1..PREFIJO). Luego, acciones por cuadro.
# Puntero −1..1 (x = px/320−1, y = py/240−1 sobre 640×480). Solo canal 0 (humano). Uso como módulo:
#   g = Guion(); g.clic(x, y); g.esperar(300); g.guardar("sal.wpin")
import os, struct, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)) + "/../recomp")
import wpin

SESION1 = os.path.expanduser(os.environ.get("WP_SESION1", "~/isla-recomp-build/src/games/wiiparty/determinism/session1.wpin"))
PREFIJO = 27330
A, B, UNO, DOS, MAS, MENOS, HOME = 0x800, 0x400, 0x200, 0x100, 0x10, 0x1000, 0x8000
TIPOS = {"4": (-0.26, -0.27), "1v3": (0.28, -0.27), "1v1": (-0.26, 0.25), "pareja": (0.28, 0.25)}
COLS = [-0.5625, -0.181, 0.194, 0.5625]
FILAS = [-0.417, -0.05, 0.304]
FLECHA = (0.83, -0.06)


class Guion:
    def __init__(self, prefijo=PREFIJO):
        d = open(SESION1, "rb").read()
        p = 8
        self.m = []  # una muestra de 15 B por cuadro (canal 0)
        for _ in range(prefijo):
            f, mask = struct.unpack_from("<IB", d, p)
            self.m.append(d[p + 5:p + 20])
            p += 5 + 15 + 4
        b, x, y = struct.unpack_from("<Ihh", self.m[-1])
        self.x, self.y = x / 16384, y / 16384

    def cuadro(self):
        return len(self.m)

    def _poner(self, n, botones=0, x=None, y=None):
        if x is not None:
            self.x, self.y = x, y
        s = wpin.muestra(botones, self.x, self.y)
        self.m.extend([s] * n)

    def esperar(self, n):
        self._poner(n)

    def mover(self, x, y, n=20):
        self._poner(n, 0, x, y)

    def pulsar(self, botones, n=6):
        self._poner(n, botones)

    def clic(self, x, y, mover=20, bajo=8, despues=12):
        self.mover(x, y, mover); self.pulsar(A, bajo); self.esperar(despues)

    def hasta(self, cuadro):
        if len(self.m) < cuadro:
            self.esperar(cuadro - len(self.m))

    def guardar(self, ruta, total=None):
        if total:
            self.hasta(total)
        out = bytearray(wpin.HEAD)
        for i, s in enumerate(self.m, 1):
            out += struct.pack("<IB", i, 1) + s + struct.pack("<I", wpin.fnv(i, [s, None, None, None]))
        open(ruta, "wb").write(out)
        return len(self.m)


def celda(c, f):
    return COLS[c], FILAS[f]


# Rejilla del menú (español, sondeada con el puntero y el rótulo de cada casilla): tipo → página → 3 filas × 4 columnas (por filas)
REJILLA = {
    "4": [
        [400, 404, 402, 406, 408, 405, 423, 407, 430, 411, 401, 437],
        [440, 424, 420, 414, 416, 426, 415, 422, 436, 421, 410, 418],
        [433, 428, 427, 431, 432, 438, 434, 419, 441, 412, 439, 413],
        [446, 442, 403, 445, 443],
    ],
    "1v3": [[302, 301, 300, 303, 304]],
    "1v1": [[100, 101, 102, 108, 106, 107, 111, 109, 110, 104, 112]],
}


def ubicar(mg):
    for tipo, paginas in REJILLA.items():
        for p, ids in enumerate(paginas):
            if mg in ids:
                i = ids.index(mg)
                return tipo, p, i % 4, i // 4
    raise KeyError(mg)


def _spam(g, n, x, y, cada=30, bajo=8):
    for _ in range(n // cada):
        g.mover(x, y, cada - bajo); g.pulsar(A, bajo)


START = (0.55, 0.72)


def elegir(g, mg, espera=450):
    """Desde el menú de tipo: tipo, páginas, casilla del minijuego. Deja el puntero sobre la casilla."""
    tipo, pag, c, f = ubicar(mg)
    g.clic(*TIPOS[tipo]); g.hasta((g.cuadro() // 30 + 1) * 30 + espera)
    for _ in range(pag):
        g.clic(*FLECHA); g.hasta((g.cuadro() // 30 + 1) * 30 + 150)
    g.clic(*celda(c, f))


MII = (0.0, -0.11)
LISTO = [MII, (-0.52, -0.35), (0.52, -0.35), (-0.52, 0.35), (0.52, 0.35)]   # el icono sale al centro o en la esquina de cada jugador  # el recuadro del Mii: los minijuegos de apuntar esperan «Apunta a tu Mii y oprime A para comenzar»
APUNTAR = {408, 410, 413, 419, 106, 111, 112, 300, 301, 302, 303, 304}  # revisar en cada caso (los de 1 contra 3 se amplían al probarlos)


CONTROLES = (0.34, -0.47)  # pestaña «Controles» de la pantalla de instrucciones


def jugar(mg, cola=9000, espera_carga=600, listo=None):
    """Guion completo: elegir el minijuego y pulsar A en «Comenzar»/continuar durante `cola` cuadros.
    Si el minijuego es de apuntar (`listo`), tras «Comenzar» apunta a su Mii y pulsa A 1500 cuadros (pantalla de «listo»)."""
    g = Guion(); elegir(g, mg)
    g.marcas = {"tile": g.cuadro()}
    g.esperar(280); g.marcas["reglas"] = g.cuadro()
    g.clic(*CONTROLES); g.esperar(100); g.marcas["controles"] = g.cuadro()
    g.esperar(max(0, espera_carga - 280 - 140))
    if listo is None:
        listo = mg in APUNTAR
    if listo:
        _spam(g, 300, *START)
        for _ in range(6):   # 3 600 cuadros barriendo los sitios del recuadro del Mii (centro, o la esquina del asiento 1 en los de cuatro cuadrantes)
            for p in LISTO:
                _spam(g, 120, *p)
        cola -= 3900
    _spam(g, cola, *START)
    return g
