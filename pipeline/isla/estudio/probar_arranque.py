"""Comprueba el traspaso menu → mr001 en una copia de RAM de SUPE01, con Unicorn 2.1.4."""
import argparse
from pathlib import Path
from subprocess import check_output

from unicorn import Uc, UC_ARCH_PPC, UC_MODE_BIG_ENDIAN, UC_MODE_PPC32, UC_HOOK_CODE
from unicorn.ppc_const import UC_PPC_REG_0, UC_PPC_REG_LR, UC_PPC_REG_MSR, UC_PPC_REG_PC


def probar(carpeta):
    u = Uc(UC_ARCH_PPC, UC_MODE_PPC32 | UC_MODE_BIG_ENDIAN)
    for direccion, archivo in [(0x80000000, 'mem1.bin'), (0x90000000, 'mem2-90000000.bin')]:
        datos = (carpeta / archivo).read_bytes()
        u.mem_map(direccion, len(datos))
        u.mem_write(direccion, datos)
    u.mem_map(0x10000000, 0x20000)
    u.reg_write(UC_PPC_REG_MSR, 0x2000)

    def leer(p, n=4):
        return int.from_bytes(u.mem_read(p, n), 'big')

    def reg(i, valor):
        u.reg_write(UC_PPC_REG_0 + i, valor)

    rel = leer(leer(leer(0x802f5d9c)) + 12)
    assert rel == leer(0x800030c8) and leer(rel) == 3, 'Se requiere menu.rel enlazado'
    secciones = leer(rel + 16)
    base = (leer(secciones + 8) & ~1) - 0x802f8900
    bss = leer(secciones + 48)
    assert leer(bss + 0x40) == 0x80231b18
    assert leer(0x802424d0) == 0 and leer(0x802424d4) == 1 and leer(0x80246fac, 2) == 100
    fin, temporal = 0x10000010, 0x10000020

    def llamar(pc, *args):
        reg(1, 0x1000f000)
        reg(2, 0x802fe900)
        reg(13, 0x802fd440)
        for i, valor in enumerate(args, 3):
            reg(i, valor)
        u.reg_write(UC_PPC_REG_LR, fin)
        u.emu_start(pc, fin, count=500000)
        assert u.reg_read(UC_PPC_REG_PC) == fin, hex(u.reg_read(UC_PPC_REG_PC))
        return u.reg_read(UC_PPC_REG_0 + 3)

    def menu(pc, *args):
        return llamar(base + pc, *args)

    # Solo en la copia de la captura, simular la NAND ya leída. La enumeración es del DOL.
    datos = check_output(['node', '--input-type=module', '-e', """
        import { baseMiis } from './web/app/isla/shell/miis.js';
        import { miiToJSON, randomMii, seededRng } from './web/app/mii/charData.js';
        const personas = [13, 17].map(n => ({ humano: true, mii: miiToJSON(randomMii({ rng: seededRng(n) })) }));
        process.stdout.write(baseMiis(personas).bytes.subarray(0, 0x1f1e0));
    """], cwd=Path(__file__).resolve().parents[3])
    rfl = leer(0x802f5f00)
    db = leer(rfl + 16)
    assert leer(db) == 0x524e4f44
    u.mem_write(db, datos)
    u.mem_write(rfl + 0x1b28, bytes([leer(rfl + 0x1b28, 1) & ~3]))
    u.mem_write(0x802f5e9c, bytes(4))
    for i, valor in [(1, 0x1000f000), (2, 0x802fe900), (13, 0x802fd440), (29, 0x80246eb0)]:
        reg(i, valor)
    u.emu_start(0x8006be30, 0x8006be64, count=1500000)
    assert u.reg_read(UC_PPC_REG_PC) == 0x8006be64
    assert leer(0x802f5e9c) == 2 and [leer(0x80246eb0 + i * 2, 2) for i in range(2)] == [0, 1]
    humanos = [1, 0x10000, 0, 0x10001]

    # Sustituir solo asignación, liberación, reloj, sonido y fundido.
    def servicio(cpu, pc, size, data):
        nonlocal heap
        if pc == 0x801c79a4:
            n = u.reg_read(UC_PPC_REG_0 + 3)
            reg(3, heap)
            heap += (n + 31) & ~31
            assert heap <= 0x10020000
        elif pc == 0x80140b40:
            reg(3, 1)
            reg(4, 2)
        elif pc in (0x8001a2c0, 0x80076140):
            reg(3, 1)
        u.reg_write(UC_PPC_REG_PC, u.reg_read(UC_PPC_REG_LR))

    for pc in (0x801c79a4, 0x801c7a8c, 0x80140b40, 0x8001a0f0, 0x80075f20,
               0x8001a2c0, 0x80076140):
        u.hook_add(UC_HOOK_CODE, servicio, begin=pc, end=pc)

    for h in range(1, 5):
        for nivel in range(5):
            heap = 0x10010000
            # Evitar que un caso anterior deje los valores esperados.
            for campo in (0x80231d74, 0x80235d94, 0x8024238c, 0x80231d78, 0x802f5d50):
                u.mem_write(campo, b'\xff')
            for i in range(4):
                u.mem_write(0x80231984 + i * 0x30, b'\xff' * 24)
            llamar(0x80007520, 0)
            llamar(0x80007540, llamar(0x8000e1f0, 0))
            menu(0x802fe550, 0)
            menu(0x802fd810, 4)
            menu(0x802fd830, h)
            menu(0x802fd8b0, h)
            for i in range(h):
                mii = humanos[i]
                assert llamar(0x8006c680, mii, temporal)
                llamar(0x800100d0, i, mii, temporal)
            llamar(0x80007700, nivel)
            if h < 4:
                menu(0x802feba0, nivel)
            menu(0x802fe0c0)
            assert leer(0x802f5d4c) & 0xe01 == 0x801
            menu(0x802f8a40)
            assert leer(0x802424d4) == 2 and leer(0x802f5d4c) & 0xe01 == 0x800
            bloque = leer(leer(0x802424d8) + 4 * leer(0x802424dc))
            assert u.mem_read(bloque, 5) == b'\x04menu'
            assert u.mem_read(bloque + 12, 6) == b'\x05mr001'
            llamar(0x80029330, 1)
            assert leer(0x802424d4) == 1
            assert leer(0x80231d6c) == 0 and leer(0x80231d70) == 2
            assert leer(0x80231d74, 1) == leer(0x80235d94, 1) == 4
            assert leer(0x8024238c, 1) == h
            assert leer(0x80231d78, 1) == leer(0x802f5d50, 1) == nivel
            ids = set()
            for i in range(4):
                p = 0x80231980 + i * 0x30
                assert leer(p) == leer(p + 4) == i and leer(p + 12, 1) == int(i >= h)
                mii = leer(p + 16)
                assert (mii == humanos[i] if i < h else mii >> 16 == 2)
                assert llamar(0x8006c680, mii, temporal) and leer(temporal, 8) == leer(p + 20, 8)
                if mii < 2:
                    assert leer(p + 20, 8) == leer(db + 4 + 74 * mii + 24, 8)
                ids.add(mii)
            assert len(ids) == 4
    print('20 traspasos hasta Push(mr001), con 1–4 humanos (Mii del sitio e invitados) y niveles 0–4')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('captura', type=Path)
    probar(parser.parse_args().captura)
