"""Contrasta el JSON de Isla con el selector PowerPC de inst.rel en SUPE01."""
import argparse
import json
from collections import Counter
from pathlib import Path
from struct import pack

from unicorn.ppc_const import UC_PPC_REG_FPR1

from catalogo import catalogo
from firmas_dsy import dol_leer
from probar_openmess import Rama


def probar_sacudidas(rel):
    # Inyectar solo el resultado de Pad_GetAccValue o PSVECMag en f1.
    salto = Rama(rel / 'mg107.rel')
    salto.reg(30, 0x80364498)
    for valor in (1, 1.5, 1.501, 3):
        salto.iniciar(0x80301700)
        salto.cpu.reg_write(UC_PPC_REG_FPR1, int.from_bytes(pack('>d', valor), 'big'))
        salto.hasta(0x80301714 if valor > 1.5 else 0x8030179c)
    ritmo = Rama(rel / 'mg439.rel')
    for cambio in (0, 0.34, 0.36, 0.61):
        ritmo.iniciar(0x80302ee0)
        ritmo.reg(29, 1)
        ritmo.cpu.reg_write(UC_PPC_REG_FPR1, int.from_bytes(pack('>d', cambio), 'big'))
        ritmo.hasta(0x80302ef0 if cambio > 0.35 else 0x80302f28)


def probar(raiz, controles):
    filas = catalogo(raiz, controles)
    leer = dol_leer(raiz / 'disc/sys/main.dol')
    r = Rama(raiz / 'x/rel/inst.rel')
    # Ejecutar el getter del ID y cortar antes de formatear la ruta de contNNN.
    for inicio, fin in [(0x80007730, 0x80007740), (0x801c83b8, 0x801c83d0)]:
        r.cpu.mem_write(inicio, b''.join(pack('>I', leer(a)) for a in range(inicio, fin, 4)))
    poses = Counter()
    agitar = set()
    for mg, ficha in filas.items():
        r.cpu.mem_write(0x80235d8c, pack('>I', mg))
        for rol in ficha['roles']:
            r.iniciar(0x80307ac0, 0, rol['rol'], 0)
            r.hasta(0x80307c0c, limite=5000)
            cont = r.reg(5)
            assert cont == rol['cont'], (mg, rol, cont)
            # Familias observadas en los diagramas de las 62 fichas de Isla.
            pose = 'lado' if 100 <= cont < 200 else 'apuntar' if 10 <= cont <= 19 else 'vertical'
            assert pose == rol['pose'], (mg, rol, pose)
            poses[pose] += 1
            if 'agitar' in rol['mov']:
                agitar.add((mg, rol['rol']))
                assert any(k in ficha['llamadas'] for k in (
                    'Pad_IsSwung', 'Pad_GetAcc', 'Pad_GetAccValue', 'Pad_GetNumSamples')), mg
    textos = json.loads((raiz / 'data/mess_sp.json').read_text())
    esperados = set()
    for mg, ficha in filas.items():
        for i, rol in enumerate(ficha['roles']):
            sufijo = f'{i:02}' if len(ficha['roles']) > 1 else ''
            if textos[f'MG{mg}_cont{sufijo}'].startswith('Agita '):
                esperados.add((mg, rol['rol']))
    assert agitar == esperados, agitar ^ esperados
    assert sum(poses.values()) == 62 and len(agitar) == 13
    probar_sacudidas(raiz / 'x/rel')
    print(f'{len(filas)} minijuegos, {dict(poses)}, {len(agitar)} roles de agitar')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('controles', type=Path)
    parser.add_argument('--raiz', type=Path, default=Path.home() / 'WiiPartyRE')
    args = parser.parse_args()
    probar(args.raiz, json.loads(args.controles.read_text()))
