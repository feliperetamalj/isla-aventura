#!/usr/bin/env python3
"""Nombra funciones del DOL con la base de firmas de Dolphin (Sys/totaldb.dsy).

Mismo hash que Dolphin (HashSignatureDB::ComputeCodeChecksum): solo opcode y subopcode,
sin registros ni inmediatos. Un acierto exige hash y tamaño iguales.

uso: firmas_dsy.py main.dol funcs.tsv totaldb.dsy > firmas.tsv
funcs.tsv = salida de Ghidra (entry, min, max, bytes, ...); se usa min..max.
"""
import struct, sys


def dol_leer(ruta):
    b = open(ruta, 'rb').read()
    secs = []
    for i in range(18):
        off, = struct.unpack('>I', b[i * 4:i * 4 + 4])
        adr, = struct.unpack('>I', b[0x48 + i * 4:0x4c + i * 4])
        tam, = struct.unpack('>I', b[0x90 + i * 4:0x94 + i * 4])
        if tam:
            secs.append((adr, tam, b[off:off + tam]))
    def leer(a):
        for s, t, d in secs:
            if s <= a < s + t:
                return struct.unpack('>I', d[a - s:a - s + 4])[0]
        return None
    return leer


def hash_dolphin(leer, ini, fin):
    suma = 0
    for a in range(ini, fin + 1, 4):
        o = leer(a)
        if o is None:
            return None
        op = o & 0xFC000000
        op2 = op3 = 0
        aux = op >> 26
        if aux == 4:
            op2 = o & 0x3F
            if op2 in (0, 8, 16, 21, 22):
                op3 = o & 0x7C0
        elif aux in (7, 8, 10, 11, 12, 13, 14, 15):
            op2 = o & 0x03FF0000
        elif aux in (19, 31, 63):
            op2 = o & 0x7FF
        elif aux == 59:
            op2 = o & 0x3F
            if op2 < 16:
                op3 = o & 0x7C0
        elif 32 <= aux < 56:
            op2 = o & 0x03FF0000
        suma = ((suma << 17) & 0xFFFE0000) | ((suma >> 15) & 0x1FFFF)
        suma ^= op | op2 | op3
    return suma


def dsy_leer(ruta):
    b = open(ruta, 'rb').read()
    n, = struct.unpack('<I', b[:4])
    db = {}
    for i in range(n):
        c, s = struct.unpack('<II', b[4 + i * 136:12 + i * 136])
        nom = b[12 + i * 136:140 + i * 136].split(b'\0')[0].decode('latin1')
        db.setdefault((c, s), []).append(nom)
    return db


def main():
    leer = dol_leer(sys.argv[1])
    db = dsy_leer(sys.argv[3])
    print('entry\tbytes\thash\tnombre\torigen')
    for lin in open(sys.argv[2]):
        c = lin.rstrip('\n').split('\t')
        if c[0] == 'entry':
            continue
        ini, fin = int(c[1], 16), int(c[2], 16)
        fin = fin - (fin - ini + 1) % 4 if (fin - ini + 1) % 4 else fin - 3
        tam = fin - ini + 4
        h = hash_dolphin(leer, ini, fin)
        if h is None:
            continue
        noms = db.get((h, tam))
        if noms:
            nom = noms[0].split('\t')
            print(f'{c[0]}\t{tam}\t{h:08x}\t{nom[0].strip()}\t{nom[1].strip() if len(nom) > 1 else ""}'
                  + ('\t(+%d)' % (len(noms) - 1) if len(noms) > 1 else ''))


if __name__ == '__main__':
    main()
