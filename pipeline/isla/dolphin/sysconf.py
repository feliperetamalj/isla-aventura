#!/usr/bin/env python3
"""Lee y parchea el SYSCONF de la NAND del perfil (con Dolphin CERRADO): idioma del Wii (IPL.LNG: 0 JP, 1 EN, 2 DE, 3 FR, 4 ES, 5 IT, 6 NL),
barra de sensores (BT.BAR: 0 abajo, 1 arriba) y país (IPL.SADR, solo se lista).
  python3 sysconf.py                 lista los elementos
  python3 sysconf.py IPL.LNG=4       parchea (solo claves tipo byte/short/long/bool)"""
import os, struct, sys

RUTA = os.environ.get('ISLA_SYSCONF', '/mnt/c/Users/freta/wsr-isla-dolphin/user/Wii/shared2/sys/SYSCONF')
TIPOS = {3: ('byte', 1), 4: ('short', 2), 5: ('long', 4), 6: ('longlong', 8), 7: ('bool', 1)}


def elementos(b):
    assert b[:4] == b'SCv0'
    n = struct.unpack('>H', b[4:6])[0]
    offs = struct.unpack(f'>{n}H', b[6:6 + 2 * n])
    for o in offs:
        t, nl = b[o] >> 5, (b[o] & 0x1f) + 1
        nombre = b[o + 1:o + 1 + nl].decode()
        p = o + 1 + nl
        if t == 1:
            l = struct.unpack('>H', b[p:p + 2])[0]; yield nombre, t, p + 2, l
        elif t == 2:
            l = b[p]; yield nombre, t, p + 1, l
        elif t in TIPOS:
            yield nombre, t, p, TIPOS[t][1]
        else:
            yield nombre, t, p, 0


b = bytearray(open(RUTA, 'rb').read())
cambios = dict(a.split('=') for a in sys.argv[1:])
for nombre, t, p, l in elementos(b):
    if nombre in cambios:
        assert t in TIPOS, f'{nombre}: tipo {t} no parcheable'
        b[p:p + l] = int(cambios.pop(nombre)).to_bytes(l, 'big')
    if t in TIPOS and l <= 4 or nombre in ('IPL.SADR', 'IPL.CB', 'IPL.NIK', 'BT.BAR'):
        print(f'{nombre:12} {TIPOS.get(t, ("array",))[0]:8} {bytes(b[p:p + min(l, 16)]).hex()}')
assert not cambios, f'claves que no existen: {list(cambios)}'
if len(sys.argv) > 1:
    # el último byte-bloque: checksum? SYSCONF no lo lleva; solo se reescribe
    open(RUTA, 'wb').write(b); print('SYSCONF parcheado')
