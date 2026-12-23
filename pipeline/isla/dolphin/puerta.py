#!/usr/bin/env python3
"""Plan B de «fin de partida»: llevar a la ficha del turno a la puerta final (nodo 96) con una tirada 6+1, siguiendo la receta de isla-re-astra
(MAPA.md §6.2 «Preparación de una ficha» y «Tirada visible / Puerta final»). Con un respaldo de la partida de 4 CPU cargado y la sonda conectada:
   python3 puerta.py [minutos=40]
 1. bp en A+0x4a90 (preparación de ficha al volver de un minijuego; A = mr001.text = 0x80338980): con LR = A+0x11e4, u8(B+0x70) = 0 y u32(B+0xec) = 0,
    escribe el nodo 96 en B+0x74+4i y B+0x84+4i (i = primer asiento de G+0x1d0), sin tocar P ni su CRC; comprueba ptr(F+0x2e8)+0x38 = 96.
 2. bp en A+0x3ac28: por cada dado de esa ficha (2), r0 = 5 si el tipo (u32(r30+0x15c)) es 0 (normal), 4 si es 1 (oro) → 6 + 1.
 3. vigila u8(B+0xe8) = 1 (ganador): estados/puerta-prep.sav, estados/fin-ganador.sav y, 40 s después, estados/fin-mensajes.sav.
Todo se anota en ~/wsr-verdad/isla/trazas/puerta.log. Es una intervención del banco: estos estados NO son una partida natural."""
import os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import flujo as F
from turno import T

A = 0x80338980
PREP, DADO = A + 0x4a90, A + 0x3ac28
LOG = open(os.path.expanduser('~/wsr-verdad/isla/trazas/puerta.log'), 'a')
GANADOR = {'cadena': T + [0x1d4, 0xe8], 'n': 1}


def an(*a):
    l = time.strftime('%H:%M:%S ') + ' '.join(str(x) for x in a); print(l, flush=True); LOG.write(l + '\n'); LOG.flush()


def guardar_en_marcha(dest):
    """Estado con la CPU corriendo, por el atajo de Dolphin (sin `stop` del stub: tras el ganador, interrumpir dejó a Dolphin colgado, 22-12 20:56)."""
    import shutil, wiictl
    U = '/mnt/c/Users/freta/wsr-isla-dolphin/user/StateSaves/SUPE01.s01'
    if os.path.exists(U): os.remove(U)
    m = wiictl.Mando(port=26840); m.hold('SAVE1', True); time.sleep(1.0); m.hold('SAVE1', False)
    for _ in range(60):
        if os.path.exists(U): time.sleep(2); break
        time.sleep(0.5)
    shutil.copy(U, dest); an('estado', dest, os.path.getsize(dest))


def u32(a): return F.u32(a)
def u8(a): return int(F.S(read=[a, 1])['data'], 16)


def main(minutos):
    t0 = time.time(); ultimo = t0; quedan = 0; prep_hecho = False; ganado = 0
    F.S(bp=PREP); F.S(bp=DADO); F.S(cont=1)
    while time.time() - t0 < minutos * 60:
        F.pulsar('A')
        r = F.S(sondear=4)
        if r.get('stop'):
            regs = F.S(regs=1)['regs']; pc = int(regs['pc'], 16)
            g = lambda n: int(regs[f'r{n}'], 16)
            if pc == PREP:
                B, lr = g(3), int(regs['lr'], 16)
                ok = lr == A + 0x11e4 and u8(B + 0x70) == 0 and u32(B + 0xec) == 0
                an('PREP', 'B', hex(B), 'lr', hex(lr), 'ok' if ok else 'condiciones no cumplidas')
                if ok and not prep_hecho:
                    G = u32(B + 0x98); i = u32(G + 0x1d0)
                    F.S(write=[B + 0x74 + 4 * i, '00000060']); F.S(write=[B + 0x84 + 4 * i, '00000060'])
                    an('nodo 96 escrito para el asiento', i)
                    prep_hecho = True; quedan = 2
                    F.S(stop=1) if False else None
            elif pc == DADO:
                an('DADO (bp) quedan', quedan, 'tipo', u32(g(30) + 0x15c))
                if quedan:
                    tipo = u32(g(30) + 0x15c); v = 5 if tipo == 0 else 4
                    F.S(setreg=[0, v]); quedan -= 1; an('DADO tipo', tipo, '-> r0 =', v, 'quedan', quedan)
                    if quedan == 0: F.S(unbp=DADO)
            F.S(cont=1)
        if time.time() - ultimo > 60:
            ultimo = time.time()
            try: an('estado: T+0x1bc,B+0xec,B+0xe8 =', F.S(leer_ahora=[{'cadena': T + [0x1bc], 'n': 4}, {'cadena': T + [0x1d4, 0xec], 'n': 4}, GANADOR])['leer_ahora'])
            except Exception as e: an('lectura falló', e)
        if prep_hecho and not ganado:   # el ganador salta aunque el bp de los dados no dispare (observado 22-12: u8(B+0xe8)=1 sin paradas en A+0x3ac28)
            try:
                if int(F.S(leer_ahora=[GANADOR])['leer_ahora'][0] or '0', 16) == 1:
                    ganado = time.time(); an('GANADOR u8(B+0xe8)=1')
                    guardar_en_marcha(f'{F.RAIZ}/fin-ganador.sav')
            except Exception: pass
        if ganado and ganado > 1 and time.time() - ganado > 40:
            guardar_en_marcha(f'{F.RAIZ}/fin-mensajes.sav'); ganado = 1; break
    an('fin', 'prep', prep_hecho, 'ganado', bool(ganado))


if __name__ == '__main__':
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 40)
