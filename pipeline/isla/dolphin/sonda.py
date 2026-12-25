#!/usr/bin/env python3
"""Sonda del banco de la verdad de Isla (Asus): UN proceso mantiene la única conexión RSP con el stub GDB de Dolphin (se apaga si se
desconecta) y atiende órdenes JSON por TCP 127.0.0.1:26850 (una por línea, una respuesta JSON por línea). Cliente: `isla.py`.
Arranque (lo hace run.sh): python3 sonda.py [--gdb 2231] [--ctl 26850]   (2231 = puente.mjs → stub de Windows 2230)

Órdenes (todas opcionales y combinables en un objeto; se ejecutan en este orden):
  {"run": s}                 corre s segundos de pared y se detiene (Ctrl-C del RSP); devuelve el pc
  {"cont": 1} / {"stop": 1}  continúa sin esperar / se detiene
  {"mando": {…}, "k": 1}     orden de wiimando.py al mando k (1–4): press, hold, ir, acc, gyro, motion… (ver wiimando.py)
  {"read": [dir, n]}         → "data" en hex · {"u32": dir} → "u32" · {"write": [dir, "hex"]}
  {"setreg": [n, valor]}     escribe el registro n (r3 = 3; 0x40 = pc) con la CPU detenida (forzar el minijuego: bp en 0x80007720)
  {"sondear": s}             espera s s una parada de bp sin interrumpir (la CPU sigue corriendo si no llega: así se pulsan botones entre sondeos)
  {"bp": dir} {"unbp": dir}  puntos de ruptura; {"next": 1} = continúa hasta el próximo bp puesto (salta paradas ajenas)
  {"regs": 1}                → "regs": pc, r0–r31, f0–f31 (hex), msr, cr, lr, ctr, xer
  {"volcar": carpeta}        registros.json + mem1.bin (0x80000000–0x81800000) + mem2-90000000.bin (0x90000000–0x93800000), formato de
                             pipeline/basquet/vm/grabar_bsk.py (la CPU debe estar detenida)
  {"foto": "ruta.png"}       captura de Dolphin (hotkey) copiada a esa ruta (corre ~0,5 s)
  {"guardar": "ruta.sav"}    estado guardado (ranura 1) copiado a esa ruta (corre ~0,6 s)
  {"cargar": "ruta.sav"}     carga ese estado (ranura 1)
  {"traza": n, "bp": dir, "out": ruta.jsonl, "leer": [[dir, n], …], "mandos": {"<cuadro>": {"k":1,"mando":{…}}}}
                             n cuadros: por cada parada en bp, una línea con 'i', pc, r1, r3 y cada región 'leer' en hex
  {"quit": 1}                cierra (Dolphin queda con el stub apagado)
Las rutas de salida deben estar bajo ~/wsr-verdad/ (nada del disco ni de la RAM va al repo).
"""
import json, os, shutil, socket, struct, sys, threading, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gdbrsp, wiictl  # noqa: E402

USER = os.environ.get('ISLA_USER', '/mnt/c/Users/freta/wsr-isla-dolphin/user')
ID = 'SUPE01'
MEM = (('mem1.bin', 0x80000000, 0x81800000), ('mem2-90000000.bin', 0x90000000, 0x93800000))


class Dolphin(gdbrsp.Dolphin):
    # Tras un Ctrl-C Dolphin deja paradas repetidas con otros PC en cola: wait_stop las salta hasta llegar a un bp puesto.
    bps = set()
    def breakpoint(self, addr, kind=4): super().breakpoint(addr, kind); self.bps.add(addr)
    def remove_breakpoint(self, addr, kind=4): super().remove_breakpoint(addr, kind); self.bps.discard(addr)
    def wait_stop(self, timeout=60.0):
        while True:
            st = super().wait_stop(timeout)
            if not self.bps or self.pc_from_stop(st) in self.bps:
                return st


def num(a): return int(a, 0) if isinstance(a, str) else a


def salida(p):
    p = os.path.abspath(os.path.expanduser(p))
    if '/wsr-verdad/' not in p:
        raise ValueError('artefactos solo bajo ~/wsr-verdad/')
    os.makedirs(os.path.dirname(p), exist_ok=True)
    return p


