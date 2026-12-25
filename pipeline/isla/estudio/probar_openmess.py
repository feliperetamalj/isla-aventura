"""SUPE01. Pruebas aisladas de carga, pausa y guardado de resultados con REL propios y NAND simulada."""
import argparse
from itertools import product
from pathlib import Path
from struct import iter_unpack

from unicorn import Uc, UC_ARCH_PPC, UC_HOOK_CODE, UC_MODE_BIG_ENDIAN, UC_MODE_PPC32
from unicorn.ppc_const import UC_PPC_REG_0, UC_PPC_REG_LR, UC_PPC_REG_MSR, UC_PPC_REG_PC

from firmas_dsy import dol_leer
from reldis import BASE, load


class Rama:
    def __init__(self, ruta=None):
        self.cpu = Uc(UC_ARCH_PPC, UC_MODE_PPC32 | UC_MODE_BIG_ENDIAN)
        self.cpu.mem_map(0x80000000, 0x1800000)
        if ruta:
            self.cpu.mem_write(BASE, bytes(load(ruta)['b']))
        self.cpu.mem_map(0x10000000, 0x10000)
        self.cpu.reg_write(UC_PPC_REG_MSR, 0x2000)

    def iniciar(self, pc, *args):
        self.pc = pc
        self.cpu.reg_write(UC_PPC_REG_LR, 0x10000010)
        self.reg(1, 0x10008000)
        for i, x in enumerate(args, 3):
            self.reg(i, x)

    def reg(self, i, valor=None):
        if valor is not None:
            self.cpu.reg_write(UC_PPC_REG_0 + i, valor & 0xffffffff)
        return self.cpu.reg_read(UC_PPC_REG_0 + i)

    def hasta(self, destino, limite=500):
        def parar(cpu, *_):
            cpu.emu_stop()

        gancho = self.cpu.hook_add(UC_HOOK_CODE, parar, None, destino, destino)
        try:
            self.cpu.emu_start(self.pc, 0x10000010, count=limite)
        finally:
            self.cpu.hook_del(gancho)
        self.pc = self.cpu.reg_read(UC_PPC_REG_PC)
        assert self.pc == destino, (hex(self.pc), hex(destino))

    def simular(self, destino, retorno=0, args=()):
        self.hasta(destino)
        for i, esperado in enumerate(args, 3):
            if esperado is not None:
                assert self.reg(i) == esperado, (hex(destino), i, hex(self.reg(i)))
        self.reg(3, retorno)
        self.pc = self.cpu.reg_read(UC_PPC_REG_LR)


def salir_por_home(dol):
    leer = dol_leer(dol)
    for opcion, espera in product((1, 2), (0, 1, 3)):
        r = Rama()
        r.reg(13, 0x802fd440)
        for inicio, fin in ((0x8003e5f8, 0x8003e618), (0x8006b6f0, 0x8006b98c)):
            r.cpu.mem_write(inicio, b''.join(leer(a).to_bytes(4, 'big') for a in range(inicio, fin, 4)))
        r.iniciar(0x8003e5f8, opcion)
        r.hasta(0x8003e618)
        r.iniciar(0x8006b750, int(espera > 0))
        r.hasta(0x10000010)
        r.iniciar(0x8006b7a0)
        r.simular(0x801489b0, args=(1,))
        r.simular(0x80148820)
        r.simular(0x80147860)
        for _ in range(espera):
            r.simular(0x80147860)
        # El hilo simulado termina tras la última espera adicional.
        r.cpu.mem_write(0x802f5e8a, b'\0')
        r.simular(0x8013f790)
        for llamada in (0x800660f0, 0x8003d610, 0x8003df70, 0x80015ba0,
                        0x8013c030, 0x80146f50, 0x80146fa0, 0x8013c050):
            r.simular(llamada)
        r.hasta(0x8013e7d0 if opcion == 1 else 0x8013e460)
    print('6 casos de HOME con y sin escritura pendiente')


