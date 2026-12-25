#!/usr/bin/env python3
"""Cliente del mando virtual (wiimando.py): manda órdenes JSON por TCP y devuelve la respuesta.

    from wiictl import Mando
    m = Mando(); m.press('A'); m.ir(0, 0); m.hold('B', True); m.motion([...]); m.shot()
CLI: python3 wiictl.py '{"press":["A"]}'
"""
import json
import socket
import sys
import time


class Mando:
    def __init__(self, host='127.0.0.1', port=26761, timeout=5.0):
        self.sock = socket.create_connection((host, port), timeout=timeout)
        self.f = self.sock.makefile('rwb')

    def cmd(self, o: dict) -> dict:
        self.f.write((json.dumps(o) + '\n').encode()); self.f.flush()
        return json.loads(self.f.readline())

    def press(self, *keys, ms=120, wait=True):
        r = self.cmd({'press': list(keys), 'ms': ms})
        if wait:
            time.sleep(ms / 1000 + 0.05)
        return r

    def hold(self, key, on=True): return self.cmd({'hold': {key: bool(on)}})
    def ir(self, x, y): return self.cmd({'ir': [x, y]})
    def acc(self, x, y, z): return self.cmd({'acc': [x, y, z]})
    def gyro(self, p, y, r): return self.cmd({'gyro': [p, y, r]})
    def motion(self, muestras): return self.cmd({'motion': muestras})
    def get(self): return self.cmd({'get': 1})
    def shot(self): return self.press('SHOT', ms=150)
    def save(self, slot=1): return self.press(f'SAVE{slot}', ms=150)
    def load(self, slot=1): return self.press(f'LOAD{slot}', ms=150)
    def close(self): self.sock.close()


if __name__ == '__main__':
    m = Mando()
    for a in sys.argv[1:]:
        print(m.cmd(json.loads(a)))
