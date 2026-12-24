// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../../../../pipeline/isla/recomp/audio/comparar-wav.mjs', import.meta.url));

function wav({ tasa = 32000, cola = false, lista = false } = {}) {
  const bytes = 16008 * 4, declarados = cola ? 16000 * 4 : bytes;
  const b = Buffer.alloc(44 + bytes + (lista ? 12 : 0));
  b.write('RIFF');
  b.writeUInt32LE(36 + declarados + (lista ? 12 : 0), 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(2, 22);
  b.writeUInt32LE(tasa, 24);
  b.writeUInt32LE(tasa * 4, 28);
  b.writeUInt16LE(4, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(declarados, 40);
  if (lista) {
    b.write('LIST', 44 + bytes);
    b.writeUInt32LE(4, 48 + bytes);
    b.write('INFO', 52 + bytes);
  }
  return b;
}

test('El comparador incluye la cola de WP_DUMP_AUDIO y distingue tasa, longitud y contenido', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'isla-wav-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const a = join(dir, 'a.wav'), b = join(dir, 'b.wav');
  writeFileSync(a, wav({ cola: true }));
  function comparar(datos, codigo, mensaje) {
    writeFileSync(b, datos);
    const r = spawnSync(process.execPath, [cli, a, b], { encoding: 'utf8' });
    assert.equal(r.status, codigo, r.stderr || r.stdout);
    assert.match(r.stdout + r.stderr, mensaje);
  }
  comparar(wav({ lista: true }), 0, /16008 contra 16008.*IGUALES/);
  const distinto = wav({ cola: true });
  distinto[distinto.length - 1] = 1;
  comparar(distinto, 1, /primera diferencia en el cuadro 16007/);
  comparar(wav({ cola: true }).subarray(0, -4), 1, /primera diferencia en el cuadro 16007 por longitud/);
  comparar(wav({ tasa: 48000 }), 1, /Frecuencias distintas/);
  comparar(wav().subarray(0, -4), 1, /WAV truncado/);
  comparar(wav({ cola: true }).subarray(0, -1), 1, /PCM estéreo vacío o incompleto/);
  comparar(Buffer.concat([wav(), Buffer.alloc(16000 * 4)]), 1, /cola incompatible/);
});
