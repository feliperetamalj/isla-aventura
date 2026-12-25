"""Pruebas aisladas del tablero de Isla. Usar MEM1 propio de SUPE01 y Unicorn 2.1.4."""
import argparse
from itertools import product
from pathlib import Path
from struct import iter_unpack

from unicorn import Uc, UC_ARCH_PPC, UC_HOOK_CODE, UC_MODE_BIG_ENDIAN, UC_MODE_PPC32
from unicorn.ppc_const import UC_PPC_REG_0, UC_PPC_REG_CTR, UC_PPC_REG_LR, UC_PPC_REG_MSR, UC_PPC_REG_PC


def probar_premios(emu, base, leer, escribir, llamar):
    guardado = 0x80231d68
    assert leer(guardado, 2) == 0x1640

    # En Isla, el modo actual (-1) y el índice explícito 0 leen la misma cuenta.
    partidas = guardado + 0x10520
    anterior = leer(partidas, 2)
    for valor in (0, 254, 255, 256, 998, 999):
        escribir(partidas, valor, 2)
        assert llamar(0x80007ff0, 0xffffffff) == valor
        llamar(0x80007f20, 0xffffffff)
        assert llamar(0x80007ff0, 0) == leer(partidas, 2) == min(valor + 1, 999)
    escribir(partidas, anterior, 2)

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


def probar_fin_guardado(base, bss, leer, escribir, llamar):
    # Se ejecutan las dos partes del hilo a ambos lados de Save_Write.
    # La escritura se sustituye por su resultado. No se crea un hilo ni se toca NAND.
    ocupado, resultado = 0x802f5e8a, bss + 0x4580
    escribir(0x802f5d4c, 4)
    llamar(base + 0x803b84ac, cortes=(0x803b8510,))
    escribir(0x802f5d4c, 0)
    assert llamar(base + 0x803b84ac, cortes=(0x803b84c0,)) == 1
    for exito in (0, 1):
        escribir(resultado, 1 - exito, 1)
        llamar(base + 0x8035f150, cortes=(0x8035f164,))
        assert leer(ocupado, 1) == 1 and leer(resultado, 1) == 1 - exito
        # Llamada asíncrona todavía en curso. El tablero vuelve a esperar.
        llamar(base + 0x8035f5c0, 1, cortes=(0x8035f61c,))
        assert llamar(base + 0x8035f630, cortes=(0x8035f684,)) == 0
        llamar(base + 0x803b8504, cortes=(0x803b84d4,))
        llamar(base + 0x8035f168, exito, cortes=(0x8035f174,))
        assert leer(resultado, 1) == exito and leer(ocupado, 1) == 1
        llamar(base + 0x8035f174, 0, cortes=(0x8035f178,))
        assert leer(ocupado, 1) == 0
        llamar(base + 0x803b8504, cortes=(0x803b8510,))
    print('Omisión del guardado, espera y salida con éxito o fallo verificadas')


def probar_dialogo_final(emu, base, rel, escena, ventana, leer, escribir, llamar):
    # Fragmentos de la ruta de victoria. Se omiten el fundido, la E/S y la creación de recursos.
    datos = leer(leer(rel + 0x10) + 0x28) & ~1
    tarea = leer(escena + 0x1c8)
    tablero = leer(tarea + 0x1d4)
    lista = leer(leer(tablero + 0x98) + 0x1c0)
    fichas = [leer(lista + 4*i) for i in range(4)]
    assert leer(escena) == datos + 0x68 and leer(tarea) == datos + 0x170
    assert leer(leer(escena) + 0x14) == base + 0x803b7f70
    enlace = leer(escena + 0x1bc) + 8
    banderas = 0x802f5d4c
    for ganador, omitir in product(range(4), (0, 4)):
        for i, ficha in enumerate(fichas):
            escribir(ficha + 0x326, int(i == ganador), 1)
        escribir(tablero + 0xe8, 0, 1)
        escribir(tablero + 0x11c, 0)
        comprobar_ganador(emu, base, leer, llamar, tablero, fichas[ganador], True)
        escribir(tarea + 0x1bc, 25)
        escribir(tarea + 0x89a, 0, 1)
        escribir(banderas, omitir)
        emu.reg_write(UC_PPC_REG_0 + 16, tarea)
        emu.reg_write(UC_PPC_REG_0 + 28, 1)
        emu.reg_write(UC_PPC_REG_0 + 31, banderas & 0xffff0000)
        llamar(base + 0x802f994c, cortes=(0x803b8dcc,))  # antes del aviso al DOL
        llamar(base + 0x802f9958, cortes=(0x802f9984,))
        assert leer(tarea + 0x1bc) == 26 and leer(tarea + 0x89a, 1) == 1
        assert leer(banderas) == omitir | 1
        llamar(base + 0x803b8024, cortes=(0x803b80f0,))
        assert leer(banderas) == omitir
        # Inicialización específica de Q después del constructor de la clase base.
        escribir(enlace, 0)
        for reg, valor in ((24, 1), (25, 0), (27, ventana), (28, enlace - 8), (29, ventana)):
            emu.reg_write(UC_PPC_REG_0 + reg, valor)
        llamar(base + 0x80399a78, cortes=(0x80399ab8,))
        llamar(base + 0x803b8ae8, cortes=(0x803b8b14,))
        assert leer(escena + 0x1bc) + 8 == enlace
        assert leer(enlace) == ventana and leer(ventana) == datos + 0x13358
        assert leer(leer(ventana) + 8) == base + 0x8039a550
        assert leer(ventana + 0x380) == 0xffffffff and leer(ventana + 0x39c) == 0
        assert leer(escena + 0x1c8) == tarea and leer(tarea + 0x1d4) == tablero
        assert leer(leer(tablero + 0x98) + 0x1c0) == lista and leer(tablero + 0xe8, 1) == 1
        ficha = leer(tablero + 0x11c)
        assert ficha == leer(lista + 4*ganador) == fichas[ganador]
        assert leer(ficha + 0x2dc) == ganador
        assert leer(ficha + 0x326, 1) == 1
    print('8 recorridos por tramos desde la victoria hasta la instalación del diálogo')


