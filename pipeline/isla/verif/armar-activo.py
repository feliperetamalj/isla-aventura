#!/usr/bin/env python3
# mgNNN.wpin (jugador quieto) → mgNNN-activo.wpin: desde el cuadro F0 (carga del minijuego) el asiento 1 juega con la capa de entrada del sitio (activo.mjs).
# Uso: armar-activo.py <mg> <F0> [L]      (F0 = cuadro donde cargó el minijuego, de analizar.py)
import os, struct, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)) + "/../recomp")
import wpin
mg, f0 = int(sys.argv[1]), int(sys.argv[2])
suf = sys.argv[3] if len(sys.argv) > 3 else ""   # «L»: guion largo (cola de 26 000 cuadros)
base = open(os.path.expanduser(f"~/isla-verif/mg{mg}{suf}.wpin"), "rb").read()
n = (len(base) - 8) // 24
act = subprocess.run(["node", os.path.dirname(os.path.abspath(__file__)) + "/activo.mjs", str(mg), str(n), str(f0)], check=True, capture_output=True).stdout
out = bytearray(wpin.HEAD)
for i in range(1, n + 1):
    p = 8 + (i - 1) * 24
    s = act[(i - 1) * 15:i * 15] if i >= f0 else base[p + 5:p + 20]
    out += struct.pack("<IB", i, 1) + s + struct.pack("<I", wpin.fnv(i, [s, None, None, None]))
open(os.path.expanduser(f"~/isla-verif/mg{mg}{suf}-activo.wpin"), "wb").write(out)
print(mg, n, "desde", f0)
