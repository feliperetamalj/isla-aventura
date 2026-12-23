# Lee y escribe sesiones .wpin del modo determinista de wiiparty-recomp (engine/src/input/frame_input.cpp).
# Registro por cuadro: u32 cuadro, u8 máscara de canales, 15 B por canal presente, u32 FNV-1a. Muestra (15 B): u32 botones,
# i16 puntero x/y (×16384), i16 acel x/y/z (×4096), u8 banderas (0x80 presente, 1 puntero, 2 movimiento).
# Uso:
#   python3 wpin.py leer sesion.wpin              → cambios de botones del canal 0 con cuadro y puntero
#   python3 wpin.py escribir guion.txt sal.wpin   → guion: líneas «[cK] desde hasta botones_hex [x y]» en cuadros (canal K, 0 por
#                                                    omisión), «canales N» (Wii Remote conectados, 1 por omisión) y «fin N» (cuadros
#                                                    totales); sin entrada = Wii Remote quieto apuntando a (x y) previos
import math, struct, sys

HEAD = b"WPIN" + bytes([1, 4, 2, 15])
BOTONES = {0x800: "A", 0x400: "B", 0x200: "1", 0x100: "2", 0x10: "+", 0x1000: "-", 0x8000: "HOME",
           1: "izq", 2: "der", 4: "abajo", 8: "arriba"}


def fnv(frame, canales):
    h = 0x811C9DC5
    def mix(b):
        nonlocal h
        h = ((h ^ b) * 0x01000193) & 0xFFFFFFFF
    for i in range(4):
        mix((frame >> (8 * i)) & 0xFF)
    mask = sum(1 << i for i, c in enumerate(canales) if c is not None)
    mix(mask)
    for c in canales:
        if c is not None:
            for b in c:
                mix(b)
    return h


def muestra(botones=0, x=None, y=None):
    fx = lambda v, s: max(-32768, min(32767, math.floor(v * s + 0.5)))
    flags = 0x80 | (1 if x is not None else 0)
    return struct.pack("<Ihhhhhb", botones, fx(x or 0, 16384), fx(y or 0, 16384), 0, 0, 4096, 0)[:14] + bytes([flags])


def leer(path):
    d = open(path, "rb").read()
    assert d[:8] == HEAD, d[:8]
    p, prev = 8, None
    while p < len(d):
        frame, mask = struct.unpack_from("<IB", d, p); p += 5
        ch = []
        for i in range(4):
            if mask & (1 << i):
                ch.append(d[p:p + 15]); p += 15
            else:
                ch.append(None)
        assert struct.unpack_from("<I", d, p)[0] == fnv(frame, ch), frame
        p += 4
        c0 = ch[0]
        if c0 is None:
            continue
        b, x, y = struct.unpack_from("<Ihh", c0)
        if b != prev:
            nombres = "+".join(n for m, n in BOTONES.items() if b & m) or "-"
            print(f"{frame:6d} {nombres:10s} x={x/16384:+.3f} y={y/16384:+.3f} ptr={c0[14] & 1}")
            prev = b
    print("cuadros", frame)


def escribir(guion, salida):
    tramos, fin, n = [], 0, 1
    for linea in open(guion):
        t = linea.split("#")[0].split()
        if not t:
            continue
        if t[0] in ("fin", "canales"):
            fin, n = (int(t[1]), n) if t[0] == "fin" else (fin, int(t[1])); continue
        c = 0
        if t[0][0] == "c":
            c, t = int(t[0][1:]), t[1:]
        a, b, bot = int(t[0]), int(t[1]), int(t[2], 16)
        xy = (float(t[3]), float(t[4])) if len(t) >= 5 else None
        tramos.append((c, a, b, bot, xy))
    out = bytearray(HEAD)
    pos = [(0.0, 0.0)] * n
    for f in range(1, fin + 1):
        bots = [0] * n
        for c, a, b, bb, xy in tramos:
            if a <= f < b:
                bots[c] |= bb
                if xy:
                    pos[c] = xy
        canales = [muestra(bots[c], *pos[c]) if c < n else None for c in range(4)]
        out += struct.pack("<IB", f, (1 << n) - 1) + b"".join(m for m in canales if m) + struct.pack("<I", fnv(f, canales))
    open(salida, "wb").write(out)
    print(salida, fin, "cuadros")


if __name__ == "__main__":
    {"leer": lambda: leer(sys.argv[2]), "escribir": lambda: escribir(sys.argv[2], sys.argv[3])}[sys.argv[1]]()
