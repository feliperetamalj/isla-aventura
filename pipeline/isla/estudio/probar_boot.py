"""Aviso y sondeo de mandos de SUPE01 en PowerPC, con espera y botones simulados."""
from pathlib import Path
from struct import pack

from unicorn import UC_HOOK_CODE
from unicorn.ppc_const import UC_PPC_REG_LR, UC_PPC_REG_PC

from firmas_dsy import dol_leer
from probar_openmess import Rama
from reldis import load


def preparar(raiz, modulo):
    r = Rama(raiz / f'x/rel/{modulo}.rel')
    leer = dol_leer(raiz / 'disc/sys/main.dol')
    for inicio, fin in [(0x80066cd0, 0x80066cdc), (0x800699d0, 0x80069a3c),
                        (0x80071fe0, 0x8007201c), (0x802f6c80, 0x802f6c88),
                        (0x8006b710, 0x8006b730), (0x80067390, 0x80067398),
                        (0x801c83b4, 0x801c83d0), (0x801c8400, 0x801c841c)]:
        r.cpu.mem_write(inicio, b''.join(pack('>I', leer(p)) for p in range(inicio, fin, 4)))
    r.reg(2, 0x802fe900)
    r.reg(13, 0x802fd440)
    r.cpu.mem_write(0x802f5ed0, pack('>I', 60))
    tarea, vector = 0x10001000, 0x10002000
    pads = [0x10003000 + i * 0x100 for i in range(4)]
    r.cpu.mem_write(0x80246d04, pack('>II', vector, 4))
    r.cpu.mem_write(vector, pack('>4I', *pads))
    return r, tarea, pads


def probar(raiz):
    r, tarea, pads = preparar(raiz, 'boot')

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


def probar_directo(raiz):
    r, tarea, pads = preparar(raiz, 'boot')
    rel = load(raiz / 'x/rel/boot.rel')
    assert rel['mid'] == 1 and rel['secs'][6][2] == 4

    def leer(p):
        return int.from_bytes(r.cpu.mem_read(p, 4), 'big')

    # Constructor original con asignador, planificador e interfaz simulados.
    r.cpu.mem_write(tarea + 0x1b8, b'\xff')
    r.iniciar(0x802f8ac0)
    r.simular(0x801c79a4, tarea, (0x1c0,))
    r.simular(0x80069af0, tarea, (tarea, 0x4000, 0x10000, 0, 1))
    r.simular(0x801c79a4, 0x10004000, (0x114,))
    r.simular(0x8003f8f0, 0x10004000)
    r.simular(0x80066dd0, args=(0,))
    r.simular(0x80072020, args=(1,))
    r.simular(0x8006a800, args=(0,))
    r.simular(0x8003e000, args=(0, 0))
    r.hasta(0x10000010)
    assert leer(rel['secaddr'](6)) == tarea
    assert leer(tarea) == rel['secaddr'](5) + 0x88
    entrada = leer(leer(tarea) + 12)
    assert entrada == rel['secaddr'](1)
    assert r.cpu.mem_read(tarea + 0x1b8, 1)[0] == 0

    def esperar(cpu, *_):
        nonlocal esperas
        esperas += 1
        if esperas == marcar:
            cpu.mem_write(tarea + 0x1b8, b'\x01')
        cpu.reg_write(UC_PPC_REG_PC, cpu.reg_read(UC_PPC_REG_LR))

    r.cpu.hook_add(UC_HOOK_CODE, esperar, begin=0x8006a940, end=0x8006a940)
    for hz in (50, 60):
        for marcar in (0, 1, hz, hz + 1):
            esperas = 0
            r.cpu.mem_write(0x802f5ed0, pack('>I', hz))
            r.cpu.mem_write(0x802f5e84, pack('>I', 0x123))
            r.cpu.mem_write(tarea + 0x1b8, bytes([int(marcar == 0)]))
            r.iniciar(entrada, tarea)
            r.simular(0x80075f70, args=(1,))
            r.hasta(0x80075f20, limite=50000)
            assert esperas == max(hz, marcar) and leer(0x802f5e84) == 0x10000123
            r.simular(0x80075f20, args=(1,))
            r.simular(0x8003e000, args=(1, 1))
            r.simular(0x80029330, args=(1,))
            r.hasta(0x10000010)
            assert all(leer(p) == leer(p + 4) == 0 for p in pads)
    print('8 salidas de boot por marca de tarea a 50 y 60 Hz, sin botones')


def probar_menu(raiz):
    r, objeto, pads = preparar(raiz, 'menu')

    def sondear(mascara):
        for i, pad in enumerate(pads):
            r.cpu.mem_write(pad + 0x98, pack('>i', 0 if mascara & (1 << i) else -1))
        r.iniciar(0x8033d460, objeto)
        r.hasta(0x8033d520)  # Antes del dibujo de los cuatro iconos.
        return r.cpu.mem_read(objeto + 8, 1)[0]

    for mascara in range(16):
        r.cpu.mem_write(objeto + 12, bytes(16))
        assert sondear(mascara) == mascara
        r.iniciar(0x8033d6b0, objeto)
        r.hasta(0x10000010)
        assert r.reg(3) == next((i for i in range(4) if not mascara & (1 << i)), 4)

    # Al perder los tres últimos canales el menú conserva sus bits medio segundo.
    assert sondear(15) == 15
    for _ in range(30):
        assert sondear(1) == 15
    assert sondear(1) == 1
    print('16 máscaras de conexión del menú y 30 sondeos de margen a 60 Hz')


if __name__ == '__main__':
    probar(Path.home() / 'WiiPartyRE')
    probar_directo(Path.home() / 'WiiPartyRE')
    probar_menu(Path.home() / 'WiiPartyRE')
