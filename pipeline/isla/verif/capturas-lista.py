#!/usr/bin/env python3
# Con el resumen de la pasada sin dibujo (multi/<motor>-resumen.json) arma ISLA_LISTA e ISLA_CAPTURAS de la pasada con dibujo (Chrome GPU):
# por minijuego, cuadros de reglas, Controles, inicio (carga+360), mitad y resultados (+300). Imprime dos líneas: LISTA y CAPTURAS (para `export`).
import json, os, re, sys
motor = sys.argv[1] if len(sys.argv) > 1 else "chromium"
only = sys.argv[2:]  # opcional: lista de mgNNN
S = os.path.expanduser("~/isla-verif")
res = json.load(open(f"{S}/multi/{motor}-resumen.json"))
lista, caps = [], []
for m in res["minijuegos"]:
    n = m["n"]
    if only and n not in only: continue
    if m.get("resultados") is None: continue
    mod = {x.split("@")[0]: int(x.split("@")[1]) for x in m["modulos"].split() if re.match(r"mg\d", x)}
    carga = mod[n] if n in mod else mod[next(k for k in mod)]
    marcas = json.load(open(f"{S}/{n}.json"))
    r = m["resultados"]
    c = sorted({marcas["reglas"] + 30, marcas["controles"] + 20, carga + 360, (carga + r) // 2, r + 300})
    lista.append(f"{n}:{r + 700}"); caps.append(f"{n}:" + "+".join(map(str, c)))
print("ISLA_LISTA=" + ",".join(lista))
print("ISLA_CAPTURAS=" + ",".join(caps))
