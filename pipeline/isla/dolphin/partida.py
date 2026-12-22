#!/usr/bin/env python3
"""Partida de Isla Aventura con los 4 asientos CPU del juego hasta el final, sin vigilancia (la sonda ya conectada, estado cargado y detenido:
tablero-ronda1-4cpu.sav). Pulsa A cada 5 s (textos/instrucciones; el juego juega solo) y guarda estados por el camino:
  python3 partida.py [minutos=70]
 · bp en la ruleta del tablero (mr001@0x803596a0 → text+0x60da0 con mr001 en 0x803388a0) → estados/ruleta-<k>.sav
 · OSLink (0x8013ce00) con la escena «menu» = la partida terminó (se conservan los respaldos móviles: partida-t<s>.sav cada 90 s)
 · cada 10 min estados/partida-t<min>.sav (puntos de respaldo)
Registro en ~/wsr-verdad/isla/trazas/partida.log"""
import json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import flujo as F
from turno import T

RAIZ, LOG = F.RAIZ, os.path.expanduser('~/wsr-verdad/isla/trazas/partida.log')
RULETA = 0x80338980 + 0x60da0           # mr001 recargado: .text 0x80338980 (turno.py) + (0x803596a0 − 0x802f8900)
GANADOR = {'cadena': T + [0x1d4, 0xe8], 'n': 1}   # u8(B+0xe8) = 1 (MAPA.md §6.2); la palabra daría 2 por B+0xeb
log = open(LOG, 'a')


def anotar(*a):
    linea = time.strftime('%H:%M:%S ') + ' '.join(str(x) for x in a); print(linea, flush=True); log.write(linea + '\n'); log.flush()


def ganador():
    try: return int(F.S(leer_ahora=[GANADOR])['leer_ahora'][0] or '0', 16)   # 1 = hay ganador
    except Exception: return 0


def guardar(nombre):
    F.S(stop=1)
    anotar('estado', nombre, F.S(guardar=f'{RAIZ}/{nombre}.sav'))
    F.S(cont=1)


def nombre_escena():
    """Nombre de la escena cargada (*0x802f5d9c + 4, cadena de 12 B; si no cabe en línea, puntero)."""
    try:
        e = F.u32(0x802f5d9c)
        crudo = bytes.fromhex(F.S(read=[e + 4, 16])['data'])
        if not crudo[:2].isalpha():
            crudo = bytes.fromhex(F.S(read=[int.from_bytes(crudo[:4], 'big'), 16])['data'])
        return crudo.split(b'\0')[0].decode('latin1')
    except Exception as ex:
        return f'?{ex}'


def main(minutos):
    t0 = time.time(); ultimo = t0; k = 0; fin = None; recientes = []; ganado = 0
    F.S(bp=RULETA); F.S(bp=F.OSLINK); F.S(cont=1)
    while time.time() - t0 < minutos * 60:
        F.pulsar('A')
        r = F.S(sondear=5)
        if r.get('stop'):
            pc = int(F.S(regs=1)['regs']['pc'], 16)
            if pc == RULETA:                                # ruleta del tablero
                k += 1; anotar('RULETA', k)
                F.S(unbp=RULETA); F.S(cont=1); F.S(stop=1)
                anotar('estado', f'ruleta-{k}', F.S(guardar=f'{RAIZ}/ruleta-{k}.sav'))
                F.S(bp=RULETA); F.S(cont=1)
            else:                                           # OSLink: ¿vuelve al menú? entonces la partida terminó
                mid = F.u32(F.reg(3)); anotar('OSLink, id de módulo:', mid, '(menu=3, mr001=4, inst=106)')
                if mid == 3:                           # la partida terminó: no sigas borrando respaldos
                    anotar('FIN DE PARTIDA (se carga menu); respaldos conservados:', recientes); fin = True; break
                F.S(cont=1)
        if not ganado and ganador() == 1:                   # ganador confirmado (§6.2): estado justo ahí y otro tras los mensajes
            ganado = time.time(); anotar('GANADOR u8(B+0xe8)=1'); guardar('fin-ganador')
        if ganado and ganado > 1 and time.time() - ganado > 40:
            ganado = 1; guardar('fin-mensajes')
        if time.time() - ultimo > 90:                       # punto de respaldo móvil (últimos 6)
            ultimo = time.time(); n = f'partida-t{int((ultimo - t0))}'
            guardar(n); recientes.append(n)
            while len(recientes) > 6:
                try: os.remove(f'{RAIZ}/{recientes.pop(0)}.sav')
                except OSError: pass
    F.S(stop=1)
    if fin: anotar('estado', 'fin-menu', F.S(guardar=f'{RAIZ}/fin-menu.sav'))
    anotar('fin del script; ruletas', k, 'respaldos', recientes)


if __name__ == '__main__':
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 70)