def probar_salida(emu, base, rel, bss, leer, escribir, llamar):
    # El diálogo se simula en la copia de la captura. Las ramas se ejecutan en el REL enlazado.
    escena = leer(bss + 0x14)
    assert leer(leer(escena) + 0xc) == base + 0x803b7f80
    enlace = leer(escena + 0x1bc) + 8
    cuadro = 0x10001000
    probar_dialogo_final(emu, base, rel, escena, cuadro, leer, escribir, llamar)
    emu.reg_write(UC_PPC_REG_0 + 30, escena)
    destinos = (0x803b8c04, 0x803b8c84, 0x803b8cd0, 0x803b8d10)
    # El tablero construye el diálogo con el asiento 0 y el avance automático habilitado.
    escribir(cuadro + 0x390, 0)
    for cpu, otro, auto in product((0, 1), repeat=3):
        llamar(0x8000fc60, 0, cpu)
        llamar(0x8000fc60, 1, otro)
        escribir(cuadro + 0x398, auto, 1)
        escribir(cuadro + 0x380, 0xffffffff)
        escribir(cuadro + 0x384, 0, 1)
        emu.reg_write(UC_PPC_REG_0 + 31, cuadro)
        llamar(base + 0x8039a6e0, cuadro, cortes=(0x8039a70c,))
        assert leer(cuadro + 0x380) == (2 if cpu and auto else 0xffffffff)
        assert leer(cuadro + 0x384, 1) == (cpu & auto)
    cuenta = 0
    for estado, bit, opcion in product((0, 3, 4, 5), (0, 1), range(-1, 4)):
        escribir(0x802f5d4c, bit)
        escribir(enlace, cuadro)
        escribir(cuadro + 0x39c, estado)
        escribir(cuadro + 0x380, opcion & 0xffffffff)
        emu.reg_write(UC_PPC_REG_0 + 31, 2)  # valor inicial de 0x803b8a50
        esperar = estado < 4 and not bit
        llamar(base + 0x803b8b14, cortes=(0x803b8b20, 0x803b8bdc))
        if esperar:
            assert leer(enlace) == cuadro and emu.reg_read(UC_PPC_REG_PC) == base + 0x803b8b20
        else:
            assert leer(enlace) == 0 and emu.reg_read(UC_PPC_REG_PC) == base + 0x803b8bdc
            assert emu.reg_read(UC_PPC_REG_CTR) == base + 0x8039a550
            # Saltar el destructor y comprobar a qué rama lleva la opción.
            llamar(base + 0x803b8be0, cortes=destinos)
            assert emu.reg_read(UC_PPC_REG_PC) == base + destinos[2 if opcion == -1 else opcion]
        cuenta += 1
    escribir(escena + 0x1c1, 0, 1)
    llamar(base + 0x803b8c74, cortes=(0x803b8c7c,))
    assert leer(escena + 0x1c1, 1) == 1
    for retorno, valor in ((0, 4), (1, 6)):
        assert llamar(base + 0x803b8cb0, retorno, cortes=(0x803b8cc0,)) == valor
    assert llamar(base + 0x803b8cfc, cortes=(0x803b8d00,)) == 4
    assert llamar(base + 0x803b8d3c, cortes=(0x803b8d40,)) == 8
    for fin in (0x803b8cc8, 0x803b8d08, 0x803b8d48):
        assert llamar(base + fin - 4, cortes=(fin,)) == 1
    print('8 repartos de control y', cuenta, 'casos de salida verificados')


def comprobar_ganador(emu, base, leer, llamar, tablero, ficha, victoria):
    emu.reg_write(UC_PPC_REG_0 + 28, tablero)
    emu.reg_write(UC_PPC_REG_0 + 29, ficha)
    llamar(base + 0x802ff970, cortes=(0x802ff98c, 0x802ff990))
    assert emu.reg_read(UC_PPC_REG_PC) == base + (0x802ff98c if victoria else 0x802ff990)
    assert leer(tablero + 0xe8, 1) == victoria
    assert leer(tablero + 0x11c) == (ficha if victoria else 0)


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
        comprobar_ganador(emu, base, leer, llamar, tablero, fichas[asiento], victoria)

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


