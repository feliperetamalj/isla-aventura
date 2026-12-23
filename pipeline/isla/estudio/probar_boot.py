"""Espera del aviso de SUPE01. Inyecta flancos después de KPAD, a 60 Hz."""
from pathlib import Path
from struct import pack

from unicorn import UC_HOOK_CODE
from unicorn.ppc_const import UC_PPC_REG_LR, UC_PPC_REG_PC

from firmas_dsy import dol_leer
from probar_openmess import Rama


def probar(raiz):
    r = Rama(raiz / 'x/rel/boot.rel')
    leer = dol_leer(raiz / 'disc/sys/main.dol')
    for inicio, fin in [(0x80066cd0, 0x80066cdc), (0x800699d0, 0x80069a3c),
                        (0x80071fe0, 0x8007201c), (0x802f6c80, 0x802f6c88),
                        (0x8006b710, 0x8006b730)]:
        r.cpu.mem_write(inicio, b''.join(pack('>I', leer(p)) for p in range(inicio, fin, 4)))
    r.reg(2, 0x802fe900)
    r.reg(13, 0x802fd440)
    r.cpu.mem_write(0x802f5ed0, pack('>I', 60))
    tarea, vector = 0x10001000, 0x10002000
    pads = [0x10003000 + i * 0x100 for i in range(4)]
    r.cpu.mem_write(0x80246d04, pack('>II', vector, 4))
    r.cpu.mem_write(vector, pack('>4I', *pads))

    def esperar(cpu, *_):
        nonlocal esperas
        esperas += 1
        cpu.mem_write(pads[canal] + 4, pack('>I', 0x800 if esperas == pulso else 0))
        cpu.reg_write(UC_PPC_REG_PC, cpu.reg_read(UC_PPC_REG_LR))

    r.cpu.hook_add(UC_HOOK_CODE, esperar, begin=0x8006a940, end=0x8006a940)
    for canal in range(4):
        for pulso, esperado in [(10, 60), (90, 90), (None, 1200)]:
            esperas = 0
            r.cpu.mem_write(tarea + 0x1b8, b'\0')
            for pad in pads:
                r.cpu.mem_write(pad, pack('>II', 0x800, 0))
            r.iniciar(0x802f890c)
            r.reg(26, tarea)
            r.reg(29, 0x802f8d40)
            r.hasta(0x802f89ec, limite=500000)
            assert esperas == esperado, (canal, pulso, esperas)
            assert r.cpu.mem_read(tarea + 0x1b8, 1)[0] == int(pulso is not None)
    print('12 casos de boot, 4 canales con flanco temprano, tardío o solo A sostenido')


if __name__ == '__main__':
    probar(Path.home() / 'WiiPartyRE')