def salir_del_tablero(r):
    banderas = 0x802f5d4c
    for previas, modo in product((0, 4, 0x500, 0x504), (0, 1)):
        r.cpu.mem_write(banderas, previas.to_bytes(4, 'big'))
        r.iniciar(0x80365478)
        r.hasta(0x8001a990)
        assert int.from_bytes(r.cpu.mem_read(banderas, 4), 'big') == previas | 0x21
        # Retomar en el despacho del tablero después de cerrar la pausa.
        r.iniciar(0x803b8024)
        r.simular(0x8000e070, modo)
        r.simular(0x8000e080, args=(6 if modo else 7,))
        r.simular(0x80029330, args=(1,))
        r.hasta(0x80029270)
        assert r.cpu.mem_read(r.reg(3), 9) == b'openmess\0'
        assert int.from_bytes(r.cpu.mem_read(banderas, 4), 'big') == (previas & 4) | 0x20
    print('8 casos de salida del tablero con paso a openmess')


def simular_hilo(r, hilo, exito, demora):
    r.simular(0x8013fd60, 1, (None, hilo, 0, None, 0x4000, 0x1e, 1))
    r.hasta(0x801403f0)
    resultado = r.reg(3) + 0x4318
    r.cpu.mem_write(resultado, bytes([1 - exito]))
    r.simular(0x801403f0, 1)
    for ocupado in (0, 1):
        for _ in range(demora):
            r.simular(0x8006b760, ocupado)
            r.simular(0x80147860)
        if ocupado:
            r.cpu.mem_write(resultado, bytes([exito]))
        r.simular(0x8006b760, 1 - ocupado)
    return resultado


def salida_instrucciones(r):
    objeto = 0x10002000
    for entrada, salida in product((0, 0x80, 0x100, 0x180), (1, 0x11, 0x21, 0x25)):
        # La escena conserva la fase de entrada aunque después cambien las banderas.
        r.cpu.mem_write(0x802f5d4c, entrada.to_bytes(4, 'big'))
        r.iniciar(0x802f8a20)
        r.reg(31, objeto)
        r.hasta(0x802f8a48)
        assert r.cpu.mem_read(objeto + 0x1c4, 1) == bytes([bool(entrada)])
        r.cpu.mem_write(0x802f5d4c, salida.to_bytes(4, 'big'))
        r.iniciar(0x802f8dd0)
        r.reg(29, objeto)
        if salida & 0x20:
            r.simular(0x8000e070, 0)
            if entrada:
                for fn in (0x80041f70, 0x8001aaa0, 0x80076130, 0x80075ed0):
                    r.simular(fn)
                r.simular(0x802f8eb0, args=(objeto,))
                r.simular(0x80075f20)
                r.simular(0x80076130)
        r.simular(0x8006a800, args=(1,))
        r.hasta(0x80029330)
        assert r.reg(3) == (2 if salida & 0x20 else 1)
    print('16 casos de entrada y salida de inst')


def modo_resultados(r, dol):
    leer = dol_leer(dol)
    for inicio in (0x80007530, 0x80007730):
        r.cpu.mem_write(inicio, b''.join(leer(a).to_bytes(4, 'big') for a in range(inicio, inicio + 16, 4)))
    for modo, mg in product((0, 0x12, 0x17), (110, 411, 499, 500)):
        r.cpu.mem_write(0x80231d6c, modo.to_bytes(4, 'big'))
        r.cpu.mem_write(0x80235d8c, mg.to_bytes(4, 'big'))
        r.iniciar(0x803021fc)
        if modo == 0x12 and mg < 500:
            r.hasta(0x80302214)
        elif modo == 0x17:
            r.hasta(0x8030246c)
        else:
            r.hasta(0x803030a8)
    print('12 decisiones de resultados con los lectores de modo y minijuego del DOL')