class Sonda:
    def __init__(self, gdb):
        self.d = Dolphin('127.0.0.1', gdb, timeout=float(os.environ.get('RSP_TIMEOUT', '60')))   # con el Asus a carga 50+ una lectura tarda más de 10 s
        self.mandos = {}
        self.corriendo = False

    def mando(self, k):
        if k not in self.mandos:
            self.mandos[k] = wiictl.Mando(port=26839 + k)
        return self.mandos[k]

    def parar(self):
        if self.corriendo:
            self.d.interrupt(30)
            self.corriendo = False

    def correr(self, s):
        self.d.cont(); self.corriendo = True
        time.sleep(s)
        self.parar()

    def regs(self):
        d = self.d
        r = {'pc': f'{d.pc():08x}'}
        for i in range(32):
            r[f'r{i}'] = d.cmd(f'p{i:x}')
            r[f'f{i}'] = d.cmd(f'p{0x20 + i:x}')
        for nombre, n in (('msr', 0x41), ('cr', 0x42), ('lr', 0x43), ('ctr', 0x44), ('xer', 0x45)):
            r[nombre] = d.cmd(f'p{n:x}')
        return r

    def volcar(self, carpeta):
        c = salida(os.path.join(carpeta, 'x'))[:-2]
        json.dump(self.regs(), open(os.path.join(c, 'registros.json'), 'w'), indent=1)
        t0 = time.time()
        for nombre, a0, a1 in MEM:   # desde 0x93800000 es de IOS: el stub responde error y pierde la parada siguiente
            with open(os.path.join(c, nombre), 'wb') as fp:
                for a in range(a0, a1, 0x10000):
                    fp.write(self.d.read(a, 0x10000))
        return {'carpeta': c, 's': round(time.time() - t0, 1)}

    def tecla(self, tecla, s=0.4):
        """Hotkey de Dolphin por el mando 1 con la CPU corriendo (con la CPU detenida por el stub la tecla se pierde)."""
        m = self.mando(1)
        m.hold(tecla, True); self.correr(s); m.hold(tecla, False)
        self.correr(0.2)

    def foto(self, ruta):
        carpeta = os.path.join(USER, 'ScreenShots', ID)
        antes = set(os.listdir(carpeta)) if os.path.isdir(carpeta) else set()
        self.tecla('SHOT', 0.5)
        time.sleep(0.5)
        nuevas = sorted(set(os.listdir(carpeta)) - antes) if os.path.isdir(carpeta) else []
        if not nuevas:
            raise RuntimeError('Dolphin no guardó la captura')
        shutil.copy(os.path.join(carpeta, nuevas[-1]), salida(ruta))
        return ruta

    def slot(self, n=1): return os.path.join(USER, 'StateSaves', f'{ID}.s0{n}')

    def guardar(self, ruta):
        if os.path.exists(self.slot()):
            os.remove(self.slot())
        self.tecla('SAVE1', 0.5)
        for _ in range(40):
            if os.path.exists(self.slot()) and time.time() - os.path.getmtime(self.slot()) < 30:
                time.sleep(0.5); break
            self.correr(0.25)
        else:
            raise RuntimeError('Dolphin no guardó el estado')
        ruta = salida(ruta)
        shutil.copy(self.slot(), ruta)
        return {'bytes': os.path.getsize(ruta)}

    def cargar(self, ruta):
        shutil.copy(os.path.expanduser(ruta), self.slot())
        self.tecla('LOAD1', 0.5)
        return 'ok'

    def leer_item(self, it):
        """[dir, n] → n bytes en hex. {"cadena": [a0, o1, o2, …], "n": N} → sigue punteros: dir = a0; por cada oi: dir = u32(dir) + oi; lee N bytes en dir
        (null si algún puntero es 0: la escena aún no está cargada)."""
        d = self.d
        if isinstance(it, dict):
            a = num(it['cadena'][0])
            for o in it['cadena'][1:]:
                p = d.read_u32(a)
                if p == 0: return None
                a = p + num(o)
            return d.read(a, it.get('n', 4)).hex()
        return d.read(num(it[0]), it[1]).hex()

    def traza(self, q):
        d = self.d
        bp = num(q['bp']); leer = q.get('leer', [])
        mandos = q.get('mandos', {})
        d.breakpoint(bp)
        try:
            with open(salida(q['out']), 'w') as f:
                for i in range(q['traza']):
                    if str(i) in mandos:
                        o = mandos[str(i)]; self.mando(o.get('k', 1)).cmd(o['mando'])
                    d._drain(); d._pending_stops.clear()
                    d.cont(); self.corriendo = True
                    d.wait_stop(q.get('timeout', 60)); self.corriendo = False
                    f.write(json.dumps({'i': i, 'pc': f'{d.pc():08x}', 'r1': d.cmd('p1'), 'r3': d.cmd('p3'),
                                        'leer': [self.leer_item(it) for it in leer]}) + '\n')
        finally:
            d.remove_breakpoint(bp)
        return {'cuadros': q['traza'], 'out': q['out']}

    def orden(self, q):
        d, r = self.d, {}
        if 'run' in q: self.correr(q['run'])
        if q.get('cont'): d.cont(); self.corriendo = True
        if q.get('stop'): self.parar()
        if 'mando' in q: r['mando'] = self.mando(q.get('k', 1)).cmd(q['mando'])
        if 'write' in q: d.write(num(q['write'][0]), bytes.fromhex(q['write'][1]))
        if 'read' in q: r['data'] = d.read(num(q['read'][0]), q['read'][1]).hex()
        if 'u32' in q: r['u32'] = f"{d.read_u32(num(q['u32'])):08x}"
        if 'setreg' in q:   # {"setreg": [n, valor]}: registro n (0–31 = r0–r31; 0x40 = pc) en la CPU detenida
            n, v = q['setreg']; r['setreg'] = d.cmd(f'P{n:x}={num(v) & 0xffffffff:08x}')
        if 'bp' in q and 'traza' not in q: d.breakpoint(num(q['bp']))
        if 'unbp' in q: d.remove_breakpoint(num(q['unbp']))
        if 'sondear' in q:   # {"sondear": s}: con la CPU corriendo, espera s segundos una parada (bp); si no llega, SIGUE corriendo
            try:
                r['stop'] = d.wait_stop(q['sondear']); self.corriendo = False
            except Exception as e:
                r['stop'] = None; self.corriendo = True
        if q.get('next'):
            d.cont(); self.corriendo = True
            r['stop'] = d.wait_stop(q.get('timeout', 60)); self.corriendo = False
        if q.get('regs'): r['regs'] = self.regs()
        if 'leer_ahora' in q: r['leer_ahora'] = [self.leer_item(it) for it in q['leer_ahora']]   # lo mismo que 'leer' de traza, una vez
        if 'volcar' in q: r['volcar'] = self.volcar(q['volcar'])
        if 'foto' in q: r['foto'] = self.foto(q['foto'])
        if 'guardar' in q: r['guardar'] = self.guardar(q['guardar'])
        if 'cargar' in q: r['cargar'] = self.cargar(q['cargar'])
        if 'traza' in q: r['traza'] = self.traza(q)
        if not self.corriendo and not r.get('regs'):
            try: r['pc'] = f'{d.pc():08x}'
            except Exception: pass
        r['corriendo'] = self.corriendo
        return r


def cliente(s, conn, lock):
    f = conn.makefile('rwb')
    for line in f:
        line = line.strip()
        if not line:
            continue
        try:
            q = json.loads(line)
            if q.get('quit'):
                f.write(b'{"bye":true}\n'); f.flush(); os._exit(0)
            with lock:
                r = s.orden(q)
        except Exception as e:  # una orden que falla no debe cortar la única conexión RSP
            r = {'error': repr(e)}
        f.write((json.dumps(r) + '\n').encode()); f.flush()


def main():
    a = sys.argv[1:]
    gdb = int(a[a.index('--gdb') + 1]) if '--gdb' in a else 2231
    ctl = int(a[a.index('--ctl') + 1]) if '--ctl' in a else 26850
    s = Sonda(gdb)
    srv = socket.socket(); srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind(('127.0.0.1', ctl)); srv.listen(4)
    print(f'sonda: GDB conectado ({s.d.status()}), órdenes en tcp/{ctl}', flush=True)
    lock = threading.Lock()
    while True:
        conn, _ = srv.accept()
        threading.Thread(target=cliente, args=(s, conn, lock), daemon=True).start()


if __name__ == '__main__':
    main()
