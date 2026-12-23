#!/usr/bin/env python3
# guion4h.py base.wpin N guion.txt salida.wpin
#   Arma una sesión .wpin de 4 canales (4 humanos, sin CPU) a partir de una sesión de 1 humano (canal 0):
#   copia los cuadros 1..N del canal 0 de la base y añade los canales 1-3 conectados y quietos desde el cuadro 1;
#   desde N+1 sigue el guion: «canal desde hasta botones_hex [x y]» (cuadros absolutos, canal 0..3) y «fin M».
#   «conectar F» (opcional): los canales 1-3 aparecen desde el cuadro F (por omisión desde el 1). El puntero de cada canal conserva su última posición. Formato de la sesión: wpin.py (misma carpeta que recomp/wpin.py).
import os, struct, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'recomp'))
import wpin

base, N, guion, salida = sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4]
d = open(base, 'rb').read(); out = bytearray(d[:8]); p = 8
ptr = [(0.0, 0.0)] * 4
c0 = {}
while p < len(d):
    f, mask = struct.unpack_from('<IB', d, p); ln = 5 + 15 * bin(mask).count('1') + 4
    if f > N: break
    c0[f] = d[p + 5:p + 20]; p += ln
tramos, fin, conecta = [], N, 1
for linea in open(guion):
    t = linea.split('#')[0].split()
    if not t: continue
    if t[0] == 'fin': fin = int(t[1]); continue
    if t[0] == 'conectar': conecta = int(t[1]); continue
    tramos.append((int(t[0]), int(t[1]), int(t[2]), int(t[3], 16), (float(t[4]), float(t[5])) if len(t) >= 6 else None))
b0, x0, y0 = struct.unpack_from('<Ihh', c0[N])
ptr[0] = (x0 / 16384, y0 / 16384)
for f in range(1, fin + 1):
    ch = []
    for c in range(4):
        if c and f < conecta:
            ch.append(None); continue
        if c == 0 and f <= N:
            ch.append(c0[f]); continue
        bt = 0
        for k, a, b, bb, xy in tramos:
            if k == c and a <= f < b:
                bt |= bb
                if xy: ptr[c] = xy
        for k, a, b, bb, xy in tramos:
            if k == c and a == f and xy: ptr[c] = xy
        ch.append(wpin.muestra(bt, *ptr[c]))
    mask = sum(1 << c for c in range(4) if ch[c] is not None)
    out += struct.pack('<IB', f, mask) + b''.join(x for x in ch if x is not None) + struct.pack('<I', wpin.fnv(f, ch))
open(salida, 'wb').write(out); print(salida, fin, 'cuadros, 4 canales')