def probar_pausa(emu, base, leer, escribir, llamar):
    # Solo los campos del diálogo que usan las ramas de selección, fuera de MEM1.
    dialogo = 0x10001000
    jugadores = 0x80231980
    assert leer(0x80246d08) == 4
    mandos = [leer(leer(0x80246d04) + 4*i) for i in range(4)]
    for i in range(4):
        escribir(jugadores + 48*i, i)
        assert leer(base + 0x803cea30 + 4*i) == base + 0x80399910 + 0x40*i

    def ejecutar(pc, fin):
        llamar(base + pc, cortes=(fin,))

    def abrir(asiento, cpu, mascara, cuenta=4):
        for i, mando in enumerate(mandos):
            llamar(0x8000fc60, i, int(i == asiento and cpu))
            escribir(mando + 0xfbd, 1, 1)
            escribir(mando + 0x98, 0)
        escribir(0x8024238c, cuenta, 1)
        escribir(dialogo + 0x38c, mascara, 2)
        emu.reg_write(UC_PPC_REG_0 + 31, dialogo)
        ejecutar(0x803986e4, 0x8039875c)
        for i in range(4):
            opcion = 1 + ((mascara >> i) & 1) if 0 < i < cuenta else 0
            assert leer(dialogo + 0x390 + 4*i) == opcion
            assert leer(dialogo + 0x3a0 + i, 1) == int(i == asiento and cpu)
        escribir(dialogo + 0x3b8, 2)

    def decidir(asiento, destino):
        emu.reg_write(UC_PPC_REG_0 + 26, dialogo)
        ejecutar(0x80399130, destino)
        assert emu.reg_read(UC_PPC_REG_0 + 27) == asiento

    casos = product(range(1, 4), range(2), range(2), range(2), range(2))
    for i, original, habilitado, cambio, desconectado in casos:
        abrir(i, original, 0x0e if habilitado else 0x0e ^ (1 << i))
        antes = emu.mem_read(jugadores, 4*48)
        if cambio:
            llamar(leer(base + 0x803cea30 + 4*i))
        actual = original ^ cambio
        esperado = antes[:]
        esperado[48*i + 12] = actual
        assert emu.mem_read(jugadores, 4*48) == esperado
        if desconectado:
            escribir(mandos[i] + 0x98, 0xffffffff)
        # Detener antes de la interfaz. En los avisos retomar solo la escritura de estado.
        estado = 2
        if not habilitado and not original and desconectado:
            decidir(i, 0x80399190)
            ejecutar(0x80399274, 0x803998b4)
            estado = 6
        elif not habilitado and cambio:
            decidir(i, 0x803992a4)
            ejecutar(0x80399324, 0x803998b4)
            estado = 9
            esperado = antes
        elif habilitado and not actual and desconectado:
            if original:
                decidir(i, 0x8039937c)
                ejecutar(0x80399404, 0x803998b4)
                estado = 8
                esperado = antes
            else:
                decidir(i, 0x80399420)
                ejecutar(0x80399504, 0x803998b4)
                estado = 6
        else:
            decidir(4, 0x80399534)
        assert leer(dialogo + 0x3b8) == estado
        if estado != 2:
            assert leer(dialogo + 0x388) == i
        assert emu.mem_read(jugadores, 4*48) == esperado and leer(0x8024238c, 1) == 4
        if estado == 6:
            for conectado in (False, True):
                if conectado:
                    escribir(mandos[i] + 0x98, 0)
                fin_espera = 0x80399644 if conectado else 0x8039977c
                llamar(base + 0x8039962c, dialogo, cortes=(fin_espera,))

    # Un mando desconectado en J1 obliga a esperar. La marca del sondeo también importa.
    abrir(0, 0, 0xe)
    escribir(mandos[0] + 0x98, 0xffffffff)
    decidir(0, 0x80399190)
    escribir(mandos[0] + 0xfbd, 0, 1)
    decidir(4, 0x80399534)

    # El botón alterna el control. La escritura directa admite repeticiones.
    abrir(1, 0, 0xe)
    for esperado in (1, 0):
        llamar(leer(base + 0x803cea34))
        assert leer(jugadores + 48 + 12, 1) == esperado
    for _ in range(2):
        llamar(0x8000fc60, 1, 1)
        assert leer(jugadores + 48 + 12, 1) == 1

    # Abrir de nuevo tras el relevo de J2. Con la cuenta reducida, J4 queda fuera.
    for cuenta in (3, 4):
        abrir(1, 1, 0xe, cuenta)
        escribir(mandos[3] + 0x98, 0xffffffff)
        decidir(3, 0x80399420 if cuenta == 4 else 0x80399534)
    print('48 decisiones de pausa, espera de J1, doble escritura y dos límites de cuenta verificados')


def probar_cajas(emu, base, leer, escribir, llamar):
    selector, evento, ficha = 0x10001000, 0x10001500, 0x10001600
    generador = 0x802f5e78

    def rama(pc, *cortes, args=()):
        llamar(base + pc, *args, cortes=cortes)
        return emu.reg_read(UC_PPC_REG_PC) - base

    def evaluar():
        emu.reg_write(UC_PPC_REG_0 + 31, selector)
        return rama(0x8037c494, 0x8037c584, 0x8037c4b4, 0x8037c5b4, args=(selector,))

    def elegir(asiento, semilla, cpu, intercalar):
        llamar(0x8000fc60, asiento, cpu)
        escribir(generador, semilla)
        escribir(ficha + 4, asiento)
        emu.reg_write(UC_PPC_REG_0 + 24, evento)
        emu.reg_write(UC_PPC_REG_0 + 25, ficha)
        inicio = rama(0x8033b77c, 0x8033b7a4, 0x8033b808)
        assert inicio == (0x8033b808 if cpu else 0x8033b7a4)
        opcion = emu.reg_read(UC_PPC_REG_0 + 21)
        assert opcion in ((0, 1) if cpu else (0xffffffff,))
        antes = leer(generador)
        assert (antes != semilla) == bool(cpu)

        # Sustituir la construcción del selector y entrar al estado activo a 60 Hz.
        escribir(selector, base + 0x803de618)
        escribir(selector + 0x38c, asiento)
        escribir(selector + 0x390, opcion)
        escribir(selector + 0x380, 30)
        if not cpu:
            for _ in range(3):
                assert evaluar() == 0x8037c584
            assert leer(selector + 0x380) == 30
            llamar(0x8000fc60, asiento, 1)
        for _ in range(29):
            assert evaluar() == 0x8037c5b4
        assert leer(selector + 0x380) == 1 and evaluar() == 0x8037c4b4
        # Simular el resultado de la consulta a la interfaz, primero ocupada y luego lista.
        rama(0x8037c4c8, 0x8037c5b4, args=(0,))
        assert leer(generador) == antes and evaluar() == 0x8037c4b4
        if intercalar:
            llamar(0x8006b500, 2)
        despacho = rama(0x8037c4c8, 0x8037c510, 0x8037c540, 0x8037c57c, args=(1,))
        assert despacho == ((0x8037c510, 0x8037c540)[opcion] if cpu else 0x8037c57c)
        botones = emu.reg_read(UC_PPC_REG_0 + 4)
        elegido = [leer(botones), leer(botones + 4)].index(emu.reg_read(UC_PPC_REG_0 + 6))
        assert not cpu or elegido == opcion
        estado = leer(generador)
        rama(0x8033a0dc, 0x8033a0f8)
        lado = emu.reg_read(UC_PPC_REG_0 + 14)
        paso = leer(emu.reg_read(UC_PPC_REG_0 + 1) + 0x2e0)
        return elegido, estado, lado, paso, leer(generador)

    for intercalar in (False, True):
        diferencias = 0
        peligros = set()
        for n in range(64):
            semilla = ((n + 1) * 0x9e3779b1) & 0xffffffff
            inicial = elegir(n % 4, semilla, 1, intercalar)
            tardia = elegir(n % 4, semilla, 0, intercalar)
            assert inicial[1:] == tardia[1:], (n, intercalar)
            diferencias += inicial[0] != tardia[0]
            peligros.add(inicial[2:4])
        assert peligros == set(product(range(2), range(3)))
        assert diferencias == (34 if intercalar else 0)
        print(f'Sorteo intermedio {int(intercalar)} · {diferencias}/64 elecciones distintas, mismo peligro')


