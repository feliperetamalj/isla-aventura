#!/usr/bin/env node
// Puente WSL → Dolphin de Windows para el stub GDB (y cualquier puerto TCP). El firewall de Windows bloquea a dolphin.exe desde la red
// de WSL (regla de bloqueo, sin permisos de administrador para cambiarla) y 127.0.0.1 de WSL no ve el de Windows. Como hace
// ~/wsr/chrome-win.mjs: se abre un puerto en el 127.0.0.1 de WSL y cada conexión pasa por un node.exe de Windows (stdin/stdout)
// que conecta al 127.0.0.1 de Windows. El puerto de WSL DEBE ser otro que el de Windows: wslrelay refleja en el 127.0.0.1 de Windows
// todo puerto abierto en WSL y taparía al de Dolphin (el relé se conectaría a sí mismo en bucle).
// Uso: node puente.mjs [puertoWSL=2231] [puertoWindows=2230]   (queda corriendo; lo lanza run.sh)
import { spawn } from 'node:child_process';
import net from 'node:net';

const NODE_EXE = process.env.NODE_WIN ?? '/mnt/c/Program Files/nodejs/node.exe';
const port = +(process.argv[2] ?? 2231), destino = +(process.argv[3] ?? 2230);
const server = net.createServer((sock) => {
  const relay = spawn(NODE_EXE, ['-e', `const s=require('net').connect(${destino},'127.0.0.1');process.stdin.pipe(s);s.pipe(process.stdout);s.on('error',()=>process.exit());s.on('close',()=>process.exit());process.stdin.on('end',()=>s.end())`],
    { stdio: ['pipe', 'pipe', 'ignore'] });
  sock.pipe(relay.stdin); relay.stdout.pipe(sock);
  const fin = () => { try { sock.destroy(); } catch {} try { relay.kill(); } catch {} };
  sock.on('error', fin); sock.on('close', fin); relay.on('exit', fin); relay.stdin.on('error', () => {});
});
server.on('error', (e) => { console.error(`puente: no pude abrir 127.0.0.1:${port}: ${e.message}`); process.exit(1); });
server.listen(port, '127.0.0.1', () => console.log(`puente: 127.0.0.1:${port} (WSL) → 127.0.0.1:${destino} (Windows)`));
