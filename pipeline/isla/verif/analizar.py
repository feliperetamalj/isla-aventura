#!/usr/bin/env python3
# Analiza game.log de una corrida: módulos cargados con su cuadro (aprox., por los «retrace» de cada 120) y si el minijuego llegó
# a los resultados (inst.rel otra vez tras mgNNN) o cayó. Uso: analizar.py <game.log> <mgNNN>
import re, sys
log = open(sys.argv[1], errors="replace").read().splitlines()
mg = sys.argv[2]
tr = []  # (tiempo, cuadro)
ev = []  # (tiempo, módulo)
for l in log:
    m = re.match(r"(?:\[wasm\] )?\[\s*([\d.]+)\] determinism +retrace (\d+) ", l)
    if m:
        tr.append((float(m[1]), int(m[2]))); continue
    m = re.match(r"(?:\[wasm\] )?\[\s*([\d.]+)\] disc +read (\d+) bytes from \S*/rel/(\w+)\.rel\.lz", l)
    if m and int(m[2]) > 1000:
        ev.append((float(m[1]), m[3]))
def cuadro(t):
    c = 0
    for tt, cc in tr:
        if tt <= t: c = cc
    return c
mods = [(cuadro(t), n) for t, n in ev]
ult = tr[-1][1] if tr else 0
err = [l for l in log if re.search(r"abort|segfault|fatal|unhandled|SIGSEGV|assert|exception|panic|crash", l, re.I)]
sec = [n for _, n in mods]
cargo = mg in sec
if cargo:
    i = sec.index(mg)
    termino = "inst" in sec[i + 1:]
    f_mg = mods[i][0]; f_fin = next((c for c, n in mods[i + 1:] if n == "inst"), None)
else:
    termino = False; f_mg = f_fin = None
print(f"ultimo_cuadro={ult} modulos={' '.join(f'{n}@{c}' for c, n in mods)} carga={'si' if cargo else 'NO'} resultados={'si' if termino else 'NO'} mg@{f_mg} resultados@{f_fin} errores={len(err)}")
for l in err[:3]: print("  ", l[:200])