def probar_ruleta(emu, base, leer, escribir, llamar, tablero, grupo):
    # Aislar new/delete de los dos vectores. El REL hace las copias y el sorteo.
    def memoria(cpu, pc, tam, reserva):
        if reserva:
            assert cpu.reg_read(UC_PPC_REG_0 + 3) <= 32
            cpu.reg_write(UC_PPC_REG_0 + 3, next(bloques))
        cpu.reg_write(UC_PPC_REG_PC, pc + tam)

    for pc in (0x80302340, 0x80302588, 0x80302430, 0x80302664, 0x80302710, 0x8030273c):
        emu.hook_add(UC_HOOK_CODE, memoria, pc in (0x80302340, 0x80302588), base + pc, base + pc)

    mapa = leer(tablero + 0xa0)
    fichas = [leer(leer(grupo + 0x1c0) + 4*i) for i in range(4)]
    assert [leer(f + 0x2dc) for f in fichas] == list(range(4))
    puerta, volcan, cueva = [llamar(base + 0x8032afb0, mapa, n) for n in (96, 19, 124)]
    assert puerta and volcan and cueva
    for f in fichas:
        escribir(f + 0x2f0, volcan)

    def sortear():
        nonlocal bloques
        bloques = iter(range(0x10001000, 0x10001080, 32))
        puesto = llamar(base + 0x80302050, tablero)
        return puesto, emu.reg_read(UC_PPC_REG_0 + 4)

    bloques = None
    casos = 0
    for ultimos in range(1, 16):
        empate = [i for i in range(4) if ultimos & (1 << i)]
        for i, f in enumerate(fichas):
            escribir(f + 0x2e8, volcan if i in empate else puerta)
        for mascara in range(16):
            humanos = [i for i in empate if mascara & (1 << i)]
            candidatos = humanos or empate
            for i in range(4):
                llamar(0x8000fc60, i, int((mascara & (1 << i)) == 0))
            for semilla in range(1, 5):
                escribir(0x802f5e78, semilla)
                puesto, elegido = sortear()
                siguiente = (-0x41a7 * semilla) & 0xffffffff
                assert leer(0x802f5e78) == siguiente
                assert puesto == 4 - len(empate)
                assert elegido == candidatos[siguiente % len(candidatos)]
                casos += 1
    print(f'{casos} sorteos del último con las 16 configuraciones de control')

    # Misma distancia por la referencia al volcán. La cueva rompe el empate.
    for i, f in enumerate(fichas):
        escribir(f + 0x2e8, cueva)
        assert sortear() == (3, i)
        assert len({leer(grupo + 0x1f4 + 4*j) for j in range(4)}) == 1
        assert leer(grupo + 0x214 + 4*i) > 0
        escribir(f + 0x2e8, volcan)
    print('Desempate por distancia en la cueva verificado en los cuatro asientos')

    # Constructor sin recursos gráficos y estado 2 hasta solicitar el icono.
    ruleta, lista, selector = 0x10002000, 0x10002500, 0x10002600
    escribir(selector + 0x32c, ruleta)
    escribir(ruleta + 0x39c, lista)
    for i in range(3):
        escribir(lista + 4*i, 1000 + i)

    def evaluar():
        llamar(base + 0x8035a96c, ruleta, cortes=(0x8035ab60, 0x8035ab98))
        return emu.reg_read(UC_PPC_REG_PC) - base

    opciones = set()
    for semilla in range(1, 31):
        asiento = semilla % 4
        llamar(0x8000fc60, asiento, 0)
        escribir(0x802f5e78, semilla)
        for reg, valor in ((17, 0), (19, ruleta), (21, 0xffffffff), (23, asiento)):
            emu.reg_write(UC_PPC_REG_0 + reg, valor)
        llamar(base + 0x80359714, cortes=(0x8035977c,))
        antes = leer(0x802f5e78)
        espera = 12 + antes % 30
        assert antes == (-0x41a7 * semilla) & 0xffffffff
        assert leer(ruleta + 0x384) == espera and leer(ruleta + 0x394) == 0xffffffff
        escribir(ruleta + 0x37c, 2)
        escribir(ruleta + 0x364, 0)
        for _ in range(3):
            assert evaluar() == 0x8035ab98 and leer(ruleta + 0x384) == espera
        llamar(0x8000fc60, asiento, 1)
        for restante in range(espera - 1, 0, -1):
            assert evaluar() == 0x8035ab98 and leer(ruleta + 0x384) == restante
        escribir(ruleta + 0x364, 1)
        assert evaluar() == 0x8035ab98 and leer(ruleta + 0x384) == 0
        assert leer(0x802f5e78) == antes
        escribir(ruleta + 0x364, 0)
        assert evaluar() == 0x8035ab60
        q, r = divmod(antes, 0x1f31d)
        siguiente = (q * 0xb14 - r * 0x41a7) & 0xffffffff
        assert leer(0x802f5e78) == siguiente
        indice = siguiente % 3
        assert emu.reg_read(UC_PPC_REG_0 + 6) == leer(base + 0x803c4970 + 4*indice)
        opciones.add(indice)

        # Simular la entrega de la pulsación al manejador de ese icono.
        llamar(base + 0x8035af70 + 0x20*indice, 0, 0, ruleta)
        assert leer(ruleta + 0x398) == indice
        escribir(selector + 0x300, 0xffffffff)
        emu.reg_write(UC_PPC_REG_0 + 30, selector)
        llamar(base + 0x80355828, cortes=(0x80355840,))
        assert leer(selector + 0x300) == 1000 + indice
    assert opciones == {0, 1, 2}
    print('30 esperas de CPU tras el relevo y entrega de las tres opciones verificadas')


