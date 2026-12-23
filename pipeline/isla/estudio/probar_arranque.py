"""Comprueba el traspaso menu → mr001 en una copia de RAM de SUPE01, con Unicorn 2.1.4."""
import argparse
from pathlib import Path
from struct import pack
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

    def llamar(pc, *args, hasta=fin, pila=0x1000f000):
        reg(1, pila)
        reg(2, 0x802fe900)
        reg(13, 0x802fd440)
        for i, valor in enumerate(args, 3):
            reg(i, valor)
        u.reg_write(UC_PPC_REG_LR, fin)
        u.emu_start(pc, hasta, count=500000)
        assert u.reg_read(UC_PPC_REG_PC) == hasta, hex(u.reg_read(UC_PPC_REG_PC))
        return u.reg_read(UC_PPC_REG_0 + 3)

    def menu(pc, *args):
        return llamar(base + pc, *args)

    # Solo en la copia de la captura, simular la NAND ya leída. La enumeración es del DOL.
    datos = check_output(['node', '--input-type=module', '-e', """
        import { CABECERA, REGISTRO, CRC_EN, crc16 } from './web/app/isla/shell/miis.js';
        import { baseDePrueba } from './pipeline/isla/estudio/miis_prueba.mjs';
        const { bytes } = baseDePrueba(2);
        const inicio = i => CABECERA + REGISTRO * i;
        process.stdout.write(bytes.slice(0, CRC_EN + 2));
        // Una segunda base con huecos distingue la ranura RFL del índice del juego.
        for (const [de, a] of [[0, 5], [1, 99]]) {
            bytes.copyWithin(inicio(a), inicio(de), inicio(de + 1));
            bytes.fill(0, inicio(de), inicio(de + 1));
        }
        new DataView(bytes.buffer).setUint16(CRC_EN, crc16(bytes, CRC_EN));
        process.stdout.write(bytes.subarray(0, CRC_EN + 2));
    """], cwd=Path(__file__).resolve().parents[3])
    rfl = leer(0x802f5f00)
    db = leer(rfl + 16)
    assert leer(db) == 0x524e4f44
    assert len(datos) == 2 * 0x1f1e0
    identidades = [datos[p:p + 8] for p in (4 + 24, 4 + 74 + 24)]
    assert identidades[0] != identidades[1]
    for inicio, ranuras in [(0, [0, 1]), (0x1f1e0, [5, 99])]:
        u.mem_write(db, datos[inicio:inicio + 0x1f1e0])
        u.mem_write(rfl + 0x1b28, bytes([leer(rfl + 0x1b28, 1) & ~3]))
        u.mem_write(0x802f5e9c, bytes(4))
        for i, valor in [(1, 0x1000f000), (2, 0x802fe900), (13, 0x802fd440), (29, 0x80246eb0)]:
            reg(i, valor)
        u.emu_start(0x8006be30, 0x8006be64, count=1500000)
        assert u.reg_read(UC_PPC_REG_PC) == 0x8006be64
        assert leer(0x802f5e9c) == 2 and [leer(0x80246eb0 + i * 2, 2) for i in range(2)] == ranuras
        for k, identidad in enumerate(identidades):
            assert llamar(0x8006c680, k, temporal)
            assert u.mem_read(temporal, 8) == identidad
    invitados = set()
    for i in range(6):
        assert llamar(0x8006c680, 0x10000 + i, temporal)
        invitados.add(leer(temporal, 8))
    assert len(invitados) == 6
    for invalido in (2, 5, 99, 0x10006):
        assert not llamar(0x8006c680, invalido, temporal)
    print('Dos bases RFL, seis invitados y cuatro índices inválidos comprobados')
    humanos = [1, 0x10000, 0, 0x10001]

    # Objeto de carga mínimo, con las tablas virtuales enlazadas de menu.rel.
    tarea = 0x10000100
    for offset, tabla in [(0, 0x8038f258), (0x1c0, 0x8038f274)]:
        u.mem_write(tarea + offset, (base + tabla).to_bytes(4, 'big'))
    despacho = leer(leer(tarea) + 12)
    entrada = leer(leer(tarea) + 0x32c)
    assert despacho == base + 0x80303890 and entrada == base + 0x8030e5c0
    assert [leer(base + 0x8038b860 + 4*i) for i in range(3)] == [3, 4, 5]

    # Simular plataforma, interfaz y resultados de E/S. Conservar las ramas del menú.
    eventos = []
    perfil = 'existente'
    resultado = bss + 0x4434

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
        elif pc == base + 0x80351000:
            assert leer(tarea + 0x37c) == 2 and leer(0x802f5458, 1) == 0
            eventos.append('lectura')
            error = 0 if perfil == 'existente' else (-5 if perfil == 'error' else -12)
            u.mem_write(resultado, error.to_bytes(4, 'big', signed=True))
            reg(3, int(error == 0))
        elif pc == 0x8016e030:
            assert leer(resultado) == 0xfffffff4
            reg(3, 0)  # Hay espacio para crear el perfil.
        elif pc == base + 0x80351630:
            assert u.reg_read(UC_PPC_REG_0 + 3) == 0 and not leer(0x802f5d4c) & 4
            eventos.append('alta')
            reg(3, int(perfil == 'nuevo'))
        elif pc == base + 0x80311054:
            # Propuesta para alta confirmada. Con error se detiene la prueba antes del aviso.
            if u.reg_read(UC_PPC_REG_0 + 3) == 1 and perfil == 'nuevo':
                u.reg_write(UC_PPC_REG_PC, base + 0x803111a8)
            else:
                u.emu_stop()
            return
        elif pc == base + 0x80310fb8:
            u.emu_stop()  # Cortar antes del diálogo que puede conducir a Save_DeleteAll.
            return
        elif pc == 0x800315f0:
            assert [u.reg_read(UC_PPC_REG_0 + i) for i in (3, 4, 5)] == [0, 0, 2]
            eventos.append('titulo')
        elif pc in (0x8001a2c0, 0x80076140):
            reg(3, 1)
        u.reg_write(UC_PPC_REG_PC, u.reg_read(UC_PPC_REG_LR))

    for pc in (0x801c79a4, 0x801c7a8c, 0x80140b40, 0x8001a0f0, 0x80075f20,
               0x8001a2c0, 0x80076140, 0x80075ed0, 0x8003e000, 0x8006a8f0,
               base + 0x80304570, base + 0x80351000, 0x800315f0, 0x8016e030,
               base + 0x80351630, base + 0x80311054, base + 0x80310fb8):
        u.hook_add(UC_HOOK_CODE, servicio, begin=pc, end=pc)

    # Aviso de alta en su propia tarea. Conservar el despacho, la espera y la salida.
    aviso, animaciones, animacion = 0x10000600, 0x10000b00, 0x10000c00
    tabla = leer(secciones + 40) + 0x2798
    assert leer(tabla + 0x328) == base + 0x8030f150
    assert leer(tabla + 0x32c) == base + 0x8030f270
    u.mem_write(aviso, pack('>I', tabla))
    u.mem_write(aviso + 0x1c0, pack('>I', tabla + 0x1c))
    u.mem_write(aviso + 0x348, pack('>II', aviso + 0x344, animaciones))
    u.mem_write(animaciones + 0x14, pack('>I', animacion))
    u.mem_write(animacion + 0x28, pack('>fff', 1, 0, 1))

    def elegir(cpu, pc, size, data):
        nonlocal esperas
        assert leer(aviso + 0x37c) == 2
        if pc == base + 0x8030f150:
            assert u.reg_read(UC_PPC_REG_LR) == base + 0x803039cc
            assert u.reg_read(UC_PPC_REG_0 + 3) == aviso
        else:
            assert u.reg_read(UC_PPC_REG_LR) == base + 0x8030f170
            esperas += 1
            u.reg_write(UC_PPC_REG_PC, u.reg_read(UC_PPC_REG_LR))
        if esperas == demora:
            u.mem_write(aviso + 0x33c, bytes(4))

    ganchos = [u.hook_add(UC_HOOK_CODE, fn, begin=pc, end=pc) for pc, fn in (
        (base + 0x80304dd0, servicio), (base + 0x80305070, servicio),
        (base + 0x8030f150, elegir), (0x8006a940, elegir))]
    for demora in (3, 0):
        esperas = 0
        u.mem_write(aviso + 0x33c, b'\xff' * 4)
        llamar(leer(tabla + 12), aviso)
        assert esperas == demora and leer(aviso + 0x37c) == 4
    for gancho in ganchos:
        u.hook_del(gancho)
    print('Aviso de alta con elección 0 tras tres esperas y al entrar en la virtual')

    # Control sin intervención: pide el título. En reentrada ya no lee la cuenta.
    u.mem_write(0x802f5458, b'\x01')
    llamar(despacho, tarea)
    llamar(despacho, tarea)
    assert eventos == ['lectura', 'titulo', 'titulo']
    for perfil, corte in [('error', 0x80310fb8), ('alta fallida', 0x80311054)]:
        eventos.clear()
        u.mem_write(0x802f5458, b'\x01')
        llamar(despacho, tarea, hasta=base + corte)
        assert leer(tarea + 0x37c) == 2
        assert eventos == (['lectura'] if perfil == 'error' else ['lectura', 'alta'])
    u.ctl_flush_tb()  # Unicorn conserva en caché el final de la ejecución anterior.
    for h in range(1, 5):
        for nivel in range(5):
            heap = 0x10010000
            # Evitar que un caso anterior deje los valores esperados.
            for campo in (0x80231d74, 0x80235d94, 0x8024238c, 0x80231d78, 0x802f5d50):
                u.mem_write(campo, b'\xff')
            for i in range(4):
                u.mem_write(0x80231984 + i * 0x30, b'\xff' * 24)
            eventos.clear()
            perfil = 'nuevo' if nivel == 0 else 'existente'
            esperados = ['lectura', 'alta'] if perfil == 'nuevo' else ['lectura']
            u.mem_write(0x802f5458, b'\x01')
            assert llamar(despacho, tarea, hasta=entrada, pila=0x1000ff00) == tarea
            assert u.reg_read(UC_PPC_REG_LR) == base + 0x80303a58
            assert leer(tarea + 0x37c) == 3 and eventos == esperados
            for i in range(4):
                p = 0x80231980 + i * 0x30
                assert leer(p + 16) == 0x20000 + i and leer(p + 20, 8) == 0xffffffffffffffff
            suspendida = u.context_save()
            # Perfil sintético con los desbloqueos mínimos para la selección.
            u.mem_write(0x802421ee, bytes([max(0, nivel - 2)]))
            u.mem_write(0x8024220d, bytes(2))
            assert nivel < leer(base + 0x8038b860 + 4 * llamar(0x8000db70))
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
                if nivel >= 3:
                    llamar(0x8000db90 if nivel == 3 else 0x8000dbd0, 3)
                menu(0x802feba0, nivel)
            menu(0x802fe0c0)
            # Retornar al llamador de la virtual sin encolar la pantalla 2.
            u.context_restore(suspendida)
            u.emu_start(u.reg_read(UC_PPC_REG_LR), fin, count=5000)
            assert u.reg_read(UC_PPC_REG_PC) == fin and leer(tarea + 0x37c) == 4
            assert eventos == esperados
            assert leer(0x802421ee, 1) == max(0, nivel - 2)
            assert leer(0x8024220d, 2) == ({3: 0x300, 4: 3}.get(nivel, 0) if h < 4 else 0)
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
                    assert u.mem_read(p + 20, 8) == identidades[mii]
                ids.add(mii)
            assert len(ids) == 4
    print('Título, reentrada, dos errores y 20 traspasos sin título hasta Push(mr001), '
          '1–4 humanos (Mii del sitio e invitados) y niveles 0–4')

    # Cierre sin título. Recorrer la rama del destructor del gestor con pantalla de carga
    # y auxiliar ausente. Detener cada control antes de desreferenciar un receptor nulo.
    codigo = base + 0x802f8900
    gestor = 0x10000d00
    pantalla = gestor + 0x1f4
    u.mem_write(gestor + 0x1f0, pack('>II', 1, tarea))
    assert leer(gestor + 0x210) == 0 and leer(tarea + 0x37c) == 4
    assert leer(leer(tarea) + 0x310) == codigo + 0xc310
    # La Wii permite leer la RAM baja por su dirección física. Aquí se usa el alias
    # para el lwz de +0x3a0 en +0x112e4 y +0x11300.
    u.mem_map(0, 0x1000)
    u.mem_write(0, bytes(u.mem_read(0x80000000, 0x1000)))
    assert leer(0x3a0) == 0
    reg(29, gestor)
    assert llamar(codigo + 0x140c, hasta=codigo + 0xc310) == tarea
    assert u.reg_read(UC_PPC_REG_0 + 4) == 0
    assert u.reg_read(UC_PPC_REG_LR) == codigo + 0x112f4
    # Si se omite solo +0xc310, la siguiente virtual vuelve a recibir un puntero nulo.
    u.emu_start(codigo + 0x112f4, codigo + 0x11308, count=10)
    assert u.reg_read(UC_PPC_REG_PC) == codigo + 0x11308
    assert u.reg_read(UC_PPC_REG_0 + 3) == 0 and u.reg_read(UC_PPC_REG_0 + 4) == tarea + 0x218
    u.mem_unmap(0, 0x1000)

    # Ejecutar la liberación original. Simular solo el destructor de la pantalla.
    llamadas = []
    def destruir(cpu, pc, size, data):
        llamadas.append((cpu.reg_read(UC_PPC_REG_0 + 3), cpu.reg_read(UC_PPC_REG_0 + 4)))
        cpu.reg_write(UC_PPC_REG_PC, cpu.reg_read(UC_PPC_REG_LR))

    destructor = leer(leer(tarea) + 8)
    gancho = u.hook_add(UC_HOOK_CODE, destruir, begin=destructor, end=destructor)
    llamar(codigo + 0x14f0, pantalla)
    assert leer(pantalla) == 0
    reg(29, gestor)
    llamar(codigo + 0x140c, hasta=codigo + 0x1430)
    u.hook_del(gancho)
    assert llamadas == [(tarea, 1)]
    print('Cierre de pantalla 1 sin auxiliar, dos receptores nulos y liberación única comprobados')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('captura', type=Path)
    probar(parser.parse_args().captura)