def instrucciones(r):
    for pc, fin in ((0x802f94b0, 0x802f94c8), (0x80301a50, 0x80301a68)):
        for flags in (4, 0x104):
            r.cpu.mem_write(0x802f5d4c, flags.to_bytes(4, 'big'))
            r.iniciar(pc)
            r.hasta(fin)
        for flags, exito, demora in product((0, 0x100), (0, 1), (0, 2)):
            r.cpu.mem_write(0x802f5d4c, flags.to_bytes(4, 'big'))
            r.iniciar(pc)
            r.hasta(0x8031c5f0)
            assert r.reg(3) == 0
            resultado = simular_hilo(r, 0x8031c180, exito, demora)
            r.hasta(fin)
            assert r.reg(3) == exito
    # Comprobar que el hilo deposita el resultado donde lo espera el solicitante.
    for exito in (0, 1):
        r.iniciar(0x8031c180)
        r.simular(0x8006b750, args=(1,))
        r.cpu.mem_write(resultado, bytes([1 - exito]))
        r.simular(0x8031c1c0, exito)
        r.hasta(0x8006b750)
        assert r.reg(3) == 0 and r.cpu.mem_read(resultado, 1) == bytes([exito])
    print('22 casos de solicitud, espera y resultado del guardado en inst')


def tarea(r):
    objeto, gestor = 0x10002000, 0x10003000
    r.cpu.mem_write(objeto + 0x1b8, gestor.to_bytes(4, 'big'))
    for flags, exito, demora in product((0, 4, 0x20, 0x24), (0, 1), (0, 2)):
        r.cpu.mem_write(0x802f5d4c, flags.to_bytes(4, 'big'))
        r.iniciar(0x802f89f0, objeto)
        r.simular(0x80075ed0)
        for aviso in (0x80309360, 0x80309350, 0x80309340):
            r.simular(aviso, args=(gestor,))
        r.hasta(0x80307ce0)
        assert r.reg(3) == 0
        if not flags & 4:
            simular_hilo(r, 0x80307870, exito, demora)
        r.hasta(0x802f8a34)
        assert r.reg(3) == (1 if flags & 4 else exito)
        r.simular(0x80309370, args=(gestor,))
        r.simular(0x80309390, 0)
        r.simular(0x8006a940)
        r.simular(0x80309390, 1)
        r.simular(0x80075f20)
        r.simular(0x80029330, args=(1,))
        r.hasta(0x10000010)
    print('16 casos de la tarea de salida y espera del hilo')


def guardar(r):
    # Destino existente. Parar antes de tratar el banner o al salir por error.
    for fallo in ('ninguno', 'espacio', 'marca', 'crear', 'temporal', 'ruta', 'mover'):
        for exito in ((1,) if fallo == 'ninguno' else (0, 1)):
            r.iniciar(0x803078b0)
            r.simular(0x801c83b0)
            r.simular(0x800121f0, args=(1,))
            r.simular(0x8000e760, args=(0x80231d68, 1))
            r.hasta(0x8016c2f0)
            destino = r.reg(3)
            r.simular(0x8016c2f0)
            r.simular(0x8016c590)
            r.hasta(0x8016e030)
            if fallo == 'marca':
                r.cpu.mem_write(r.reg(5), (1).to_bytes(4, 'big'))
            r.simular(0x8016e030, -1 if fallo == 'espacio' else 0)
            if fallo not in ('espacio', 'marca'):
                r.simular(0x8016ae70, -1 if fallo == 'crear' else 0)
            if fallo not in ('espacio', 'marca', 'crear'):
                escribir(r, destino + 0x1c, int(fallo != 'temporal'))
                if fallo != 'temporal':
                    r.simular(0x8016da30, -1 if fallo == 'ruta' else 0)
                    if fallo != 'ruta':
                        r.simular(0x8016b930, -1 if fallo == 'mover' else 0, (destino + 0x1c,))
            if fallo != 'ninguno':
                escribir(r, destino, exito)
            r.hasta(0x80307b88 if exito else 0x80307cc4)
    print('13 casos de escritura temporal, traslado y recuperación directa')


