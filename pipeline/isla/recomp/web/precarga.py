#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
# Isla Aventura (GPL-3.0) · lista de precarga por escena para el trabajador web (isla-iphone, docs/isla/RENDIMIENTO.md § Red del disco).
# El juego lee el disco con XHR síncronos, uno tras otro: con la red de un celular cada escena quedaba bloqueada 8–14 s. Las lecturas de
# una carga se reparten en ~100 cuadros, así que cuando el juego carga un REL el trabajador pide en paralelo, entre cuadros, los archivos
# que esa carga suele leer.
# Entrada: registros del runtime (game.log de las corridas nativas: «module loaded modules: X» y «disc read … from <ruta>»).
# Por cada carga de un REL se toman las primeras LECTURAS lecturas hasta la carga siguiente; entra a la lista lo que aparece en al menos
# MINIMO de las cargas de ese REL (así el menú o las instrucciones no arrastran los archivos de todos los minijuegos).
# La pantalla de posiciones y la vuelta al tablero se piden con el minijuego: su REL (inst) es el mismo de las instrucciones, así que sus lecturas
# no llegan al MINIMO de inst, y cuando empieza ya es tarde (el juego se detenía ~0,7 s con 80 ms de red, todas las rondas la primera vez). Se
# cuentan aparte, solo en las rondas que de verdad vuelven al tablero (se lee mr001.rel), y se suman a la lista de cada minijuego.
# Igual con lo que el tablero lee solo al volver (los dados del premio): se suma a la lista de mr001.
# Lo que se lee entre el REL y su aviso «module» (los efectos del minijuego, todo en un cuadro) es de ese REL; y lo propio de cada minijuego en
# las instrucciones (video, miniatura, controles) va primero en la lista del minijuego: el juego lo elige unos cuadros antes de leerlas.
# El sonido (wp_sound.brsar, 59 MB) se lee por grupos: el registro no dice de dónde, pero el par (cabecera, datos) es único en la tabla de grupos
# del archivo. Con --disco cada grupo entra a la lista como los trozos de 1 MB que toca: «ruta#n».
# Salida (JSON, FUERA de git, junto al disco en assets/isla/disco/precarga.json): {"<rel>": [rutas en orden de lectura]}.
# Con --manifiesto se incluye la carpeta del tablero o minijuego y su video, miniatura y controles, aunque falten variantes en los registros. Lo que faltaba se
# leía síncrono a mitad de la partida. --tarde: lecturas síncronas vistas en salas de verdad (206 en el registro del servidor), una por línea: «<rel> <ruta>».
# --arranque: la primera partida, de iniciar al tablero. El registro (scripts/e2e-isla-recomp.mjs con ISLA_LISTA) trae las lecturas y «cuadro n» al
# terminar cada uno; sale la clave «arranque»: las rutas en orden y, tras cada tanda, el cuadro que la lee (0 = al iniciar). El último número es el
# cuadro que lee el REL del tablero: de ahí en adelante sirve la lista de mr001.
# Uso: precarga.py --manifiesto <disco>/manifiesto.json [--disco <disco>] [--lecturas 400] [--minimo 0.5] [--tope 4194304] [--tarde <lista>] [--arranque <registro>] ~/isla-recomp-build/corridas/*/game.log > precarga.json
import argparse, json, os, re, struct

MOD = re.compile(r'\bmodule\s+loaded modules: (\S+)')
MG = re.compile(r'mg\d+$')
REL = re.compile(r'files/rel/(inst|m[gr]\d+)\.rel\.lz$')
INST, TABLERO = 'files/rel/inst.rel.lz', 'files/rel/mr001.rel.lz'
LEE = re.compile(r'\bdisc\s+read (\d+) bytes from \S*?/(files/\S+?|sys/\S+?)(?: \(missing\))? in ')

IDIOMA = 'locale/sp_US'
BRSAR, TROZO, LECTURA = 'files/sound/wp_sound.brsar', 1 << 20, 1 << 19

