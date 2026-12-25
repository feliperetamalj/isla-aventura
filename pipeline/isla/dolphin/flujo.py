#!/usr/bin/env python3
"""Recetas del banco de Isla sobre la sonda (sonda.py ya conectada a un Dolphin con un estado cargado).
  python3 flujo.py mg <n.º de minijuego> <nombre> [--sin-inicio]
      Desde el tablero «Decidir el orden» (estado tablero-ronda1.sav): pulsa A hasta que el juego sortea el minijuego (SetCurrentMg 0x80007720),
      FUERZA el n.º pedido (r3), sigue las cargas (OSLink 0x8013ce00: primero `inst`, luego el REL mgNNN) y guarda
        ~/wsr-verdad/isla/estados/<nombre>-reglas.sav  (pantalla de instrucciones)  y <nombre>-inicio.sav (tras «Comenzar», ya en juego)
Direcciones: MAPA.md §5/§6 (isla-re): SetCurrentMg 0x80007720 (r3 = minijuego), SetMgType 0x80007740 (r3 = tipo), OSLink 0x8013ce00."""
import json, os, socket, sys, time

SET_MG, SET_TIPO, OSLINK = 0x80007720, 0x80007740, 0x8013ce00
RAIZ = os.path.expanduser('~/wsr-verdad/isla/estados')
sock = socket.create_connection(('127.0.0.1', 26850), timeout=3600); f = sock.makefile('rwb')


def S(**q):
    f.write((json.dumps(q) + '\n').encode()); f.flush()
    r = json.loads(f.readline())
    if 'error' in r: raise RuntimeError(r['error'])
    return r


def u32(a): return int(S(u32=a)['u32'], 16)
def reg(n): return int(S(regs=1)['regs'][f'r{n}'], 16)


def pulsar(boton='A', k=1, s=0.5):   # con la CPU corriendo
    S(mando={'hold': {boton: True}}, k=k); time.sleep(s); S(mando={'hold': {boton: False}}, k=k)


def hasta_parada(maximo=600, boton='A', cada=4.0):
    """CPU corriendo con un bp puesto: pulsa `boton` cada `cada` s hasta que pare."""
    t0 = time.time()
    while time.time() - t0 < maximo:
        if boton: pulsar(boton)
        r = S(sondear=cada if boton else 2)
        if r.get('stop'): return r['stop']
    raise TimeoutError('el bp no saltó')


def puntero(k, x, y):
    S(mando={'ir': [x, y]}, k=k)


def a_minijuego(mg, nombre, con_inicio=True):
    S(bp=SET_MG); S(cont=1)
    hasta_parada()
    sorteado = reg(3)
    print(f'sorteado: {sorteado}; fuerzo {mg}', flush=True)
    S(setreg=[3, mg]); S(unbp=SET_MG)
    S(bp=OSLINK)
    S(cont=1)
    hasta_parada(maximo=900, boton=None)           # OSLink de `inst` (pantalla de instrucciones)
    print(f'OSLink inst: módulo en {reg(3):08x}', flush=True)
    S(unbp=OSLINK); S(cont=1); time.sleep(8); S(stop=1)    # prolog y pantalla de reglas
    print(S(guardar=f'{RAIZ}/{nombre}-reglas.sav'), flush=True)
    if not con_inicio: return
    desde_reglas(mg, nombre)


def desde_reglas(mg, nombre):
    """Con la pantalla de instrucciones en pantalla (CPU detenida): «Comenzar» → carga del REL mgNNN → juego."""
    S(bp=OSLINK); S(cont=1)
    puntero(1, 0.43, -0.75)                        # «Comenzar» abajo a la derecha
    time.sleep(3); pulsar('A', 1, 0.8)
    hasta_parada(maximo=900, boton=None)           # OSLink del REL del minijuego
    print(f'OSLink mg{mg}: módulo en {reg(3):08x}', flush=True)
    S(unbp=OSLINK); S(cont=1); time.sleep(20); S(stop=1)
    print(S(guardar=f'{RAIZ}/{nombre}-inicio.sav'), flush=True)


JUGADORES = 0x80231980   # 8 × 0x30 (MAPA.md §5): +0x08 nivel de la CPU (s32), +0x0c es CPU (u8)


def cpus(n_cpu, nombre, nivel=40, desde=1):
    """Con un estado cargado y la CPU detenida: los jugadores desde+… (n_cpu en total, los últimos asientos) pasan a ser CPU del juego
    (IsCpu = 1 y nivel), como lo haría `mr001@0x80398f80`; guarda ~/wsr-verdad/isla/estados/<nombre>.sav."""
    for i in range(4 - n_cpu, 4):
        S(write=[JUGADORES + 0x30 * i + 0x0c, '01'])
        S(write=[JUGADORES + 0x30 * i + 0x08, f'{nivel:08x}'])
    print([S(read=[JUGADORES + 0x30 * i + 8, 5])['data'] for i in range(4)], flush=True)
    print(S(guardar=f'{RAIZ}/{nombre}.sav'), flush=True)


if __name__ == '__main__':
    a = sys.argv[1:]
    if a[0] == 'mg': a_minijuego(int(a[1]), a[2], '--sin-inicio' not in a)
    if a[0] == 'cpus': cpus(int(a[1]), a[2])        # python3 flujo.py cpus <cuántos de los 4 son CPU> <nombre>
    if a[0] == 'reglas': desde_reglas(int(a[1]), a[2])   # ya en la pantalla de instrucciones, CPU detenida