def escribir(r, ruta, exito):
    buf = 0x80480000
    r.simular(0x80048fe0, buf, (0x14000,))
    r.simular(0x800043c4, buf, (buf, 0x80231d68, 0x10640))
    r.simular(0x80308230, exito, (ruta, buf, 0x14000))
    r.simular(0x80049050, args=(buf,))


def lectura_menu(r, dol):
    leer = dol_leer(dol)
    r.cpu.mem_write(0x8000e880, b''.join(leer(a).to_bytes(4, 'big')
                                        for a in range(0x8000e880, 0x8000e9a0, 4)))
    buf, global_ = 0x80480000, 0x80231d68
    # La suma sintética termina en 1 para detectar incluso la falta del último byte.
    datos = bytearray(0x14000)
    datos[:4] = datos[0x1063c:0x10640] = (0x16400001).to_bytes(4, 'big')
    r.cpu.mem_write(global_, bytes(datos[:2]))
    for n, cierre in product((-15, -12, -5, 0, 1, 2, 0x1063f, 0x10640, 0x13fff, 0x14000), (-1, 0)):
        r.cpu.mem_write(buf, bytes(len(datos)))
        r.cpu.mem_write(0x80424b9c, bytes(2))
        r.iniciar(0x80351000)
        r.simular(0x801c83b0)
        r.simular(0x80048fe0, buf, (len(datos),))
        r.hasta(0x80351ba0)
        preservados = [r.reg(i) for i in range(27, 32)]
        r.simular(0x801c83b8, r.reg(3), (0x8039dd00, buf, len(datos)))
        r.simular(0x80137970, args=(buf, len(datos)))
        r.simular(0x8016c2f0, args=(0x8039dd00, None, 1))
        r.simular(0x8016b200, n, (None, buf, len(datos)))
        if n > 0:
            r.cpu.mem_write(buf, bytes(datos[:n]))
        r.simular(0x8016c590, cierre)
        r.hasta(0x801c8404)
        assert r.reg(3) == int(n >= 0)
        for i, valor in enumerate(preservados, 27):
            r.reg(i, valor)
        r.simular(0x801c8404, r.reg(3))
        if n >= 2:
            r.hasta(0x8000e880)
            r.hasta(0x80351068, limite=40000)
            assert r.reg(3) == int(n >= 0x10640)
        if n >= 0x10640:
            r.hasta(0x800043c4)
            assert [r.reg(i) for i in (3, 4, 5)] == [global_, buf, 0x10640]
            continue
        if n >= 0:
            r.simular(0x800121f0, args=(0,))
        r.simular(0x80049050, args=(buf,))
        r.hasta(0x803511e0)
        assert r.reg(3) == 0
        assert r.cpu.mem_read(0x80424b9c, 1)[0] == int(n >= 0)
        r.iniciar(0x80310f8c, 0)
        r.hasta(0x80311038 if n == -12 else 0x80310fb8)
    print('20 lecturas del menú con longitudes, errores y cierres simulados')


def reparar_banner(r):
    ruta, original, copia = 0x8039dd10, 0x80480000, 0x804a0000
    casos = [('igual', None, None)]
    casos.extend(product(('distinto', 'ilegible'), (0, -12), (0, 1)))
    for estado, abrir, escrito in casos:
        # Retomar la carga tras copiar una partida válida. Ya hay un banner en memoria.
        r.iniciar(0x803510b8)
        r.reg(26, 1)
        r.reg(29, 0x80420878)
        r.cpu.mem_write(0x80424b94, bytes(10))
        r.simular(0x8000e750, original)
        r.simular(0x80048fe0, copia, (0xf0a0,))
        r.simular(0x80004714, copia, (copia, 0, 0xf0a0))
        r.simular(0x80351ba0, int(estado != 'ilegible'), (ruta, copia, 0xf0a0))
        if estado != 'ilegible':
            r.simular(0x801cc890, int(estado != 'igual'), (copia, original, 0xf0a0))
        r.simular(0x80049050, args=(copia,))
        if estado != 'igual':
            r.simular(0x8016c2f0, abrir, (ruta, None, 1))
            if abrir == 0:
                r.simular(0x8016c590)
                r.simular(0x8016aff0, args=(ruta,))
            r.simular(0x80351760, escrito)
        r.hasta(0x803511e0)
        ok = estado == 'igual' or escrito == 1
        assert r.reg(3) == int(ok)
        assert r.cpu.mem_read(0x80424b9d, 1)[0] == int(not ok)
        r.iniciar(0x80310f8c, r.reg(3))
        r.hasta(0x803111a8 if ok else 0x80310fb8)
    print('9 recorridos de comparación y reparación del banner')


