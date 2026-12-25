#!/usr/bin/env python3
"""Traza alrededor del cambio de turno del tablero (pedido de isla-re-astra 16:27; MAPA.md §5.1/§7.2). Con un estado de tablero con 4 CPU cargado y
detenido (p. ej. tablero-r2-sorteo-mg418.sav) y la sonda arriba:
   python3 turno.py <salida.jsonl> [turnos=2] [cuadros_despues=10]
Espera los 3 OSLink (inst, mgNNN, mr001), calcula la base de .text del mr001 recargado, pone bp en sus dos retornos previos al incremento de B+0xec
(+0x72b0 turno ordinario, +0x8488 tras minijuego de casilla) y, en cada parada, anota T+0x1bc, B+0xe8, B+0xec, G+0x1cc, BSS+0x4714 y u16 0x802f5e74, y los mismos
valores en los `cuadros_despues` cuadros siguientes (bp en SceneStack_Update 0x80028d90). Cadenas desde *0x802f5d9c (escena cargada): MAPA.md §4/§5.1."""
import json, sys, time
sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
import flujo as F

ESC = [0x802f5d9c, 0, 0x10]                       # *0x802f5d9c → escena → objeto REL → bss (obj+0x10)
T = ESC + [0x14, 0x1c8]                           # S = ptr(bss+0x14); T = ptr(S+0x1c8): la dirección que contiene T
CADENAS = {
    'T+0x1bc': {'cadena': T + [0x1bc], 'n': 4},
    'B+0xe8': {'cadena': T + [0x1d4, 0xe8], 'n': 4},
    'B+0xec': {'cadena': T + [0x1d4, 0xec], 'n': 4},
    'G+0x1cc': {'cadena': T + [0x1d4, 0x98, 0x1cc], 'n': 4},
    'BSS+0x4714': {'cadena': ESC + [0x4714], 'n': 4},
    'u16@0x802f5e74': ['0x802f5e74', 2],
}
NOMBRES = list(CADENAS)


def leer(): return dict(zip(NOMBRES, F.S(leer_ahora=list(CADENAS.values()))['leer_ahora']))


def main(salida, turnos=2, despues=10, desde_mr001=False):
    out = open(salida, 'w')
    if not desde_mr001:      # CPU detenida en el OSLink de mr001 si se pide --desde-mr001
        F.S(bp=F.OSLINK); F.S(cont=1)
        for etapa in ('inst', 'mg', 'mr001'):
            F.hasta_parada(maximo=900, boton='A', cada=4.0)
            mod = F.reg(3)
            print('OSLink', etapa, hex(mod), flush=True)
            if etapa != 'mr001': F.S(cont=1)
    else:
        mod = F.reg(3)
    F.S(unbp=F.OSLINK)
    # en la entrada de OSLink el encabezado aún trae offsets relativos al módulo (OSLink los vuelve absolutos): .text = sección 1
    rel = F.u32(mod + 0x10); sec = mod + rel if rel < 0x10000 else rel
    off = F.u32(sec + 8); texto = (mod + (off & ~1)) if off < 0x10000000 else (off & ~1)
    print('módulo', hex(mod), '.text en', hex(texto), flush=True)
    pts = [texto + 0x72b0, texto + 0x8488]
    for a in pts: F.S(bp=a)
    F.S(cont=1)
    for k in range(turnos):
        st = F.hasta_parada(maximo=1800, boton='A', cada=4.0)
        pc = F.S(regs=1)['regs']['pc']
        fila = {'evento': f'bp {pc}', 'cuadro': 0, **leer()}
        out.write(json.dumps(fila) + '\n'); print(fila, flush=True)
        for a in pts: F.S(unbp=a)
        F.S(bp=0x80028d90)
        for c in range(1, despues + 1):
            F.S(cont=1); F.S(sondear=30)                  # SceneStack_Update, una vez por cuadro
            fila = {'evento': 'cuadro', 'cuadro': c, **leer()}
            out.write(json.dumps(fila) + '\n')
        print('después:', fila, flush=True)
        F.S(unbp=0x80028d90)
        for a in pts: F.S(bp=a)
        F.S(cont=1)
    F.S(stop=1)
    out.close()


if __name__ == '__main__':
    a = sys.argv[1:]
    main(__import__('os').path.expanduser(a[0]), int(a[1]) if len(a) > 1 and a[1].isdigit() else 2, int(a[2]) if len(a) > 2 and a[2].isdigit() else 10, '--desde-mr001' in a)
