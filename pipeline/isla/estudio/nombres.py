#!/usr/bin/env python3
"""Junta nombres del DOL de SUPE01 en una tabla dirección→nombre para Ghidra (ApplyNames.java).

Fuentes, en orden de prioridad (la primera gana):
  1. mapa.tsv          nombres confirmados a mano (pipeline/isla/estudio/mapa.tsv)
  2. recomp symbols    wiiparty-recomp/games/wiiparty/analysis/symbols.csv (mismo main.dol, sha256 f8f46694…)
  3. labels viejos     wiiparty-web-viejo/pipeline/re/labels.tsv (solo direcciones 0x8…)
  4. firmas Dolphin    firmas-dsy.tsv (firmas_dsy.py), solo en la zona del SDK y ≥ 32 bytes, hash sin choque
uso: nombres.py firmas-dsy.tsv recomp-symbols.csv labels.tsv mapa.tsv > nombres.tsv
"""
import re, sys

SDK_MIN, SDK_MAX = 0x80135000, 0x801dd000
MALAS = ('J3D', 'J2D', 'JUtility', 'JKernel', 'SComponent', 'd_', 'JStudio', 'homebutton')
nombres = {}

def poner(adr, nom, fuente):
    nom = re.sub(r'\(.*$', '', nom).strip().replace('::', '__')
    nom = re.sub(r'[^A-Za-z0-9_]', '_', nom)
    if nom and adr not in nombres:
        nombres[adr] = (nom, fuente)

firmas, recomp, labels, mapa = sys.argv[1:5]
for l in open(mapa):
    if l.startswith('0x'):
        c = l.rstrip('\n').split('\t'); poner(int(c[0], 16), c[1], 'mapa')
for l in open(recomp):
    if l.startswith('0x'):
        a, n = l.strip().split(','); poner(int(a, 16), n, 'recomp')
for l in open(labels):
    if l.startswith('0x'):
        c = l.split('\t'); poner(int(c[0], 16), c[1], 'labels')
filas = [l.rstrip('\n').split('\t') for l in open(firmas) if not l.startswith('entry')]
cuenta = {}
for f in filas:
    cuenta[f[2]] = cuenta.get(f[2], 0) + 1
for f in filas:
    a, tam, h, nom, lib = int(f[0], 16), int(f[1]), f[2], f[3], f[4]
    if SDK_MIN <= a < SDK_MAX and tam >= 32 and cuenta[h] == 1 and len(f) < 6 and not lib.startswith(MALAS):
        poner(a, nom, 'dsy:' + lib.split(' ')[0])
for a in sorted(nombres):
    print(f'0x{a:08x}\t{nombres[a][0]}\t{nombres[a][1]}')
