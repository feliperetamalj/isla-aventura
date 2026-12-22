"""Pruebas aisladas de relevo, rondas y desbloqueos. Usar MEM1 propio de SUPE01 y Unicorn 2.1.4."""
import argparse
from itertools import product
from pathlib import Path
from struct import iter_unpack

from unicorn import Uc, UC_ARCH_PPC, UC_HOOK_CODE, UC_MODE_BIG_ENDIAN, UC_MODE_PPC32
from unicorn.ppc_const import UC_PPC_REG_0, UC_PPC_REG_LR, UC_PPC_REG_MSR, UC_PPC_REG_PC


def probar_premios(emu, base, leer, escribir, llamar):
    guardado = 0x80231d68
    assert leer(guardado, 2) == 0x1640

    # Cortar antes de preparar los avisos o al salir sin premio.
    niveles = (0x80360540, 0x803606d4)
    desafios = (0x80360218, 0x8036030c)
    coleccion = (0x80360338, 0x80360430)

    def victoria(humanos, ganador, nivel, cuenta, marca=0, relevo=False):
        iniciales = 4 if relevo else humanos
        for i in range(4):
            llamar(0x8000fc60, i, int(i >= iniciales))
        escribir(0x8024238c, 0, 1)
        if cuenta:
            assert llamar(0x8000dd70) == cuenta
        if relevo:
            llamar(0x8000fc60, 3, 1)
        llamar(0x8000dd30)
        if ganador >= 0:
            llamar(0x8000dd10, ganador, 1)
        escribir(0x802f5d50, nivel, 1)
        # Los niveles 3 y 4 ya debían estar habilitados para seleccionarlos.
        campos = (0x10486, 0x104a5, 0x104a6)
        esperado = [max(0, nivel - 2), 3 if nivel >= 3 else 0, 3 if nivel >= 4 else 0]
        if marca:
            esperado[0] = nivel - 1
            esperado[nivel - 1] = marca
        selector = esperado[0]
        for offset, valor in zip(campos, esperado):
            escribir(guardado + offset, valor, 1)
        llamar(base + 0x80360450, 0, cortes=niveles)
        nuevo = 0 <= ganador < humanos and (cuenta or humanos) < 4 and nivel in (2, 3) and not marca
        if nuevo:
            esperado[0] = nivel - 1
            esperado[nivel - 1] = 1
        resultado = [leer(guardado + x, 1) for x in campos]
        assert resultado == esperado, (humanos, ganador, nivel, cuenta, marca)
        return resultado[0] != selector

    # -1 representa el cierre sin ganador. Repetir con cuenta vacía e inicializada.
    casos = product(range(1, 5), range(-1, 4), range(5))
    assert sum(victoria(h, g, n, c) for h, g, n in casos for c in (0, h)) == 24
    for g, n, marca in product(range(3), (2, 3), (1, 3)):
        assert not victoria(3, g, n, 3, marca)
    for g, n in product(range(4), (2, 3)):
        assert not victoria(3, g, n, 4, relevo=True)
        assert victoria(3, g, n, 0, relevo=True) == (g < 3)

    # Evaluar por separado las dos ramas para no ejecutar la interfaz de avisos.
    filas = range(0x801dd0e0, 0x801dd0e0 + 88 * 32, 32)
    todos = {leer(fila) for fila in filas if leer(fila + 8) == 0}
    assert len(todos) == 41 and 404 in todos

    def registro(jugados, estado=0):
        emu.mem_write(guardado + 0xeb58, bytes(88))
        for juego in jugados:
            llamar(0x8000a370, juego)
        escribir(guardado + 0x10481, 0, 1)
        escribir(guardado + 0x104b8, estado, 1)
        llamar(base + 0x803601b0, 0, cortes=desafios)
        assert leer(guardado + 0x10481, 1) == int(404 in jugados)
        llamar(base + 0x8036030c, cortes=coleccion)
        assert leer(guardado + 0x104b8, 1) == (estado or (2 if jugados == todos else 0))

    registro(set())
    for juego in todos:
        registro({juego})
        registro(todos - {juego})
    for estado in range(4):
        registro(todos, estado)

    bloque = emu.mem_read(guardado, 0x10638)
    suma = sum(x for (x,) in iter_unpack('>I', bloque)) & 0xffffffff
    assert llamar(0x8000e760, guardado, 1) == suma == leer(guardado + 0x1063c)
    assert llamar(0x8000e880, guardado) == 1
    for offset in (0, 0x10481, 0x104a5, 0x104a6, 0x104b8, 0x10637, 0x10638, 0x1063b, 0x1063c, 0x1063f):
        valor = leer(guardado + offset, 1)
        escribir(guardado + offset, valor ^ 1, 1)
        assert llamar(0x8000e880, guardado) == int(0x10638 <= offset < 0x1063c)
        escribir(guardado + offset, valor, 1)
    print('200 cierres, 12 repeticiones, 8 pares de relevo, 87 registros y 10 controles de suma verificados')


