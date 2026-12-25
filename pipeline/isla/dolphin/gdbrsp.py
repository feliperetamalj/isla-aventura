#!/usr/bin/env python3
"""Cliente mínimo del protocolo GDB remoto (RSP) para el stub GDB de Dolphin (Source/Core/Core/PowerPC/GDBStub.cpp).

Sin gdb: solo sockets. Sirve para el banco de la verdad de Espada (ROADMAP-1a1.md F0): leer y escribir la RAM del juego
(MEM1 0x80000000–0x817fffff), poner puntos de ruptura por cuadro y continuar. Dolphin se lanza con
`-C Dolphin.General.GDBPort=<puerto> -C Dolphin.Interface.DebugModeEnabled=True` (dolphin-run.sh): al arrancar el juego el CPU espera
la conexión, y sin DebugModeEnabled el JIT ignora los puntos de ruptura. Medido en el Pro: ~1300 lecturas de 256 B/s, ~7 paradas/s con un
punto de ruptura en una función caliente (la emulación se frena mientras está detenida; el determinismo no cambia).

Uso rápido:
    from gdbrsp import Dolphin
    d = Dolphin('127.0.0.1', 2159)
    d.read(0x806f5ff0, 4)            # bytes
    d.read_u32(0x806f5ff0)
    d.write(0x80000000, b'...')
    d.breakpoint(0x805f4990); d.cont(); d.wait_stop()   # para en la siguiente ejecución
    d.step()

OJO: el stub de Dolphin admite UN solo cliente y se apaga al desconectarse (hay que relanzar Dolphin): el grabador
mantiene una conexión larga.

Protocolo: paquete `$<datos>#<suma>` con suma = suma de bytes mod 256 en hex; el receptor responde `+`. Lecturas `m<addr>,<len>`
(hex big-endian de los bytes), escrituras `M<addr>,<len>:<hex>`, puntos de ruptura `Z0,<addr>,4` / `z0,<addr>,4`, continuar `c`,
paso `s`, estado `?`, registros `g`/`p<n>`.
"""
import socket
import os
import json
import struct
import time


class RspError(Exception):
    pass


