#!/usr/bin/env python3
# Compara las huellas del nativo de pila única (corridas/p-mgNNN) con las del wasm en Chrome GPU (~/isla-verif/gpu2/chromium-mgNNN[L]): cuántas coinciden desde el cuadro común.
import os, sys
n = sys.argv[1]; H = os.path.expanduser("~")
a = f"{H}/isla-recomp-build/corridas/p-{n}/huellas.txt"
b = next((p for p in (f"{H}/isla-verif/gpu2/chromium-{n}/huellas.txt", f"{H}/isla-verif/gpu2/chromium-{n}L/huellas.txt") if os.path.exists(p)), None)
if not os.path.exists(a) or not b: print("huellas: sin datos"); sys.exit()
A = dict(l.split() for l in open(a) if l.strip()); B = dict(l.split() for l in open(b) if l.strip())
com = sorted(set(A) & set(B), key=int); ig = sum(A[k] == B[k] for k in com)
print(f"huellas nativo=wasm {ig}/{len(com)}" + ("" if ig == len(com) else f", primera distinta en {next(k for k in com if A[k] != B[k])}"))