def borrado_menu(r):
    partida, banner = 0x8039dd00, 0x8039dd10
    # Solo hay una apertura si falla la primera. El banner puede faltar o fallar al borrarlo.
    casos = [(-12, None, None, None)]
    for borrar in (0, -12):
        casos.append((0, -12, None, borrar))
        casos.extend((0, 0, resultado, borrar) for resultado in (0, -12))
    for abrir, abrir_banner, borrar_banner, borrar in casos:
        r.iniciar(0x80311034)
        r.simular(0x8016c2f0, abrir, (partida, None, 1))
        if abrir == 0:
            r.simular(0x8016c590)
            r.simular(0x8016c2f0, abrir_banner, (banner, None, 1))
            if abrir_banner == 0:
                r.simular(0x8016c590)
                r.simular(0x8016aff0, borrar_banner, (banner,))
            r.simular(0x8016aff0, borrar, (partida,))
        r.hasta(0x80311038)
        assert r.reg(3) == int(abrir == 0 and borrar == 0)
    print('7 casos de apertura y borrado simulado tras el diálogo del menú')


def guardar_resultados(memoria, sondeos=2):
    """Prueba cuántos sondeos ven el hilo activo antes del retorno de la petición (0, 1 o 2)."""
    assert sondeos in (0, 1, 2)
    assert len(memoria) == 0x1800000 and memoria[:6] == b'SUPE01'
    r = Rama()
    buf, icono = 0x90100000, 0x90120000
    r.cpu.mem_map(buf, 0x30000)

    def leer(p, n=4):
        return int.from_bytes(r.cpu.mem_read(p, n), 'big')

    # Los registros se intercambian conservando la RAM común. Cada hilo tiene su pila.
    def contexto():
        return r.cpu.context_save(), r.pc

    def volver(ctx):
        r.cpu.context_restore(ctx[0])
        r.pc = ctx[1]

    def escribir_temporal(nombre, tam, escritos):
        r.simular(0x80048fe0, buf, (tam,))
        r.hasta(0x80137970, 800000)  # Dejar que el DOL copie el bloque antes de vaciar la caché.
        r.simular(0x80137970, args=(buf, tam))
        r.simular(0x8016c2f0, args=(nombre, None, 2))
        r.simular(0x8016b2f0, escritos, (None, buf, tam))
        datos = bytes(r.cpu.mem_read(buf, escritos))
        r.simular(0x8016c590)
        r.simular(0x80049050, args=(buf,))
        r.simular(0x8016da30)
        r.simular(0x8016b930, args=(nombre,))
        return datos

    for cantidad, espacio in product((0x14000, 0x10640), (False, True)):
        r.cpu.mem_write(0x80000000, memoria)
        objeto = leer(leer(0x802f5d9c))
        rel, bss = leer(objeto + 12), leer(objeto + 16)
        assert leer(rel) == 4 and leer(0x800030c8) == rel
        base = (leer(leer(rel + 16) + 8) & ~1) - 0x802f8900
        escena = leer(bss + 0x14)
        tarea = leer(escena + 0x1c8)
        assert leer(tarea + 0x1bc) == 22 and leer(leer(tarea + 0x1d4) + 0xe8, 1) == 1
        r.cpu.mem_write(bss + 0x4580, b'\xff')  # Detectar también una escritura de cero.
        r.reg(2, 0x802fe900)
        r.reg(13, 0x802fd440)

        # El tablero espera el arranque del escritor. Simular la creación y una sincronización vertical.
        assert leer(0x80231d6c) == 0 and not leer(0x802f5d4c) & 4, 'Se requiere Isla con guardado habilitado'
        r.iniciar(base + 0x803b84ac)
        r.reg(29, escena)
        r.hasta(0x8013fd60)
        hilo = r.reg(3)
        pila = r.reg(6)
        assert pila == bss + 0x4580 == hilo + 0x4318
        r.simular(0x8013fd60, 1, (hilo, base + 0x8035f150, 0, pila, 0x4000, 30, 1))
        r.simular(0x801403f0, 1, (hilo,))
        assert leer(0x802f5e8a, 1) == 0
        r.simular(0x80147860)
        solicitante = contexto()
        r.iniciar(base + 0x8035f150, 0)
        r.reg(1, pila - 16)  # Dejar espacio al enlace del hilo.
        r.hasta(0x8016c2f0, 200000)
        if sondeos:
            escritor = contexto()
            volver(solicitante)
            r.hasta(base + 0x8035f664)  # Vio el arranque. Falta consultar si ya terminó.
            if sondeos == 2:
                r.hasta(base + 0x803b84c4)
                assert r.reg(3) == 0
                if leer(0x802f5e74, 2) == 0 and leer(escena + 0x1c0, 1):
                    r.simular(leer(leer(escena) + 0x10), args=(escena,))
                r.simular(0x8006a940)
            solicitante = contexto()
            volver(escritor)
        assert leer(0x802f5e8a, 1) == 1
        ruta = r.reg(3)
        r.simular(0x8016c2f0, args=(ruta, None, 1))
        r.simular(0x8016c590)
        r.simular(0x8016e030, args=(5, 1, None))
        r.simular(0x8016ae70, args=(ruta + 0x1c, 0x3f, 0))
        datos = escribir_temporal(ruta + 0x1c, 0x14000, cantidad)
        assert datos[:0x10640] == r.cpu.mem_read(0x80231d68, 0x10640)
        suma = sum(x for x, in iter_unpack('>I', datos[:0x10638])) & 0xffffffff
        assert suma == leer(0x80231d68 + 0x1063c)
        # El banner falta. Simular por separado el espacio para crearlo.
        for _ in range(3):
            r.simular(0x8016c2f0, -12, (ruta + 0x10, None, 1))
        r.hasta(0x8016e030)
        if not espacio:
            r.cpu.mem_write(r.reg(5), (1).to_bytes(4, 'big'))
        r.simular(0x8016e030, args=(4, 1, None))
        if espacio:
            r.simular(0x8000e750, icono)
            r.simular(0x8016ae70, args=(ruta + 0x30, 0x3f, 0))
            escribir_temporal(ruta + 0x30, 0xf0a0, 0xf0a0)
        r.hasta(base + 0x8035f170)
        assert leer(0x802f5e8a, 1) == 1 and leer(bss + 0x4580, 1) == int(espacio)
        r.hasta(0x10000010)
        assert leer(0x802f5e8a, 1) == 0
        volver(solicitante)
        if sondeos == 0:
            # Si nunca vio el byte en uno, repite la espera inicial pese al resultado en BSS.
            for _ in range(4):
                r.simular(0x80147860)
                assert r.pc == base + 0x8035f630
        else:
            if sondeos == 1:
                r.hasta(base + 0x803b84c4)
                assert r.reg(3) == int(espacio)
            r.hasta(base + 0x803b8510)
        yield datos, leer(bss + 0x4580, 1)


