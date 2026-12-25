#!/usr/bin/env python3
"""Ruleta de fase final (MAPA.md §6.2, isla-re-astra): con un respaldo de la partida de 4 CPU (ronda ≥ 2) cargado y la sonda conectada:
   python3 ruleta.py [minutos=30]
En A+0xcf0 (A = mr001.text = 0x80338980; 0x80339670) pone r3 = 0 una sola vez (simula «obstáculo superado» en la consulta de 0x802fd230, así el juego
ofrece al último elegir entre 3), y espera la parada en la construcción de la ruleta (mr001@0x803596a0 = 0x80399720). Guarda estados/ruleta-final.sav.
Estado intervenido: no es una partida natural."""
import os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import flujo as F

A = 0x80338980
PUNTO, RULETA = A + 0xcf0, A + 0x60da0
LOG = open(os.path.expanduser('~/wsr-verdad/isla/trazas/ruleta.log'), 'a')


def an(*a):
    l = time.strftime('%H:%M:%S ') + ' '.join(str(x) for x in a); print(l, flush=True); LOG.write(l + '\n'); LOG.flush()


def main(minutos):
    t0 = time.time(); hecho = False
    F.S(bp=PUNTO); F.S(bp=RULETA); F.S(cont=1)
    while time.time() - t0 < minutos * 60:
        F.pulsar('A')
        r = F.S(sondear=4)
        if r.get('stop'):
            regs = F.S(regs=1)['regs']; pc = int(regs['pc'], 16)
            if pc == PUNTO:
                an('A+0xcf0: r3 =', regs['r3'], 'lr', regs['lr'])
                if not hecho: F.S(setreg=[3, 0]); hecho = True; an('r3 := 0')
            elif pc == RULETA:
                an('RULETA: parada en su construcción, lr', regs['lr'])
                F.S(unbp=RULETA); F.S(unbp=PUNTO); F.S(cont=1); time.sleep(0.2); F.S(stop=1)
                an('estado', F.S(guardar=f'{F.RAIZ}/ruleta-final.sav')); return
            F.S(cont=1)
    an('sin ruleta tras', minutos, 'min')


if __name__ == '__main__':
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 30)
