"""Contrasta el catálogo de controles con SUPE01. Salida JSON local, fuera del repositorio."""
from collections import Counter
import json
from pathlib import Path
from struct import unpack_from
import sys

from firmas_dsy import dol_leer


def exclusiones(leer, inicio):
    for i in range(88):
        valor = leer(inicio + 4 * i)
        if valor & 0x80000000:
            return
        yield valor
    raise ValueError(f'Lista sin terminador en {inicio:#x}')


def llamadas(ruta, funciones):
    """Cuenta referencias R_PPC_REL24 al DOL. Incluye el código común de pausa y resultados."""
    rel = ruta.read_bytes()
    inicio, tam = unpack_from('>II', rel, 0x28)
    for entrada in range(inicio, inicio + tam, 8):
        modulo, tabla = unpack_from('>II', rel, entrada)
        if modulo != 0:
            continue
        conteo = Counter()
        for pos in range(tabla, len(rel), 8):
            _, tipo, _, destino = unpack_from('>HBBI', rel, pos)
            if tipo == 203:
                return conteo
            if tipo == 10 and destino in funciones:
                conteo[funciones[destino]] += 1
    raise ValueError(f'{ruta.name} sin lista de importaciones del DOL completa')


def roles_inst(ruta):
    """Pares de rol y pantalla de instrucciones, en el orden de inst.rel."""
    rel = ruta.read_bytes()
    roles = {}
    for pos in range(0x769b0, len(rel) - 3, 24):
        mg, = unpack_from('>I', rel, pos)
        if mg == 0xffffffff:
            return roles
        roles.setdefault(mg, []).append(unpack_from('>II', rel, pos + 4))
    raise ValueError('Tabla de roles sin terminador en inst.rel')


def catalogo(raiz, controles):
    leer = dol_leer(raiz / 'disc/sys/main.dol')
    roles = roles_inst(raiz / 'x/rel/inst.rel')
    fuera = set(exclusiones(leer, 0x80208078)) | set(exclusiones(leer, 0x80208098))
    funciones = {}
    for linea in Path(__file__).with_name('mapa.tsv').read_text().splitlines():
        if linea.startswith('0x'):
            direccion, nombre, *_ = linea.split('\t')
            if nombre.startswith('Pad_'):
                funciones[int(direccion, 16)] = nombre
    tipos = {0: '4', 2: '1c3', 3: '1c1'}
    filas = {}
    for i in range(88):
        base = 0x801dd0e0 + 32 * i
        mg, tipo, atributos = leer(base), leer(base + 8), leer(base + 24)
        if tipo not in tipos or mg in fuera or not (atributos & 0xff0000):
            continue
        ficha = controles.get(str(mg))
        if mg in filas or not ficha or ficha['tipo'] != tipos[tipo] or not ficha.get('roles'):
            raise ValueError(f'mg{mg} duplicado o incompatible con la ficha de controles')
        if [(r.get('rol'), r.get('cont')) for r in ficha['roles']] != roles.get(mg):
            raise ValueError(f'mg{mg} tiene roles o pantallas que difieren de inst.rel')
        refs = llamadas(raiz / f'x/rel/mg{mg:03}.rel', funciones)
        filas[mg] = dict(ficha, fila=hex(base), subcategoria=chr(atributos >> 24).strip(),
                         evidencia='Confirmado en código · DOL 0x80007a90 · mr001 0x80353cd0',
                         llamadas=refs)
    if set(map(str, filas)) != set(controles) or Counter(f['tipo'] for f in filas.values()) != {'4': 41, '1c1': 11, '1c3': 5}:
        raise ValueError('El conjunto de minijuegos difiere del de Isla en SUPE01')
    if Counter(f['subcategoria'] for f in filas.values() if f['tipo'] == '4') != {'A': 13, 'B': 14, 'C': 14}:
        raise ValueError('Subcategorías de la fase final inesperadas')
    if not all(f['llamadas'].get('Pad_Trig') for f in filas.values()):
        raise ValueError('Faltan referencias a la capa de entrada')
    return filas


if __name__ == '__main__':
    raiz = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / 'WiiPartyRE'
    ruta = Path(sys.argv[2]) if len(sys.argv) > 2 else Path.home() / 'wsr-assets-isla/input/minijuegos.json'
    print(json.dumps(catalogo(raiz, json.loads(ruta.read_text())), ensure_ascii=False, indent=2))