def probar_puerta(emu, base, leer, escribir, llamar, tablero, grupo):
    # Los dados y su lista son de prueba. Las caras y las ramas proceden del REL enlazado.
    dados, lista = 0x10001000, 0x10001200
    assert grupo and leer(grupo + 0x1c0), 'Falta el grupo de fichas'
    fichas = [leer(leer(grupo + 0x1c0) + 4*i) for i in range(4)]
    mapa = leer(tablero + 0xa0)
    puerta = llamar(base + 0x8032afb0, mapa, 96)
    assert puerta and puerta == llamar(base + 0x8032b180, mapa, 0x400)
    assert leer(0x802f5d4c) & 0x08000000 == 0, 'Desactivar el control de depuración'
    escribir(grupo + 0x1bc, dados)
    escribir(dados + 0x18, lista)

    def fijar(i, v):
        emu.reg_write(UC_PPC_REG_0 + i, v)

    def valor(i):
        return emu.reg_read(UC_PPC_REG_0 + i)

    def tramo(pc, *fin, args=()):
        llamar(base + pc, *args, cortes=fin)
        return emu.reg_read(UC_PPC_REG_PC) - base

    def tirar(tipos, caras, acumulado=0):
        # El REL guarda el tipo y el acumulado en la pila. Omitir la creación de modelos.
        extra = tipos[1] if len(tipos) == 2 else 0xffffffff
        tramo(0x80331a1c, 0x80331a70, args=(dados, 0, tipos[0], extra, 0xffffffff, acumulado))
        tramo(0x80331e78, 0x80331ee8)
        assert leer(dados + 0x35, 3) == 0 and leer(dados + 0x6c) == acumulado
        tramo(0x80331f40, 0x80331f64)
        assert leer(dados + 0x74, 1) == 1
        if acumulado:
            fijar(31, dados)
            tramo(0x80330fa8, 0x80330fac)
            assert leer(dados + 0x74, 1) == 0
        else:
            tramo(0x80313e8c, 0x80313eb8)
            assert leer(dados + 0x76, 2) == 0 and leer(dados + 0x74, 1) == 1
        escribir(dados + 0x1c, len(caras))
        for j, (tipo, cara) in enumerate(zip(tipos, caras)):
            dado = 0x10001400 + 0x200*j
            escribir(lista + 0x20*j, dado)
            escribir(dado + 0x15c, tipo)
            escribir(dado + 0x162, cara, 1)
            fijar(29, dado)
            tramo(0x803337fc, 0x80333820)
        fijar(31, dados)
        fijar(7, lista)
        fin = tramo(0x80330ba0, 0x80330c34, 0x80330cc0, 0x803311c4)
        a, b = leer(dados + 0x35, 1), leer(dados + 0x36, 1)
        assert 1 <= a <= 6 and (len(caras) == 1) == (b == 0)
        assert leer(dados + 0x6c) == acumulado + a + b
        assert (fin == 0x80330c34) == (a == b and not acumulado)
        assert (fin == 0x80330cc0) == bool(acumulado)
        assert leer(dados + 0x75, 1) == (a == b or bool(acumulado))
        return a, b

    def resolver(ficha, suma):
        # Omitir la espera y la animación, sin tocar la comparación ni la suma.
        escribir(ficha + 0x326, 0, 1)
        escribir(tablero + 0xe8, 0, 1)
        escribir(tablero + 0x11c, 0)
        tramo(0x80313ed4, 0x80313fdc, 0x80314028, args=(dados,))
        assert valor(22) == suma and valor(21) == min(suma, 6)
        assert valor(20) == int(suma < 6)
        exito = tramo(0x803141c0, 0x80315024, 0x803141c8) == 0x803141c8
        assert exito == (suma >= 6)
        if exito:
            fijar(30, ficha)
            tramo(0x80314fa0, 0x80314fb8)
            assert leer(ficha + 0x2fc) == 15
        assert leer(ficha + 0x326, 1) == exito
        comprobar_ganador(emu, base, leer, llamar, tablero, ficha, exito)
        return exito

    for puesto in (None, 0, 1, 2, 3):
        # None simula llegar durante la marcha. Los demás casos empiezan en la puerta.
        ficha = fichas[puesto or 0]
        escribir(ficha + 0x300, 0)
        llamar(base + 0x80327cc0, ficha, puesto or 0)
        llamar(base + 0x80327d30, ficha, puerta)
        llamar(base + 0x803290d0, ficha)
        assert leer(ficha + 0x33e, 1) == 1
        if puesto is None:
            escribir(ficha + 0x33e, 0, 1)
        fijar(30, ficha)
        pc = tramo(0x80313e2c, 0x80313e68, 0x80313e88)
        assert pc == (0x80313e68 if puesto is None else 0x80313e88)
        extra = valor(5)
        assert valor(4) == 0 and extra == (0xffffffff if puesto in (None, 3) else puesto + 1)
        tipos = (0,) if extra == 0xffffffff else (0, extra)
        casos = dobles = exitos = 0
        for caras in product(range(6), repeat=len(tipos)):
            a, b = tirar(tipos, caras)
            if puesto == 0 and caras == (5, 4):
                assert (a, b) == (6, 1)
            if a != b:
                casos += 1
                exitos += resolver(ficha, a + b)
                continue
            # Saltar el aviso. Comprobar que la nueva tirada conserva la suma en r8.
            dobles += 1
            tramo(0x80330f08, 0x80330f1c, 0x80330f44, args=(dados,))
            tramo(0x80330f80, 0x80330fa4)
            assert (valor(5), valor(6), valor(7), valor(8)) == (0, 0xffffffff, 0xffffffff, a + b)
            acumulado = valor(8)
            for cara in range(6):
                c, _ = tirar((0,), (cara,), acumulado)
                assert divmod(leer(dados + 0x6c) - c, 2) == (a, 0)
                exitos += resolver(ficha, a + b + c)
                casos += 1
        assert (casos, dobles) == ((6, 0) if len(tipos) == 1 else (66, 6))
        etiqueta = 'Llegada' if puesto is None else f'Puesto {puesto + 1}'
        print(f'{etiqueta} · casos {casos}, dobles {dobles}, victorias {exitos}')

    # Comparar el orden antes de marcar la victoria y al preparar la gráfica.
    anterior = llamar(base + 0x8032d7a0, puerta)
    salida = llamar(base + 0x8032b070, mapa)
    nodos = (puerta, anterior, salida)
    distancias = [llamar(base + 0x8032c5e0, mapa, nodo) for nodo in nodos]
    assert 0 <= distancias[0] < distancias[1] < distancias[2] < 100
    empates_puerta = primero_incorrecto = 0
    for ganador in range(4):
        rivales = [i for i in range(4) if i != ganador]
        escribir(tablero + 0x11c, fichas[ganador])
        for indices in product(range(3), repeat=3):
            posiciones = list(indices)
            posiciones.insert(ganador, 0)
            for ficha, pos in zip(fichas, posiciones):
                escribir(ficha + 0x2e8, nodos[pos])
            orden = [ganador] + sorted(rivales, key=posiciones.__getitem__)
            puestos = [0 if i == ganador else 1 + sum(p < posiciones[i] for p in indices)
                       for i in range(4)]
            # G ordena por distancia. Las dos pantallas reservan el primer puesto al ganador.
            por_distancia = [sum(q < p for q in posiciones) for p in posiciones]
            empates_puerta += por_distancia != puestos
            primero_incorrecto += por_distancia.index(0) != ganador
            for inicio, fin, offset in ((0x802fea84, 0x802febe0, 0x18), (0x802fef58, 0x802ff0b8, 8)):
                fijar(30, tablero)
                tramo(inicio, fin, args=(tablero,))
                pila = valor(1) + offset
                assert [leer(grupo + 0x1e4 + 4*i) for i in range(4)] == por_distancia
                assert [leer(grupo + 0x1f4 + 4*i) for i in range(4)] == [distancias[p] for p in posiciones]
                assert [leer(pila + 4*i) for i in range(4)] == orden
                assert [leer(pila + 0x10 + 4*i) for i in range(4)] == puestos
    assert (empates_puerta, primero_incorrecto) == (76, 43)
    print('108 clasificaciones en ambas rutinas, 76 empates en la puerta y 43 falsos ganadores por distancia')

    # El primer diálogo de resultados decide una sola vez si debe esperar un mando.
    def controles(mascara):
        for i in range(4):
            escribir(0x8023198c + 48*i, (mascara >> i) & 1, 1)

    for mascara in range(16):
        controles(mascara)
        rama = tramo(0x802fee08, 0x802fee48, 0x802fee60)
        if mascara == 15:
            assert rama == 0x802fee48
            for cuadro in range(1, 181):
                fin = tramo(0x802fee40, 0x802feeb4, 0x802feebc)
                assert valor(27) == cuadro and (fin == 0x802feebc) == (cuadro == 180)
        else:
            assert rama == 0x802fee60
            controles(15)  # El último humano se va después de elegir la rama.
            tramo(rama, 0x802feeb4)
            assert tramo(0x802feeb8, 0x802fee48, 0x802fee60) == rama
    print('16 configuraciones de control, espera automática y pérdida del último humano verificadas')