def recargar_resultados(r, memoria, archivos):
    # Conservar el DOL de la captura y ejecutar el lector de menu.rel en lugar del tablero.
    r.cpu.mem_write(0x80000000, memoria[:BASE - 0x80000000])
    r.reg(2, 0x802fe900)
    r.reg(13, 0x802fd440)
    buf, guardado = 0x90100000, 0x80231d68
    r.cpu.mem_map(buf, 0x20000)
    filas = range(0x80389c88, 0x80389c88 + 28 * 20, 20)
    isla, = (int.from_bytes(r.cpu.mem_read(p, 4), 'big') for p in filas
             if r.cpu.mem_read(p + 4, 4) == bytes(4))
    for (datos, _), alterar in product(archivos, (False, True)):
        bloque = bytearray(datos)
        cuenta = int.from_bytes(bloque[0x10520:0x10522], 'big')
        previa = (cuenta + 2) % 1000  # Distinta tanto de la original como de la alterada.
        r.cpu.mem_write(guardado + 0x10520, previa.to_bytes(2, 'big'))
        anterior = r.cpu.mem_read(guardado, 0x10640)
        if alterar:
            bloque[0x10521] ^= 1  # La suma deja de coincidir.
        r.cpu.mem_write(buf, bytes(bloque).ljust(0x14000, b'\0'))
        r.iniciar(0x80351000)
        r.simular(0x80048fe0, buf, (0x14000,))
        r.simular(0x80351ba0, 1, (0x8039dd00, buf, 0x14000))
        r.hasta(0x803510a4, 800000)
        assert r.reg(26) == int(not alterar)
        assert r.cpu.mem_read(guardado, 0x10640) == (anterior if alterar else datos[:0x10640])
        r.iniciar(0x802ff190, isla)
        r.hasta(0x10000010)
        assert r.reg(3) == (previa if alterar else cuenta)
    print('4 recargas del menú y 4 rechazos por suma incorrecta')


