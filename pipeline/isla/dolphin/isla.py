#!/usr/bin/env python3
"""Cliente de la sonda (sonda.py): una orden JSON por argumento o por línea de stdin; imprime la respuesta.
  python3 isla.py '{"run": 5}' '{"read": ["0x80000000", 16]}'      ·      python3 isla.py < escenario.jsonl"""
import json, socket, sys

s = socket.create_connection(('127.0.0.1', 26850), timeout=3600)
f = s.makefile('rwb')
for linea in (sys.argv[1:] or (l for l in sys.stdin)):
    if not linea.strip() or linea.lstrip().startswith('#'):
        continue
    f.write(linea.strip().encode() + b'\n'); f.flush()
    print(f.readline().decode().strip(), flush=True)
