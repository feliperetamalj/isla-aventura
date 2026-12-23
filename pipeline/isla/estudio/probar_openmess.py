"""SUPE01. Pruebas aisladas de la salida por pausa con REL propios y NAND simulada."""
import argparse
from itertools import product
from pathlib import Path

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

    def hasta(self, destino):
        def parar(cpu, *_):
            cpu.emu_stop()

        gancho = self.cpu.hook_add(UC_HOOK_CODE, parar, None, destino, destino)
        try:
            self.cpu.emu_start(self.pc, 0x10000010, count=500)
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
            r.simular(0x8013fd60, 1, (None, 0x80307870, 0, None, 0x4000))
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
    parser.add_argument('--dol', type=Path, help='main.dol propio para comprobar la salida por HOME')
    args = parser.parse_args()
    if args.dol:
        salir_por_home(args.dol)
    for nombre, pc in [('openmess', 0x80308230), ('mr001', 0x8035fb10), ('menu', 0x80351c60)]:
        rama = Rama(args.rel / (nombre + '.rel'))
        if nombre == 'openmess':
            tarea(rama)
            guardar(rama)
        elif nombre == 'mr001':
            salir_del_tablero(rama)
        escritura_nand(rama, pc)