def probar_rondas(emu, base, leer, escribir, llamar, tarea, tablero, grupo):
    orden = [leer(grupo + 0x1d0 + 4*i) for i in range(4)]
    fichas = [leer(leer(grupo + 0x1c0) + 4*i) for i in range(4)]
    assert sorted(orden) == [0, 1, 2, 3]
    assert [leer(f + 0x2dc) for f in fichas] == [0, 1, 2, 3]
    distancias = [llamar(base + 0x802fcca0, tablero, i) for i in range(4)]
    assert all(0 < d < 100 for d in distancias)

    # Entrar al incremento del estado 5 y parar antes de preparar la cámara.
    emu.reg_write(UC_PPC_REG_0 + 16, tarea)
    emu.reg_write(UC_PPC_REG_0 + 24, 99)
    for ronda, retorno in product(range(100), range(2)):
        escribir(tarea + 0x1ec, ronda)
        escribir(tarea + 0x1f4, retorno, 1)
        llamar(base + 0x802f94b8, cortes=(0x802f94dc,))
        assert leer(tarea + 0x1ec) == min(99, ronda + 1 - retorno)
    escribir(tarea + 0x1f4, 0, 1)

    for ronda, turno, victoria, evento in product((5, 99), range(4), range(2), range(2)):
        escribir(tarea + 0x1bc, 14)
        escribir(tarea + 0x1ec, ronda)
        escribir(tablero + 0xec, turno)
        escribir(grupo + 0x1cc, turno)
        escribir(tablero + 0xe8, evento, 2)  # Victoria a cero, evento en el byte siguiente.
        escribir(tablero + 0x11c, 0)
        asiento = orden[turno]
        for i, ficha in enumerate(fichas):
            llamar(base + 0x80329030, ficha, int(victoria and i == asiento))
        emu.reg_write(UC_PPC_REG_0 + 28, tablero)
        emu.reg_write(UC_PPC_REG_0 + 29, fichas[asiento])
        llamar(base + 0x802ff970, cortes=(0x802ff98c if victoria else 0x802ff990,))
        assert leer(tablero + 0xe8, 1) == victoria
        assert leer(tablero + 0x11c) == (fichas[asiento] if victoria else 0)

        # Aislar el cierre tras volver de la animación. Comparar todo el bloque de traspaso.
        inicio = tarea + 0x1e8
        for i in range(4):
            escribir(inicio + 0x40 + 4*ronda + 0x1a0*i, 0x7fffffff)
        esperado = emu.mem_read(inicio, 0x6b0)
        if victoria or not evento:
            for puesto, i in enumerate(orden):
                valor = distancias[i]
                if victoria and puesto >= turno:
                    valor = 0 if puesto == turno else -1
                j = 0x40 + 4*ronda + 0x1a0*i
                esperado[j:j+4] = valor.to_bytes(4, 'big', signed=True)
        llamar(base + 0x802f9864, cortes=(0x802f9984,))
        assert leer(tarea + 0x1bc) == (19 if victoria else 7 if evento else 5)
        assert emu.mem_read(inicio, 0x6b0) == esperado
        if victoria:
            llamar(0x8000dd30)
            emu.reg_write(UC_PPC_REG_0 + 30, tablero)
            llamar(base + 0x802febe0, cortes=(0x802febf0,))
            assert emu.mem_read(0x802f5d48, 4) == bytes(i == asiento for i in range(4))
    print('200 incrementos o retornos y 32 cierres verificados, 16 con victoria')