class Dolphin:
    def __init__(self, host='127.0.0.1', port=2159, timeout=10.0, retries=30):
        self.host, self.port, self.timeout = host, port, timeout
        self._tracepath = os.environ.get("DOLPHIN_RSP_RAW_LOG")
        self.sock = None
        last = None
        for _ in range(retries):
            try:
                self.sock = socket.create_connection((host, port), timeout=timeout)
                break
            except OSError as e:
                last = e
                time.sleep(0.5)
        if self.sock is None:
            raise RspError(f'no se pudo conectar al stub GDB de Dolphin en {host}:{port}: {last}')
        self.sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        self.sock.settimeout(timeout)
        self._buf = b''
        self._pending_stops = []
        # Dolphin manda `+` al conectar en algunas versiones; lo vaciamos sin bloquear
        self.sock.setblocking(False)
        try:
            self._buf += self.sock.recv(4096)
        except (BlockingIOError, OSError):
            pass
        self.sock.setblocking(True)
        self.sock.settimeout(timeout)
        self._buf = self._buf.lstrip(b'+')

    # ---- capa de paquetes ----
    @staticmethod
    def _checksum(data: bytes) -> int:
        return sum(data) & 0xff

    def _trace(self, direction, payload):
        path = getattr(self, '_tracepath', None)
        if path:
            with open(path, 'a') as log:
                log.write(json.dumps({'time':time.monotonic(),'direction':direction,'payload':payload})+'\n')

    def _send(self, payload: str):
        self._trace('send',payload)
        data = payload.encode()
        pkt = b'$' + data + b'#' + f'{self._checksum(data):02x}'.encode()
        self.sock.sendall(pkt)
        # ACK belongs to this command. A preceding async stop is not its reply.
        while True:
            ack = self._recv_raw(1)
            if ack == b'-':
                self.sock.sendall(pkt)
            elif ack == b'$':
                self._buf = b'$' + self._buf
                pending = self._recv_packet()
                if pending.startswith(('T', 'S', 'W', 'X')):
                    self._pending_stops.append(pending)
                elif pending:
                    raise RspError(f'respuesta pendiente antes del ACK: {pending!r}')
            elif ack == b'+':
                return
            else:
                raise RspError(f'sin ACK (recibí {ack!r})')

    def _recv_raw(self, n: int) -> bytes:
        while len(self._buf) < n:
            chunk = self.sock.recv(65536)
            if not chunk:
                raise RspError('conexión cerrada por Dolphin')
            self._buf += chunk
        out, self._buf = self._buf[:n], self._buf[n:]
        return out

    def _recv_packet(self, timeout=None) -> str:
        # Keep the entire incomplete packet in _buf across socket timeouts.
        if timeout is not None:
            self.sock.settimeout(timeout)
        try:
            while True:
                begin = self._buf.find(b'$')
                if begin >= 0:
                    self._buf = self._buf[begin:]
                    end = self._buf.find(b'#', 1)
                    if end >= 0 and len(self._buf) >= end + 3:
                        data = self._buf[1:end]
                        checksum = int(self._buf[end + 1:end + 3], 16)
                        self._buf = self._buf[end + 3:]
                        if checksum != self._checksum(data):
                            self.sock.sendall(b'-')
                            raise RspError('suma de verificación incorrecta')
                        self.sock.sendall(b'+')
                        self._trace('recv',data.decode())
                        return data.decode()
                else:
                    self._buf = b''  # only ACK bytes, never a partial packet
                chunk = self.sock.recv(65536)
                if not chunk:
                    raise RspError('conexión cerrada por Dolphin')
                self._buf += chunk
        finally:
            if timeout is not None:
                self.sock.settimeout(self.timeout)

    def cmd(self, payload: str, timeout=None) -> str:
        self._send(payload)
        while True:
            result = self._recv_packet(timeout)
            if payload != '?' and result.startswith(('T', 'S', 'W', 'X')):
                self._pending_stops.append(result)
                continue
            return result

    # ---- memoria ----
    def read(self, addr: int, n: int) -> bytes:
        out = b''
        while n > 0:
            k = min(n, 0x1000)   # el stub de Dolphin admite hasta ~4999 B por lectura (búfer RSP de 10000 caracteres); con 0x400 el volcado de 80 MB tardaba 256 s
            r = ''
            for intento in range(20):
                r = self.cmd(f'm{addr:08x},{k:x}')
                if r:
                    break
                time.sleep(0.05)  # tras una interrupción el CPU tarda en quedar detenido y el stub responde vacío
            if len(r) == 3 and r.startswith('E'):  # error `Exx` (los datos en hex también pueden empezar por E)
                raise RspError(f'lectura {addr:08x}: {r}')
            b = bytes.fromhex(r)
            out += b
            addr += len(b)
            n -= len(b)
            if not b:
                raise RspError('lectura vacía')
        return out

    def write(self, addr: int, data: bytes):
        for i in range(0, len(data), 0x200):
            chunk = data[i:i + 0x200]
            r = self.cmd(f'M{addr + i:08x},{len(chunk):x}:{chunk.hex()}')
            if r != 'OK':
                raise RspError(f'escritura {addr + i:08x}: {r}')

    def read_u32(self, addr): return struct.unpack('>I', self.read(addr, 4))[0]
    def read_s32(self, addr): return struct.unpack('>i', self.read(addr, 4))[0]
    def read_f32(self, addr): return struct.unpack('>f', self.read(addr, 4))[0]
    def read_f32s(self, addr, n): return list(struct.unpack(f'>{n}f', self.read(addr, 4 * n)))
    def write_u32(self, addr, v): self.write(addr, struct.pack('>I', v))
    def write_f32(self, addr, v): self.write(addr, struct.pack('>f', v))
    def write_f32s(self, addr, vals): self.write(addr, struct.pack(f'>{len(vals)}f', *vals))

    # ---- ejecución ----
    def status(self) -> str: return self.cmd('?')

    def breakpoint(self, addr: int, kind=4):
        r = self.cmd(f'Z0,{addr:08x},{kind}')
        if r != 'OK':
            raise RspError(f'Z0 {addr:08x}: {r}')

    def remove_breakpoint(self, addr: int, kind=4):
        r = self.cmd(f'z0,{addr:08x},{kind}')
        if r != 'OK':
            raise RspError(f'z0 {addr:08x}: {r}')

    def cont(self):
        """Continúa sin esperar la respuesta (llega con wait_stop)."""
        self._send('c')

    def wait_stop(self, timeout=60.0) -> str:
        """Espera el paquete de parada (S05/T05…) tras cont()."""
        st = self._next_stop(timeout)
        time.sleep(0.02)
        self._drain(reference_stop=st)
        return st

    def step(self) -> str:
        return self.cmd('s')

    def interrupt(self, timeout=10.0) -> str:
        """Interrumpe el CPU en marcha (Ctrl-C del protocolo, byte 0x03) y devuelve el paquete de parada."""
        self.sock.sendall(b'\x03')
        st = self._next_stop(timeout)
        time.sleep(0.05)
        self._drain(reference_stop=st)
        return st

    def _next_stop(self, timeout):
        while True:
            st = self._pending_stops.pop(0) if self._pending_stops else self._recv_packet(timeout)
            if st.startswith(('T', 'S', 'W', 'X')):
                return st
            if st:
                raise RspError(f'paquete no es parada: {st!r}')
            # Upstream Ctrl-C may also send an empty reply; it is not a stop.

    def _drain(self, reference_stop=None):
        """Descarta paquetes pendientes (paradas repetidas que manda Dolphin tras una interrupción)."""
        self.sock.setblocking(False)
        try:
            while True:
                chunk = self.sock.recv(65536)
                if not chunk:
                    break
                self._buf += chunk
        except (BlockingIOError, OSError):
            pass
        finally:
            self.sock.setblocking(True)
            self.sock.settimeout(self.timeout)
        # Deduplicate only the identical paused state, never another PC/payload.
        while b'$' in self._buf:
            i = self._buf.index(b'$'); j = self._buf.find(b'#', i)
            if j < 0 or len(self._buf) < j + 3:
                break
            packet = self._recv_packet()
            if packet.startswith(('T', 'S', 'W', 'X')) and packet != reference_stop:
                self._pending_stops.append(packet)
            elif packet == reference_stop:
                self._trace('duplicate_while_paused',packet)
            elif packet and packet != reference_stop:
                raise RspError(f'respuesta no solicitada al drenar: {packet!r}')
        self._buf = self._buf.lstrip(b'+')

    @staticmethod
    def pc_from_stop(st: str) -> int:
        """PC a partir de un paquete de parada `T05 40:xxxxxxxx;…` (registro 0x40 = PC)."""
        for part in st[3:].split(';'):
            if part.startswith('40:'):
                return int(part[3:], 16)
        return -1

    def registers(self) -> bytes:
        return bytes.fromhex(self.cmd('g'))

    def pc(self) -> int:
        # PowerPC: el stub de Dolphin manda 32 GPR, 32 FPR (64 bits), PC, MSR, CR, LR, CTR, XER, FPSCR… en `g`; `p40` = PC
        r = self.cmd('p40')
        if r.startswith(('T', 'S')) and ':' in r:
            return self.pc_from_stop(r)
        try:
            return int(r, 16)
        except ValueError:
            return -1

    def close(self):
        try:
            self.sock.close()
        except OSError:
            pass


if __name__ == '__main__':
    import argparse
    ap = argparse.ArgumentParser(description='Prueba del stub GDB de Dolphin: lee una palabra y mide la tasa de lectura')
    ap.add_argument('--host', default='127.0.0.1')
    ap.add_argument('--port', type=int, default=2159)
    ap.add_argument('--addr', type=lambda s: int(s, 16), default=0x80000000)
    a = ap.parse_args()
    d = Dolphin(a.host, a.port)
    print('estado:', d.status())
    print(f'{a.addr:08x} =', d.read(a.addr, 16).hex())
    t0 = time.time()
    for _ in range(100):
        d.read(a.addr, 0x100)
    dt = time.time() - t0
    print(f'100 lecturas de 256 B: {dt:.3f} s ({100 / dt:.0f}/s)')