def comprobar_orden_grafica(emu, base, leer, llamar, escena, tarea, control, boton):
    # Reproducir los dos recorridos sin cambiar de pila ni ejecutar las demás tareas.
    corrutinas, tareas = [], []

    def registrar(cpu, pc, *_):
        if pc == 0x80069f7c:
            corrutinas.append(leer(0x802f5e70))
            cpu.reg_write(UC_PPC_REG_0 + 3, 1)  # como al volver de setjmp
        elif pc == 0x800640cc:
            tareas.append((cpu.reg_read(UC_PPC_REG_0 + 3), cpu.reg_read(UC_PPC_REG_CTR) - base))
        cpu.reg_write(UC_PPC_REG_PC, pc + 4)

    assert leer(0x802f5e74, 2) == 0 and leer(0x80246cd8) == 0, "Capturar sin pausa ni tareas por insertar"
    for pc in (0x80069f7c, base + 0x802f8a54, 0x800640cc):
        emu.hook_add(UC_HOOK_CODE, registrar, None, pc, pc)
    llamar(0x80069ee0, 1, cortes=(0x80069ff8 - base,))
    assert corrutinas.index(escena) < corrutinas.index(tarea)
    llamar(base + 0x803b7f80, escena, cortes=(0x802f8a5c,))
    assert tareas.index((control + 0x120, 0x80342590)) < tareas.index((boton + 0x120, 0x803425b0))


