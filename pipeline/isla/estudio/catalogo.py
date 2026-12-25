"""Contrasta los controles con SUPE01 y permite listar módulos para un índice local."""
import argparse
from collections import Counter
import json
from pathlib import Path
import re
from struct import unpack_from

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


def escenas(filas):
    return ['boot', 'loading', 'menu', 'inst', 'mr001', 'openmess'] + [f'mg{mg:03}' for mg in sorted(filas)]


def modulos_wasm(raiz, filas, indice):
    """Reproduce la primera coincidencia por firma en el orden de g_module_table."""
    texto = indice.read_text()
    entradas = {i: (nombre, int(firma, 16)) for i, nombre, firma in re.findall(
        r'const ModuleDescriptor\s+(i\d+)\s*=\s*\{\s*"(\w+)",\s*\d+,\s*(0x[\da-fA-F]+)u,', texto)}
    tabla = texto.partition('g_module_table[] = {')[2].partition('};')[0]
    orden = re.findall(r'&(i\d+)\b', tabla)
    if not entradas or len(set(orden)) != len(orden) or set(orden) != set(entradas):
        raise ValueError('Índice dinámico incompleto o de formato desconocido')
    firmas = dict(entradas[i] for i in orden)
    if len(firmas) != len(orden):
        raise ValueError('Nombre de módulo repetido en el índice')
    primero = {}
    for nombre, firma in firmas.items():
        primero.setdefault(firma, nombre)
    salida = []
    for escena in escenas(filas):
        if escena not in firmas:
            raise ValueError(f'Falta {escena} en el índice dinámico')
        modulo = primero[firmas[escena]]
        if escena != modulo:
            rel = raiz / 'x/rel'
            if (rel / f'{escena}.rel').read_bytes() != (rel / f'{modulo}.rel').read_bytes():
                raise ValueError(f'{escena} y {modulo} comparten firma pero difieren en disco')
        if modulo not in salida:
            salida.append(modulo)
    return salida


def fst(ruta):
    """Archivos en orden físico. Los desplazamientos de Wii cuentan palabras de 4 bytes."""
    data = ruta.read_bytes()
    total = unpack_from('>I', data, 8)[0]
    pila = [('', total)]
    archivos = []
    for i in range(1, total):
        while i >= pila[-1][1]:
            pila.pop()
        marca, sector, tam = unpack_from('>III', data, i * 12)
        inicio = 12 * total + (marca & 0xffffff)
        nombre = data[inicio:data.index(b'\0', inicio)].decode('ascii')
        if not nombre or nombre in ('.', '..') or '/' in nombre or '\\' in nombre:
            raise ValueError('Nombre de entrada FST inválido')
        ruta = pila[-1][0] + nombre
        if marca >> 24:
            if not i < tam <= pila[-1][1]:
                raise ValueError('Directorio FST inválido')
            pila.append((ruta + '/', tam))
        else:
            archivos.append((sector * 4, tam, ruta))
    return sorted(archivos)


def recursos(raiz, filas):
    """Agrupa por escena los recursos propios y las referencias a otras carpetas."""
    archivos = fst(raiz / 'disc/sys/fst.bin')
    rutas = {ruta for _, _, ruta in archivos}
    carpetas = {ruta.split('/')[0].lower(): ruta.split('/')[0] for ruta in rutas}
    propias = {k for k in carpetas if re.fullmatch(r'm[grs]\d{3}|ranking', k)}
    comunes = {v for k, v in carpetas.items() if k not in propias and k != 'rel'}
    por_escena = {'main': comunes}
    for nombre in ['main', *escenas(filas)]:
        codigo = raiz / ('disc/sys/main.dol' if nombre == 'main' else f'x/rel/{nombre}.rel')
        refs = {x.decode().lower() for x in re.findall(
            rb'(?<![A-Za-z0-9_])([a-zA-Z0-9_]+)/[a-zA-Z0-9_.%/-]+', codigo.read_bytes())}
        deps = por_escena.setdefault(nombre, set())
        deps.update(carpetas[k] for k in (refs | {nombre}) & carpetas.keys() if k != 'rel')
        if nombre != 'main':
            rel = f'rel/{nombre}.rel.lz'
            if rel not in rutas:
                raise ValueError(f'Falta en el FST {rel}')
            deps.add(rel)
    # Mantener todos los recursos comunes, incluidos los de nombres construidos al vuelo.
    elegidos = set().union(*por_escena.values())
    salida = set()
    fin = 0
    for pos, tam, ruta in archivos:
        directo = ruta in elegidos or ruta.split('/')[0] in elegidos
        if directo:
            fin = max(fin, pos + ((tam + 31) & ~31))
        elif pos < fin:
            por_escena.setdefault('alineacion', set()).add(ruta)
        else:
            continue
        if (raiz / 'disc/files' / ruta).stat().st_size != tam:
            raise ValueError(f'Tamaño distinto del FST en {ruta}')
        salida.add('files/' + ruta)
    salida.update('sys/' + p.name for p in (raiz / 'disc/sys').iterdir() if p.is_file())
    return por_escena, salida


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('raiz', nargs='?', type=Path, default=Path.home() / 'WiiPartyRE')
    parser.add_argument('controles', nargs='?', type=Path, default=Path.home() / 'wsr-assets-isla/input/minijuegos.json')
    modo = parser.add_mutually_exclusive_group()
    modo.add_argument('--wasm', type=Path, metavar='INDICE', help='listar módulos de modules_index_isla.cpp')
    modo.add_argument('--carpetas', action='store_true', help='listar carpetas y REL por escena')
    modo.add_argument('--archivos', action='store_true', help='listar candidatos del disco con vecinos por alineación')
    args = parser.parse_args()
    filas = catalogo(args.raiz, json.loads(args.controles.read_text()))
    if args.wasm:
        print(*modulos_wasm(args.raiz, filas, args.wasm), sep='\n')
    elif args.carpetas or args.archivos:
        grupos, archivos = recursos(args.raiz, filas)
        if args.archivos:
            print(*sorted(archivos), sep='\n')
        else:
            for nombre, deps in grupos.items():
                print(nombre, *sorted(deps))
    else:
        print(json.dumps(filas, ensure_ascii=False, indent=2))