def escritura_nand(r, pc):
    for longitud, cierre in product((-1, 0, 1, 0x14000), (-1, 0)):
        r.iniciar(pc, 0x80460000, 0x80480000, 0x14000)
        r.simular(0x801c83b8, 0x80460000)  # El prólogo conserva el primer argumento.
        r.simular(0x80137970)
        r.simular(0x8016c2f0, args=(0x80460000, None, 2))
        r.simular(0x8016b2f0, longitud, (None, 0x80480000, 0x14000))
        r.simular(0x8016c590, cierre)
        r.hasta(0x801c8404)
        assert r.reg(3) == int(longitud >= 0)
    print(f'8 casos de NANDWrite y NANDClose en {pc:#x}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('rel', type=Path, help='carpeta con openmess.rel, mr001.rel y menu.rel')
    parser.add_argument('--dol', type=Path, help='main.dol propio para comprobar la carga, HOME y los modos de inst')
    parser.add_argument('--inst', action='store_true', help='comprobar también el guardado en inst.rel')
    parser.add_argument('--resultados', type=Path, help='MEM1 propia del tablero en estado 22 para probar el hilo de guardado')
    args = parser.parse_args()
    if args.resultados:
        memoria = args.resultados.read_bytes()
        referencia = list(guardar_resultados(memoria))
        for sondeos in (0, 1):
            resultados = list(guardar_resultados(memoria, sondeos))
            assert resultados == referencia
        print('12 casos de solicitud y escritura con tres órdenes de ejecución')
        recargar_resultados(Rama(args.rel / 'menu.rel'), memoria, referencia)
    if args.inst:
        inst = Rama(args.rel / 'inst.rel')
        salida_instrucciones(inst)
        if args.dol:
            modo_resultados(inst, args.dol)
        instrucciones(inst)
        escritura_nand(inst, 0x8031cb40)
    if args.dol:
        salir_por_home(args.dol)
    for nombre, pc in [('openmess', 0x80308230), ('mr001', 0x8035fb10), ('menu', 0x80351c60)]:
        rama = Rama(args.rel / (nombre + '.rel'))
        if nombre == 'openmess':
            tarea(rama)
            guardar(rama)
        elif nombre == 'mr001':
            salir_del_tablero(rama)
        elif nombre == 'menu' and args.dol:
            lectura_menu(rama, args.dol)
            reparar_banner(rama)
            borrado_menu(rama)
        escritura_nand(rama, pc)
