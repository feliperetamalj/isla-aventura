#!/usr/bin/env python3
"""Mando virtual para Dolphin: servidor cemuhook/DSU (UDP 26760) + control por TCP (127.0.0.1:26761, una orden JSON por línea).

Dolphin (macOS, sin permisos especiales) lee este "DualShock" por UDP como dispositivo `DSUClient/0/wsr`; WiimoteNew.ini mapea
sus botones, el stick derecho (puntero IR) y el acelerómetro + giroscopio (IMU → MotionPlus) al Wii Remote 1, y Hotkeys.ini usa los
botones sobrantes para capturas, estados guardados y grabación (ver dolphin-config.sh). Formato del protocolo: DualShockUDPProto.h de
Dolphin (little endian, CRC32 sobre el paquete con el campo CRC en 0, longitud = tamaño − 16).

Órdenes (JSON por línea; respuesta: una línea JSON):
  {"press": ["A"], "ms": 120}             pulsa y suelta (A B 1 2 + - HOME UP DOWN LEFT RIGHT; hotkeys SHOT SAVE1 LOAD1 SAVE2 LOAD2 REC EXPORT)
  {"hold": {"B": true}}                   mantiene / suelta
  {"stick": [x, y]}                      stick izquierdo (Nunchuk) −1..1 (FIFA)
  {"ir": [x, y]}                          puntero: −1..1 (0,0 = centro de la pantalla)
  {"acc": [x, y, z]}                      acelerómetro en g, convención DSU (reposo apuntando a la pantalla: [0, -1, 0])
  {"gyro": [pitch, yaw, roll]}            °/s
  {"motion": [[ax,ay,az,gp,gy,gr,ms], …]} secuencia de muestras que se reproduce a 200 Hz y vuelve al reposo
  {"get": 1}                              estado actual
  {"quit": 1}
Uso: python3 wiimando.py [--udp 26760] [--ctl 26761] [--bind 127.0.0.1]
"""
import json
import os
import socket
import struct
import sys
import threading
import time
import zlib

UDP_PORT = 26760
CTL_PORT = 26761
MAC = bytes([0x02, 0x57, 0x53, 0x52, 0x00, 0x01])
SERVER_ID = 0x57535200

# botón → (campo analógico | bit en states1 | ps | touch)
DIGITAL1 = {'SHARE': 0x1, 'L3': 0x2, 'R3': 0x4, 'OPTIONS': 0x8}
ANALOG = ['dl', 'dd', 'dr', 'du', 'square', 'cross', 'circle', 'triangle', 'r1', 'l1', 'r2', 'l2']
# nombres del Wii Remote / hotkeys → control DSU
ALIAS = {
    'A': 'cross', 'B': 'circle', '1': 'square', '2': 'triangle', '+': 'OPTIONS', '-': 'SHARE', 'HOME': 'PS',
    'UP': 'du', 'DOWN': 'dd', 'LEFT': 'dl', 'RIGHT': 'dr',
    'C': 'l1', 'Z': 'r1', 'SHAKE': 'TOUCH',   # SHAKE: Nunchuk agitado (fifa-run.sh)
    'X': 'triangle', 'Y': 'square', 'L': 'l2', 'R': 'r2', 'ZL': 'l1', 'ZR': 'r1',   # Classic (fifa-run.sh, FIFA_EXT=Classic)
    'SHOT': 'L3', 'SAVE1': 'R3', 'LOAD1': 'TOUCH', 'SAVE2': 'l2', 'LOAD2': 'r2', 'REC': 'l1', 'EXPORT': 'r1',
}


class Estado:
    def __init__(self):
        self.lock = threading.Lock()
        self.held = set()           # controles DSU activos
        self.timers = []            # (t_fin, control)
        self.ir = [0.0, 0.0]
        self.stick = [0.0, 0.0]     # stick izquierdo (Nunchuk), −1..1
        self.acc = [0.0, -1.0, 0.0]
        self.gyro = [0.0, 0.0, 0.0]
        self.motion = []            # muestras pendientes [ax,ay,az,gp,gy,gr,restantes_ms]
        self.counter = 0
        self.t0 = time.time()
        self.clientes = {}          # (ip, puerto) → último registro


def crc_pack(payload: bytes) -> bytes:
    hdr = b'DSUS' + struct.pack('<HHII', 1001, len(payload), 0, SERVER_ID)
    pkt = bytearray(hdr + payload)
    struct.pack_into('<I', pkt, 8, zlib.crc32(bytes(pkt)) & 0xffffffff)
    return bytes(pkt)


def port_info(slot: int) -> bytes:
    con = slot == 0
    return crc_pack(struct.pack('<I', 0x100001) + bytes([slot, 2 if con else 0, 2 if con else 0, 2 if con else 0])
                    + (MAC if con else b'\0' * 6) + bytes([5 if con else 0, 0]))


def pad_data(st: Estado) -> bytes:
    with st.lock:
        st.counter += 1
        held = set(st.held)
        ir, acc, gyro, stick = list(st.ir), list(st.acc), list(st.gyro), list(st.stick)
        n = st.counter
    s1 = 0
    for k, bit in DIGITAL1.items():
        if k in held:
            s1 |= bit
    s2 = 0  # los botones de cara van por sus bytes analógicos (Dolphin los lee de ahí)
    an = bytes(255 if k in held else 0 for k in ANALOG)
    # sticks: izquierdo centrado; derecho = puntero IR (y invertido: 255 arriba)
    lx = int(round(128 + max(-1, min(1, stick[0])) * 127))
    ly = int(round(128 + max(-1, min(1, stick[1])) * 127))
    rx = int(round(128 + max(-1, min(1, ir[0])) * 127))
    ry = int(round(128 + max(-1, min(1, ir[1])) * 127))
    body = struct.pack('<I', 0x100002) + bytes([0, 2, 2, 2]) + MAC + bytes([5, 1]) + struct.pack('<I', n)
    body += bytes([s1, s2, 1 if 'PS' in held else 0, 1 if 'TOUCH' in held else 0, lx, ly, rx, ry]) + an
    body += struct.pack('<BBhh', 0, 0, 0, 0) * 2
    body += struct.pack('<Q', int((time.time() - st.t0) * 1e6))
    body += struct.pack('<ffffff', acc[0], acc[1], acc[2], gyro[0], gyro[1], gyro[2])
    assert len(body) == 84, len(body)
    return crc_pack(body)


