#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
# Isla Aventura (GPL-3.0) · lista de precarga por escena para el trabajador web (isla-iphone, docs/isla/RENDIMIENTO.md § Red del disco).
# El juego lee el disco con XHR síncronos, uno tras otro: con la red de un celular cada escena quedaba bloqueada 8–14 s. Las lecturas de
# una carga se reparten en ~100 cuadros, así que cuando el juego carga un REL el trabajador pide en paralelo, entre cuadros, los archivos
# que esa carga suele leer.
# Entrada: registros del runtime (game.log de las corridas nativas: «module loaded modules: X» y «disc read … from <ruta>»).
# Por cada carga de un REL se toman las primeras LECTURAS lecturas hasta la carga siguiente; entra a la lista lo que aparece en al menos
# MINIMO de las cargas de ese REL (así el menú o las instrucciones no arrastran los archivos de todos los minijuegos).
# Salida (JSON, FUERA de git, junto al disco en assets/isla/disco/precarga.json): {"<rel>": [rutas en orden de lectura]}.
# Uso: precarga.py --manifiesto <disco>/manifiesto.json [--disco <disco>] [--lecturas 400] [--minimo 0.5] [--tope 1048576] ~/isla-recomp-build/corridas/*/game.log > precarga.json
import argparse, json, re

MOD = re.compile(r'\bmodule\s+loaded modules: (\S+)')
LEE = re.compile(r'\bdisc\s+read \d+ bytes from \S*?/(files/\S+?|sys/\S+?)(?: \(missing\))? in ')

def main():
    a = argparse.ArgumentParser()
    a.add_argument('registros', nargs='+')
    a.add_argument('--manifiesto')
    a.add_argument('--lecturas', type=int, default=400)
    a.add_argument('--minimo', type=float, default=0.5)
    a.add_argument('--tope', type=int, default=1 << 20, help='bytes: los archivos más grandes (wp_sound.brsar, streams) se leen a trozos y no se precargan')
    a.add_argument('--disco', help='carpeta del disco, para el tope si el manifiesto no trae tamaños')
    o = a.parse_args()
    validas = None
    if o.manifiesto:
        m = json.load(open(o.manifiesto))
        if isinstance(m, dict):
            validas = {r for r, n in m.items() if n <= o.tope}
        else:
            validas = set(m)
            if o.disco:
                import os
                validas = {r for r in validas if os.path.getsize(os.path.join(o.disco, r)) <= o.tope}
    cargas = {}   # rel → [dict ordenado de rutas de cada carga]
    for nombre in o.registros:
        actual = None
        with open(nombre, errors='replace') as f:
            for linea in f:
                if (m := MOD.search(linea)):
                    actual = {}
                    cargas.setdefault(m.group(1), []).append(actual)
                elif actual is not None and len(actual) < o.lecturas and (m := LEE.search(linea)):
                    if validas is None or m.group(1) in validas:
                        actual.setdefault(m.group(1), None)
    salida = {}
    for rel, lista in sorted(cargas.items()):
        cuenta, orden = {}, {}
        for carga in lista:
            for i, ruta in enumerate(carga):
                cuenta[ruta] = cuenta.get(ruta, 0) + 1
                orden[ruta] = min(orden.get(ruta, i), i)
        elegidas = [r for r in cuenta if cuenta[r] >= o.minimo * len(lista)]
        if elegidas:
            salida[rel] = sorted(elegidas, key=lambda r: orden[r])
    print(json.dumps(salida, ensure_ascii=False, separators=(',', ':')))

if __name__ == '__main__':
    main()