def comprobar_salida_grafica(emu, base, leer, escena, tarea, tablero):
    # Restaurar solo la parte entera del contexto de Thread_WaitFrame. El retorno de
    # la gráfica y la tabla de estados utilizan la pila y los registros de la captura.
    def contexto(objeto, retorno):
        p = objeto + 0x30
        sp = leer(p + 8)
        assert leer(p) == 0x8006a958 and leer(sp + 0x14) == base + retorno, (
            "Capturar la gráfica entre cuadros, en la espera de entrada")
        emu.reg_write(UC_PPC_REG_0 + 1, sp)
        emu.reg_write(UC_PPC_REG_0 + 2, leer(p + 12))
        emu.reg_write(UC_PPC_REG_0 + 3, 1)
        for i in range(13, 32):
            emu.reg_write(UC_PPC_REG_0 + i, leer(p + 0x14 + 4 * (i - 13)))
        return leer(p)

    def tramo(pc, fin):
        emu.emu_start(pc, fin, count=100000)
        assert emu.reg_read(UC_PPC_REG_PC) == fin
        return emu.reg_read(UC_PPC_REG_LR)

    # Simular la última animación, la liberación de recursos y la reserva de los avisos.
    respuestas = {0x802ff38c: 0, 0x803b8418: 0, 0x803b8458: 0x10001000, 0x80360aec: 0x10002000}

    def omitir(cpu, pc, *_):
        if pc - base in respuestas:
            cpu.reg_write(UC_PPC_REG_0 + 3, respuestas[pc - base])
        cpu.reg_write(UC_PPC_REG_PC, pc + 4)

    for pc in (*respuestas, 0x802ff330, 0x802ff354, 0x802ff3c0, 0x803b8004, 0x803b8150, 0x803b816c,
               0x803b83c8, 0x803b8450, 0x80360b0c, 0x80360b40):
        emu.hook_add(UC_HOOK_CODE, omitir, None, base + pc, base + pc)

    ganador = leer(tablero + 0x11c)
    partidas = leer(0x80242288, 2)
    pc = tramo(contexto(tarea, 0x802ff324), 0x8006a940)
    assert pc == base + 0x802ff378 and leer(tablero + 0x58) and leer(tarea + 0x1bc) == 22
    respuestas[0x802ff38c] = 1
    pc = tramo(pc, 0x8006a940)
    assert pc == base + 0x802f9988 and leer(tablero + 0x58) == 0
    assert leer(tarea + 0x1bc) == 25 and leer(tarea + 0x89a, 1) == 0 and leer(0x802f5d4c) & 1 == 0
    tramo(pc, 0x8006a940)
    assert leer(tarea + 0x1bc) == 26 and leer(tarea + 0x89a, 1) == 1 and leer(0x802f5d4c) & 1
    tramo(contexto(escena, 0x803b7fd0), base + 0x803b8138)
    assert emu.reg_read(UC_PPC_REG_0 + 3) == 0xffffffff and leer(0x80242288, 2) == partidas
    tramo(base + 0x803b8138, base + 0x803b84c0)
    assert leer(0x80242288, 2) == min(partidas + 1, 999)
    assert emu.reg_read(UC_PPC_REG_0 + 3) == 1 and leer(0x802f5d4c) & 1 == 0
    assert leer(tarea + 0x1bc) == 26 and leer(0x802f5e8a, 1) == 0
    assert leer(tarea + 0x89a, 1) == 1 and leer(tablero + 0x11c) == ganador != 0


def probar_grafica(emu, base, leer, escribir, llamar, escena, tarea, tablero):
    assert leer(tarea + 0x1bc) == 22 and leer(tablero + 0xe8, 1) == 1
    grafica = leer(tablero + 0x58)
    assert grafica and leer(grafica + 0x200) == 0xffffffff, "Capturar la gráfica antes de mover el cursor"
    control = leer(grafica + 0x210)
    boton = leer(control + 0x17c)
    canal = leer(leer(control + 0x154) + 0x120)
    assert canal < 4 and leer(control + 0x178) == 1 and leer(control + 0x13d, 1) == 0
    assert leer(boton + 0x134) == 2 and leer(boton + 0x149, 1) == 0
    mando = leer(leer(0x80246d04) + 4 * canal)
    inicial = bytes(emu.mem_read(0x80000000, 0x1800000))
    comprobar_orden_grafica(emu, base, leer, llamar, escena, tarea, control, boton)

    # Sin puntero ni salida audiovisual. Omitir también el historial de movimiento del mando.
    def simular(cpu, pc, *_):
        if pc in (base + 0x80348400, base + 0x80347200):
            cpu.reg_write(UC_PPC_REG_0 + 3, 0)
        cpu.reg_write(UC_PPC_REG_PC, cpu.reg_read(UC_PPC_REG_LR))

    def omitir(cpu, pc, *_):
        if pc in (base + 0x80340ad4, base + 0x80341508):
            cpu.reg_write(UC_PPC_REG_0 + 3, animacion_terminada)
        cpu.reg_write(UC_PPC_REG_PC, pc + 4)

    for pc in (base + 0x80348400, base + 0x80347200, 0x80018e30, 0x800670c0, 0x80043060,
               0x80043120, 0x800431a0, 0x80068b80, 0x80069200):
        emu.hook_add(UC_HOOK_CODE, simular, None, pc, pc)
    for pc in (0x80342244, 0x803423b4, 0x803052c0, 0x803052f0, 0x80340ad4, 0x80341508):
        emu.hook_add(UC_HOOK_CODE, omitir, None, base + pc, base + pc)

    def muestra(teclas, disponible=True):
        antes = leer(mando)
        escribir(mando + 0xa0, teclas)
        escribir(mando + 0xa4, teclas & ~antes)
        escribir(mando + 0xa8, antes & ~teclas)
        escribir(mando + 0xfa0, int(disponible))
        llamar(0x800676d0, mando)  # Pad_UpdateButtons calcula la repetición.
        llamar(base + 0x80342590, control + 0x120)
        llamar(base + 0x803425b0, boton + 0x120)
        emu.reg_write(UC_PPC_REG_0 + 30, tablero)
        llamar(base + 0x802ff324, cortes=(0x802ff320,))

    def entrada(tecla, indice, salida=0):
        muestra(tecla)
        assert leer(grafica + 0x200) == (indice & 0xffffffff)
        assert leer(control + 0x174, 1) == salida

    # Cada ensayo arranca en la misma gráfica. Una consulta sin datos no suma una muestra.
    for animacion_terminada, hueco, espera in product((0, 1), (0, 10), (89, 90)):
        emu.mem_write(0x80000000, inicial)
        repeticiones = []
        for n in range(1, 56 + hueco):
            muestra(4, not 2 <= n < 2 + hueco)
            if leer(mando + 12) & 4:
                repeticiones.append(n)
        assert repeticiones == [1] + [n + hueco for n in (31, 37, 43, 49, 55)]
        assert leer(control + 0x144) == 2 and leer(control + 0x140) == 90
        for n in range(1, espera + 1):
            entrada(0x800 if n == espera else 0, 4, int(n == espera == 89))
        assert leer(control + 0x13d, 1) == int(espera == 89)

    emu.mem_write(0x80000000, inicial)
    for tecla in (0x800, 0, 8, 0, 0x800, 0):
        entrada(tecla, -1)
    for indice in range(-1, 5):
        # La primera pulsación selecciona la flecha. En el extremo se enfoca el botón.
        entrada(4, indice)
        entrada(0, indice)
        assert leer(control + 0x144) == (2 if indice == 4 else 1)
    assert leer(boton + 0x134) == 3
    entrada(0x800, 4, 1)
    assert leer(boton + 0x134) == 4
    for animacion_terminada in (0, 1):
        llamar(base + 0x80340a50, boton)
        assert leer(boton + 0x149, 1) == animacion_terminada
        emu.reg_write(UC_PPC_REG_0 + 30, tablero)
        llamar(base + 0x802ff2f0, cortes=(0x802ff320, 0x802ff328))
        assert emu.reg_read(UC_PPC_REG_PC) == base + (0x802ff328 if animacion_terminada else 0x802ff320)
    comprobar_salida_grafica(emu, base, leer, escena, tarea, tablero)
    print(f'Gráfica, canal {canal}: cruceta, plazo de A y estados 22, 25 y 26 verificados hasta la llamada de guardado')