def grupos(archivo):
    """(bytes de la cabecera, bytes de los datos) → trozos de 1 MB del grupo"""
    with open(archivo, 'rb') as f:
        info, largo = struct.unpack('>II', f.read(32)[24:32])
        f.seek(info + 8)
        b = f.read(largo - 8)
    u32 = lambda p: struct.unpack_from('>I', b, p)[0]
    tabla = u32(4 * 8 + 4)
    salida = {}
    for k in range(u32(tabla)):
        cab, n_cab, dat, n_dat = struct.unpack_from('>4I', b, u32(tabla + 4 + k * 8 + 4) + 16)
        trozos = {t for p, n in ((cab, n_cab), (dat, n_dat)) if n for t in range(p // TROZO, (p + n - 1) // TROZO + 1)}
        salida.setdefault((n_cab, n_dat), set()).update(trozos)
    return salida

def comunes(cargas, minimo):
    cuenta, orden = {}, {}
    for carga in cargas:
        for i, ruta in enumerate(carga):
            cuenta[ruta] = cuenta.get(ruta, 0) + 1
            orden[ruta] = min(orden.get(ruta, i), i)
    return sorted((r for r in cuenta if cuenta[r] >= minimo * len(cargas)), key=lambda r: orden[r])

def de_instrucciones(rel, validas):
    """video, controles y miniatura de un minijuego: los del idioma si existen, si no los comunes"""
    for r in (f'inst/thumbnail/{rel}.mv', f'layout/inst/{rel}.arc.lz', f'layout/inst/thumbnail/{rel}.brtex.lz'):
        yield from [x for x in (f'files/{IDIOMA}/{r}', f'files/{r}') if x in validas][:1]

def arranque(lineas):
    salida, vistas, tanda, cuadro = [], set(), [], 0
    for linea in filter(None, lineas):
        if linea.startswith('cuadro '):
            if tanda:
                salida += tanda + [cuadro]
            tanda, cuadro = [], int(linea[7:]) + 1
        elif linea == TABLERO:
            return salida + tanda + [cuadro]
        elif linea not in vistas and linea != 'rel/mr001.wasm':
            vistas.add(linea)
            tanda.append(linea.removesuffix('.wasm'))
    raise SystemExit('el registro no llega al tablero')

def main():
    a = argparse.ArgumentParser()
    a.add_argument('registros', nargs='+')
    a.add_argument('--manifiesto')
    a.add_argument('--lecturas', type=int, default=400)
    a.add_argument('--minimo', type=float, default=0.5)
    a.add_argument('--tope', type=int, default=4 << 20, help='bytes: lo más grande (wp_sound.brsar) se lee a trozos y no se precarga; trabajador.js pone el mismo tope')
    a.add_argument('--disco', help='carpeta del disco: los grupos del sonido, y el tope si el manifiesto no trae tamaños')
    a.add_argument('--arranque', help='registro de ISLA_LISTA: agrega la clave «arranque»')
    a.add_argument('--tarde', help='registro de lecturas síncronas vistas en salas: «<rel> <ruta>» por línea')
    o = a.parse_args()
    tarde = [l.split() for l in open(o.tarde)] if o.tarde else []
    validas = None
    if o.manifiesto:
        m = json.load(open(o.manifiesto))
        if isinstance(m, dict):
            validas = {r for r, n in m.items() if n <= o.tope}
        else:
            validas = set(m)
            if o.disco:
                validas = {r for r in validas if os.path.getsize(os.path.join(o.disco, r)) <= o.tope}
    sonido = grupos(os.path.join(o.disco, BRSAR)) if o.disco else {}
    cargas = {}   # rel → [dict ordenado de rutas de cada carga]
    rondas = []   # lecturas desde que termina un minijuego hasta el REL siguiente al de posiciones
    instrucciones = {}   # minijuego → [lecturas de las instrucciones que lo anteceden]
    vueltas = []  # cargas de mr001 que siguen a una de esas rondas
    for nombre in o.registros:
        cabecera = datos = 0   # del grupo de sonido que se está leyendo; los datos llegan en lecturas de 512 KB
        actual = rel = ronda = volvio = antes = None   # antes: (REL leído que aún no avisa, sus lecturas)
        with open(nombre, errors='replace') as f:
            for linea in f:
                if (m := MOD.search(linea)):
                    siguiente = m.group(1)
                    if antes and siguiente == '(none)':   # se descargó el anterior, falta el aviso del REL leído
                        continue
                    # Varios minijuegos comparten código. El REL leído identifica los archivos de la escena elegida.
                    if antes and MG.match(antes[0]) and MG.match(siguiente):
                        siguiente = antes[0]
                    if ronda is not None and not (MG.match(rel) and siguiente == 'inst'):
                        if TABLERO in ronda:
                            rondas.append(ronda)
                        ronda = None
                    volvio = volvio or MG.match(rel or '')
                    if rel == 'inst' and MG.match(siguiente):
                        instrucciones.setdefault(siguiente, []).append(actual)
                    rel = siguiente
                    actual = antes[1] if antes and antes[0] == rel else {}
                    antes = None
                    cargas.setdefault(rel, []).append(actual)
                    if rel == 'mr001' and volvio:
                        vueltas.append(actual)
                        volvio = None
                elif actual is not None and (m := LEE.search(linea)):
                    n, ruta = int(m.group(1)), m.group(2)
                    if MG.match(rel) and ruta == INST:
                        ronda = {}
                    if not antes and n >= 32 and (m := REL.match(ruta)) and m.group(1) != rel:   # menos de 32 bytes: el relleno del archivo anterior
                        antes = (m.group(1), {})
                    rutas = [ruta]
                    if ruta == BRSAR:
                        datos += n
                        rutas = [f'{ruta}#{t}' for t in sorted(sonido.get((cabecera, datos), ()))]
                        if n < LECTURA:
                            cabecera, datos = n, 0
                    elif validas is not None and ruta not in validas:
                        continue
                    for ruta in rutas:
                        if ronda is not None:
                            ronda.setdefault(ruta, None)
                        if len(actual) < o.lecturas:
                            actual.setdefault(ruta, None)
                        if antes:
                            antes[1].setdefault(ruta, None)
        if ronda is not None and TABLERO in ronda:
            rondas.append(ronda)
    salida = {}
    posiciones = comunes(rondas, o.minimo)
    for rel, lista in sorted(cargas.items()):
        elegidas = comunes(lista, o.minimo)
        if re.match(r'm[gr]\d', rel):   # lo de su carpeta que sale solo a veces
            elegidas += [r for r in comunes(lista, 0) if r.startswith(f'files/{rel}/') and r not in elegidas]
        if MG.match(rel):
            elegidas += [r for r in posiciones if r not in elegidas]
            de_inst = comunes(cargas.get('inst', []), o.minimo)
            propias = [r for r in comunes(instrucciones.get(rel, []), o.minimo) if r not in de_inst]
            propias += [r for r in de_instrucciones(rel, validas or ()) if r not in propias]
            elegidas = propias + [r for r in elegidas if r not in propias]   # se leen primero
        if rel == 'mr001' and vueltas:
            elegidas += [r for r in comunes(vueltas, o.minimo) if r not in elegidas]
        if rel == 'mr001' or MG.match(rel):
            elegidas += sorted(r for r in validas or () if r.startswith(f'files/{rel}/') and r not in elegidas)
        elegidas += [r for k, r in tarde if k == rel and r not in elegidas]
        if elegidas:
            salida[rel] = elegidas
    if o.arranque:
        salida['arranque'] = arranque(open(o.arranque).read().split('\n'))
    print(json.dumps(salida, ensure_ascii=False, separators=(',', ':')))

if __name__ == '__main__':
    main()
