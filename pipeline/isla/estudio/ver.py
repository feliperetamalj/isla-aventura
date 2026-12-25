#!/usr/bin/env python3
"""Consulta rápida de las salidas de Ghidra (~/WiiPartyRE/ghidra/out/asus/<módulo>/).

  ver.py c 8013ce00 OSLink …         C descompilado de funciones (dirección o nombre)
  ver.py x 8013ce00                  quién llama a la función y a quién llama
  ver.py s 'OSLink|DVDOpen'          cadenas (regex) con dirección y quién las usa
  ver.py n 'OS.*Thread'              funciones por nombre (regex)
  ver.py r 8013c000 80141000         funciones de un rango (dirección, tamaño, nombre, n.º de llamadores)
  ver.py g '0x800030c8|DAT_800000e4' funciones cuyo C contiene el regex
  ver.py d 8013ce10 [n]              desensamblado del DOL (n instrucciones; requiere capstone: ~/ghidra/venv/bin/python)
  ver.py w 801dd0e0 [n]              n palabras u32 del DOL (datos)
Opción -m <módulo> (dol por defecto; mr001, menu, mgNNN…). En un REL, c/x/g buscan también en el DOL.
"""
import os, re, sys

BASE = os.path.expanduser('~/WiiPartyRE/ghidra/out/asus')


def funcs(m):
    fs = {}
    for l in open(f'{BASE}/{m}/funcs.tsv'):
        c = l.rstrip('\n').split('\t')
        if c[0] == 'entry':
            continue
        fs[int(c[0], 16)] = dict(tam=int(c[3]), callees=[x for x in c[5].split(',') if x],
                                 callers=[x for x in c[6].split(',') if x], nom=c[7])
    return fs


def cuerpos(m):
    out, cur, buf = {}, None, []
    for l in open(f'{BASE}/{m}/all.c', errors='replace'):
        if l.startswith('// ==== FUNC '):
            if cur is not None:
                out[cur] = ''.join(buf)
            cur, buf = int(l.split()[3], 16), []
        buf.append(l)
    if cur is not None:
        out[cur] = ''.join(buf)
    return out


def resolver(arg, fs):
    try:
        return int(arg.replace('0x', ''), 16) if re.fullmatch(r'(0x)?[0-9a-fA-F]{8}', arg) else None
    except ValueError:
        return None


def main():
    a = sys.argv[1:]
    mods = ['dol']
    if a and a[0] == '-m':
        mods = [a[1]] + (['dol'] if a[1] != 'dol' else [])
        a = a[2:]
    cmd, args = a[0], a[1:]
    if cmd in ('c', 'x', 'g'):
        for m in mods:
            fs = funcs(m)
            if cmd == 'x':
                for arg in args:
                    ad = resolver(arg, fs)
                    hits = [k for k, v in fs.items() if k == ad or v['nom'] == arg]
                    for k in hits:
                        v = fs[k]
                        nom = lambda s: f"{s}:{fs[int(s, 16)]['nom']}" if int(s, 16) in fs else s
                        print(f"[{m}] {k:08x} {v['nom']} ({v['tam']} B)")
                        print('  llamadores:', ' '.join(nom(s) for s in v['callers']))
                        print('  llama a:  ', ' '.join(nom(s) for s in dict.fromkeys(v['callees'])))
                continue
            cs = cuerpos(m)
            if cmd == 'c':
                for arg in args:
                    ad = resolver(arg, fs)
                    for k, v in fs.items():
                        if k == ad or v['nom'] == arg:
                            print(f'[{m}]', cs.get(k, '(sin C)'))
            else:
                rx = re.compile(args[0])
                for k in sorted(cs):
                    if rx.search(cs[k]):
                        print(f"[{m}] {k:08x} {fs.get(k, {}).get('nom', '?')}")
    elif cmd in ('d', 'w'):
        import struct
        b = open(os.path.expanduser('~/WiiPartyRE/disc/sys/main.dol'), 'rb').read()
        secs = [(struct.unpack('>I', b[0x48 + i*4:0x4c + i*4])[0], struct.unpack('>I', b[0x90 + i*4:0x94 + i*4])[0],
                 struct.unpack('>I', b[i*4:i*4 + 4])[0]) for i in range(18)]
        ad, n = int(args[0].replace('0x', ''), 16), int(args[1]) if len(args) > 1 else 64
        off = next(o + ad - s for s, t, o in secs if t and s <= ad < s + t)
        if cmd == 'w':
            for i in range(n):
                print(f'{ad + 4*i:08x}: {struct.unpack(">I", b[off + 4*i:off + 4*i + 4])[0]:08x}')
        else:
            import capstone
            md = capstone.Cs(capstone.CS_ARCH_PPC, capstone.CS_MODE_32 | capstone.CS_MODE_BIG_ENDIAN)
            fs = funcs('dol')
            for ins in md.disasm(b[off:off + 4*n], ad):
                op = ins.op_str
                m = re.search(r'0x([0-9a-f]{8})$', op)
                if ins.mnemonic in ('bl', 'b') and m and int(m.group(1), 16) in fs:
                    op += '  ; ' + fs[int(m.group(1), 16)]['nom']
                print(f'{ins.address:08x}: {ins.bytes.hex()}  {ins.mnemonic:8s} {op}')
    elif cmd == 's':
        rx = re.compile(args[0])
        for m in mods:
            for l in open(f'{BASE}/{m}/strxref.txt', errors='replace'):
                if rx.search(l):
                    print(f'[{m}]', l.rstrip())
    elif cmd == 'n':
        rx = re.compile(args[0])
        for m in mods:
            for k, v in sorted(funcs(m).items()):
                if rx.search(v['nom']):
                    print(f"[{m}] {k:08x} {v['tam']:6d} {v['nom']}")
    elif cmd == 'r':
        lo, hi = int(args[0], 16), int(args[1], 16)
        for m in mods:
            for k, v in sorted(funcs(m).items()):
                if lo <= k < hi:
                    print(f"[{m}] {k:08x} {v['tam']:6d} {v['nom']:40s} ←{len(v['callers'])}")


if __name__ == '__main__':
    main()