def udp_loop(st: Estado, sock: socket.socket):
    sock.settimeout(0.005)
    next_send = time.time()
    while True:
        try:
            data, addr = sock.recvfrom(1024)
            if len(data) >= 20 and data[:4] == b'DSUC':
                mtype = struct.unpack_from('<I', data, 16)[0]
                if mtype == 0x100000:
                    sock.sendto(crc_pack(struct.pack('<IHH', 0x100000, 1001, 0)), addr)
                elif mtype == 0x100001:
                    cnt = struct.unpack_from('<I', data, 20)[0]
                    for i in range(min(cnt, 4)):
                        sock.sendto(port_info(data[24 + i]), addr)
                elif mtype == 0x100002:
                    with st.lock:
                        st.clientes[addr] = time.time()
        except socket.timeout:
            pass
        except OSError:
            pass
        now = time.time()
        if now >= next_send:
            next_send += 0.005  # 200 Hz
            tick(st, 5.0)
            pkt = pad_data(st)
            with st.lock:
                dests = [a for a, t in st.clientes.items() if now - t < 5.0]
            for a in dests:
                try:
                    sock.sendto(pkt, a)
                except OSError:
                    pass


def tick(st: Estado, ms: float):
    """Avanza temporizadores de pulsaciones y la secuencia de movimiento."""
    now = time.time()
    with st.lock:
        vivos = []
        for t_fin, c in st.timers:
            if now >= t_fin:
                st.held.discard(c)
            else:
                vivos.append((t_fin, c))
        st.timers = vivos
        if st.motion:
            m = st.motion[0]
            st.acc, st.gyro = m[0:3], m[3:6]
            m[6] -= ms
            if m[6] <= 0:
                st.motion.pop(0)
                if not st.motion:
                    st.acc, st.gyro = [0.0, -1.0, 0.0], [0.0, 0.0, 0.0]


def orden(st: Estado, o: dict) -> dict:
    with st.lock:
        if 'press' in o:
            ms = float(o.get('ms', 120)) / 1000
            for k in o['press']:
                c = ALIAS.get(str(k).upper(), k)
                st.held.add(c)
                st.timers.append((time.time() + ms, c))
        if 'hold' in o:
            for k, v in o['hold'].items():
                c = ALIAS.get(str(k).upper(), k)
                (st.held.add if v else st.held.discard)(c)
        if 'ir' in o:
            st.ir = [float(o['ir'][0]), float(o['ir'][1])]
        if 'stick' in o:
            st.stick = [float(o['stick'][0]), float(o['stick'][1])]
        if 'acc' in o:
            st.acc = [float(v) for v in o['acc']]
        if 'gyro' in o:
            st.gyro = [float(v) for v in o['gyro']]
        if 'motion' in o:
            st.motion = [[float(v) for v in m[:6]] + [float(m[6])] for m in o['motion']]
        return {'ok': True, 'held': sorted(st.held), 'ir': st.ir, 'stick': st.stick, 'acc': st.acc, 'gyro': st.gyro,
                'motion_pendiente': len(st.motion), 'clientes': len(st.clientes), 'paquetes': st.counter}


def ctl_loop(st: Estado, port: int):
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind(('127.0.0.1', port))
    srv.listen(4)
    while True:
        conn, _ = srv.accept()
        # Un hilo por cliente: correr.py mantiene su conexión abierta toda la corrida y sonda.trazar abría otra para los botones
        # (`mando_por_cuadro`); con un solo bucle la segunda nunca se atendía y wiictl vencía a los 5 s (BITACORA 04:54–04:56).
        threading.Thread(target=ctl_cliente, args=(st, conn), daemon=True).start()


def ctl_cliente(st: Estado, conn):
    f = conn.makefile('rwb')
    try:
        for line in f:
            line = line.strip()
            if not line:
                continue
            try:
                o = json.loads(line)
                if o.get('quit'):
                    f.write(b'{"ok":true,"bye":true}\n'); f.flush()
                    os._exit(0)
                r = orden(st, o)
            except Exception as e:  # noqa
                r = {'ok': False, 'error': str(e)}
            f.write((json.dumps(r) + '\n').encode()); f.flush()
    except (BrokenPipeError, ConnectionResetError):
        pass
    finally:
        conn.close()


def main():
    udp, ctl = UDP_PORT, CTL_PORT
    args = sys.argv[1:]
    if '--udp' in args:
        udp = int(args[args.index('--udp') + 1])
    if '--ctl' in args:
        ctl = int(args[args.index('--ctl') + 1])
    # Isla (Asus): Dolphin corre en Windows y el mando en WSL; --bind <ip> = la IP de WSL (eth0) para que el DSU de Windows lo alcance
    bind = args[args.index('--bind') + 1] if '--bind' in args else '127.0.0.1'
    st = Estado()
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    sock.bind((bind, udp))
    threading.Thread(target=udp_loop, args=(st, sock), daemon=True).start()
    print(f'wiimando: DSU en udp/{udp}, control en tcp/{ctl}', flush=True)
    ctl_loop(st, ctl)


if __name__ == '__main__':
    main()
