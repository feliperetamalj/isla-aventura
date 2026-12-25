#!/usr/bin/env python3
# Compara las huellas (cuadro huella, cada 120) de dos motores por minijuego: huellas-cmp.py <motorA> <motorB> [carpeta=~/isla-verif/multi]
import glob, os, sys
a, b = sys.argv[1], sys.argv[2]
D = os.path.expanduser(sys.argv[3] if len(sys.argv) > 3 else "~/isla-verif/multi")
tot = ok = 0
for pa in sorted(glob.glob(f"{D}/{a}-mg*/huellas.txt")):
    n = pa.split("/")[-2][len(a) + 1:]
    pb = f"{D}/{b}-{n}/huellas.txt"
    if not os.path.exists(pb): print(f"{n}: sin {b}"); continue
    la = [l for l in open(pa).read().split("\n") if l]; lb = [l for l in open(pb).read().split("\n") if l]
    k = min(len(la), len(lb)); iguales = sum(x == y for x, y in zip(la, lb))
    primera = next((x for x, y in zip(la, lb) if x != y), None)
    print(f"{n}: {iguales}/{k} huellas iguales ({len(la)} {a}, {len(lb)} {b})" + (f", primera distinta {primera}" if primera else ""))
    tot += k; ok += iguales
print(f"TOTAL {ok}/{tot}")
