#!/usr/bin/env python3
# Arma ~/isla-verif/mgNNN.wpin (Juego libre → minijuego → pulsar A hasta el final) para los minijuegos pedidos: armar.py 405 100 …
import json, os, sys
import libre
COLA = int(os.environ.get("COLA", "14000"))
SAL = os.path.expanduser("~/isla-verif")
for mg in map(int, sys.argv[1:]):
    g = libre.jugar(mg, cola=COLA)
    n = g.guardar(f"{SAL}/mg{mg}.wpin")
    json.dump(g.marcas, open(f"{SAL}/mg{mg}.json", "w"))
    print(mg, n, g.marcas)