def probar(ruta, premios=False, rondas=False):
    if ruta.stat().st_size != 0x1800000:
        raise ValueError("Se requiere un volcado MEM1 de 24 MiB")
    emu = Uc(UC_ARCH_PPC, UC_MODE_PPC32 | UC_MODE_BIG_ENDIAN)
    emu.mem_map(0x80000000, 0x1800000)
    emu.mem_write(0x80000000, ruta.read_bytes())

    def leer(p, n=4):
        return int.from_bytes(emu.mem_read(p, n), 'big')

    def escribir(p, valor, n=4):
        emu.mem_write(p, valor.to_bytes(n, 'big'))

    assert emu.mem_read(0x80000000, 6) == b'SUPE01'
    assert leer(0x80231d6c) == 0 and leer(0x80231d74, 1) == 4 and leer(0x802f5ed0) == 60
    nodo = leer(0x802f5d9c)
    assert nodo and emu.mem_read(nodo + 4, 6) == b'\x05mr001', "Se requiere el tablero"
    objeto = leer(nodo)
    rel = leer(objeto + 12)
    assert leer(rel) == 4 and leer(0x800030c8) == rel
    texto = leer(leer(rel + 16) + 8) & ~1
    base = texto - 0x802f8900
    emu.mem_map(0x10000000, 0x10000)
    emu.reg_write(UC_PPC_REG_MSR, 0x2000)

    def llamar(pc, *args, cortes=()):
        for reg, valor in ((1, 0x10008000), (2, 0x802fe900), (13, 0x802fd440), *enumerate(args, 3)):
            emu.reg_write(UC_PPC_REG_0 + reg, valor)
        emu.reg_write(UC_PPC_REG_LR, 0x10000010)
        # El final de una rama puede ser el inicio de la siguiente.
        paradas = [emu.hook_add(UC_HOOK_CODE, lambda cpu, *_: cpu.emu_stop(), None, base + x, base + x)
                   for x in cortes]
        try:
            emu.emu_start(pc, 0x10000010, count=100000 if premios or rondas else 200)
        finally:
            for parada in paradas:
                emu.hook_del(parada)
        fin = emu.reg_read(UC_PPC_REG_PC)
        assert (fin - base in cortes if cortes else fin == 0x10000010), hex(fin)
        return emu.reg_read(UC_PPC_REG_0 + 3)

    if premios:
        return probar_premios(emu, base, leer, escribir, llamar)

    tarea = leer(leer(leer(objeto + 16) + 0x14) + 0x1c8)
    tablero = leer(tarea + 0x1d4)
    grupo = leer(tablero + 0x98)
    dados = leer(grupo + 0x1bc)
    turno = leer(tablero + 0xec)
    assert leer(tarea + 0x1bc) == 14 and turno == leer(grupo + 0x1cc) < 4, "Falta el turno activo"
    assert leer(tablero + 0xe8, 2) == 0 and leer(0x802f5e74, 2) & 2 == 0, "Evento, victoria o pausa"
    if rondas:
        return probar_rondas(emu, base, leer, escribir, llamar, tarea, tablero, grupo)
    assert leer(dados + 0x30, 1) in (2, 3), "Capturar durante la espera o al aceptar la tirada"
    asiento = leer(dados + 0x39, 1)
    assert asiento == leer(grupo + 0x1d0 + turno * 4) < 4
    ficha = leer(leer(grupo + 0x1c0) + asiento * 4)
    assert leer(ficha + 0x2dc) == asiento and leer(ficha + 0x2fc) == 5
    canal = leer(0x80231980 + 48 * asiento)
    assert canal < leer(0x80246d08) <= 4
    mando = leer(leer(0x80246d04) + 4 * canal)

    # Registros de entrada a la decisión en 0x80330900.
    emu.reg_write(UC_PPC_REG_0 + 30, rel + (0x803ba2e8 - 0x802f8820))
    emu.reg_write(UC_PPC_REG_0 + 31, dados)

    # Detenerse tras el cambio de estado, antes de sortear las caras.
    salidas = {base + 0x8033093c: 'cpu', base + 0x80330a00: 'humano', base + 0x803311c4: 'espera'}
    for pc in salidas:
        emu.hook_add(UC_HOOK_CODE, lambda cpu, *_: cpu.emu_stop(), None, pc, pc)

    def evaluar(esperado):
        emu.emu_start(base + 0x80330900, base + 0x803311c8, count=200)
        assert salidas.get(emu.reg_read(UC_PPC_REG_PC)) == esperado
        assert leer(dados + 0x30, 1) == (2 if esperado == 'espera' else 3)

    def preparar(humanos, cuenta):
        for i in range(4):
            escribir(0x8023198c + 48 * i, int(i >= humanos), 1)
        escribir(0x8024238c, cuenta, 1)
        escribir(0x802f5d50, 2, 1)
        escribir(dados + 0x30, 2, 1)
        escribir(dados + 0x28, 0)
        escribir(mando + 4, 0)
        escribir(mando + 0xb8, 0x3f800000)  # 1 g

    casos = 0
    for humanos in range(max(2, asiento + 1), 5):
        for cuenta in (0, humanos):
            preparar(humanos, cuenta)
            assert llamar(0x8000dd70) == humanos
            nivel = llamar(0x800075f0)
            assert nivel == (0 if humanos == 4 else 2)
            antes = emu.mem_read(0x80231980, 4 * 48)
            for _ in range(300):
                evaluar('espera')
                assert leer(dados + 0x28) == 0
            llamar(0x8000fc60, asiento, 1)
            antes[48 * asiento + 12] = 1
            assert emu.mem_read(0x80231980, 4 * 48) == antes
            assert leer(0x8024238c, 1) == humanos and llamar(0x800075f0) == nivel
            for i in range(1, 44):
                evaluar('cpu' if i == 43 else 'espera')
                assert leer(dados + 0x28) == i
            casos += 1

    # Control negativo al invertir el orden, con cuatro humanos y la cuenta vacía.
    preparar(4, 0)
    llamar(0x8000fc60, asiento, 1)
    assert llamar(0x8000dd70) == 3 and llamar(0x800075f0) == 2
    for flanco, magnitud, salida in ((0x800, 0x3f800000, 'humano'), (0x400, 0x3f800000, 'espera'),
                                     (0, 0x403fffff, 'espera'), (0, 0x40400000, 'humano')):
        preparar(4, 4)
        escribir(mando + 4, flanco)
        escribir(mando + 0xb8, magnitud)
        evaluar(salida)
    print(f'J{asiento + 1} · {casos} relevos, control negativo y cuatro entradas verificados')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    modo = parser.add_mutually_exclusive_group()
    modo.add_argument('--premios', action='store_true', help='probar los desbloqueos en vez de la tirada')
    modo.add_argument('--rondas', action='store_true', help='probar el contador y el cierre en un turno activo')
    parser.add_argument('mem1', type=Path, nargs='+')
    args = parser.parse_args()
    if not __debug__:
        parser.error("Usar python3 sin -O")
    for archivo in args.mem1:
        probar(archivo, args.premios, args.rondas)