def probar_intro(emu, base, leer, escribir, llamar, tarea, tablero):
    assert leer(tarea + 0x1bc) == 2 and leer(tarea + 0x1ec) == 0, "Capturar la introducción de la partida"
    mando = 0x10002000
    escribir(0x80246d04, 0x10001000)
    escribir(0x80246d08, 1)
    escribir(0x10001000, mando)
    emu.reg_write(UC_PPC_REG_0 + 20, tablero)
    emu.reg_write(UC_PPC_REG_0 + 31, base + 0x803b9888)

    def observar(cpu, pc, *_):
        contador = cpu.reg_read(UC_PPC_REG_0 + 19)
        if pc == base + 0x802fdacc:
            escribir(mando + 4, boton if pulso in (0, contador + 1) else 0)
        elif pc == base + 0x802fdb04:
            consultas.append(contador)
        else:
            # Sustituir solo la presentación del aviso y la espera del hilo.
            (avisos if pc == base + 0x802fdafc else esperas).append(contador)
            cpu.reg_write(UC_PPC_REG_PC, pc + 4)

    for pc in (0x802fdacc, 0x802fdafc, 0x802fdb04, 0x802fdb8c):
        emu.hook_add(UC_HOOK_CODE, observar, None, base + pc, base + pc)
    # Asiento humano (4 significa ninguno), canal, flanco, pulso (0 repite), salto esperado.
    casos = [(0, 0, 0, 0, None), (0, 0, 0x800, 0, 61), (3, 0, 0x800, 0, 61),
             (4, 0, 0x800, 0, None), (0, 4, 0x800, 0, None), (0, 0, 0x400, 0, None)]
    casos.extend((0, 0, 0x800, n, n if 61 <= n <= 324 else None) for n in (1, 59, 60, 61, 62, 323, 324, 325))
    for humano, canal, boton, pulso, salto in casos:
        for i in range(4):
            escribir(0x8023198c + 48 * i, int(i != humano), 1)
            escribir(0x80231980 + 48 * i, canal)
        avisos, esperas, consultas = [], [], []
        llamar(base + 0x802fdac0, cortes=(0x802fdb58, 0x802fdb94))
        assert emu.reg_read(UC_PPC_REG_PC) - base == (0x802fdb58 if salto else 0x802fdb94)
        fin = salto or 324
        assert avisos == [60] and esperas == list(range(1, fin))
        assert consultas == list(range(61, fin + 1))
    print(f'{len(casos)} casos de introducción, con un mínimo de 60 esperas antes del salto')


def probar(ruta, premios=False, rondas=False, pausa=False, cajas=False, puerta=False, ruleta=False, intro=False, grafica=False):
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
            emu.emu_start(pc, 0x10000010, count=100000 if premios or rondas or pausa or puerta or ruleta or intro or grafica else 200)
        finally:
            for parada in paradas:
                emu.hook_del(parada)
        fin = emu.reg_read(UC_PPC_REG_PC)
        assert (fin - base in cortes if cortes else fin == 0x10000010), hex(fin)
        return emu.reg_read(UC_PPC_REG_0 + 3)

    if premios:
        probar_premios(emu, base, leer, escribir, llamar)
        bss = leer(objeto + 16)
        probar_fin_guardado(base, bss, leer, escribir, llamar)
        return probar_salida(emu, base, rel, bss, leer, escribir, llamar)
    if pausa:
        return probar_pausa(emu, base, leer, escribir, llamar)
    if cajas:
        return probar_cajas(emu, base, leer, escribir, llamar)

    escena = leer(leer(objeto + 16) + 0x14)
    tarea = leer(escena + 0x1c8)
    tablero = leer(tarea + 0x1d4)
    if grafica:
        return probar_grafica(emu, base, leer, escribir, llamar, escena, tarea, tablero)
    if intro:
        return probar_intro(emu, base, leer, escribir, llamar, tarea, tablero)
    grupo = leer(tablero + 0x98)
    if ruleta:
        return probar_ruleta(emu, base, leer, escribir, llamar, tablero, grupo)
    if puerta:
        return probar_puerta(emu, base, leer, escribir, llamar, tablero, grupo)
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
    modo.add_argument('--grafica', action='store_true', help='probar la salida de la gráfica con la cruceta y A')
    modo.add_argument('--intro', action='store_true', help='medir la espera antes de poder saltar la introducción')
    modo.add_argument('--premios', action='store_true', help='probar los desbloqueos en vez de la tirada')
    modo.add_argument('--rondas', action='store_true', help='probar el contador y el cierre en un turno activo')
    modo.add_argument('--pausa', action='store_true', help='probar la selección de CPU y la desconexión en pausa')
    modo.add_argument('--cajas', action='store_true', help='comparar el relevo antes y después de abrir el selector de cajas')
    modo.add_argument('--puerta', action='store_true', help='probar dados, puerta, clasificación y espera de resultados')
    modo.add_argument('--ruleta', action='store_true', help='probar quién elige en la fase final y los desempates')
    parser.add_argument('mem1', type=Path, nargs='+')
    args = parser.parse_args()
    if not __debug__:
        parser.error("Usar python3 sin -O")
    for archivo in args.mem1:
        probar(archivo, args.premios, args.rondas, args.pausa, args.cajas, args.puerta, args.ruleta, args.intro, args.grafica)
