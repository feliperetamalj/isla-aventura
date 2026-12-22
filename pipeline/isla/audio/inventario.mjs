// isla-sonido: inventario del sonido de Wii Party (SUPE01) → JSON de nombres/ids/conteos en stdout (sin datos del disco).
//   node pipeline/isla/audio/inventario.mjs [carpeta sound del disco = ~/WiiPartyRE/disc/files/sound]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseBrsar } from '../../audio/brsar.js';

const SND = process.argv[2] ?? path.join(os.homedir(), 'WiiPartyRE/disc/files/sound');
const out = {};
for (const f of ['wp_sound.brsar', 'McVoice.brsar']) {
  const ar = parseBrsar(fs.readFileSync(path.join(SND, f)));
  const porTipo = {};
  for (const s of ar.sounds) porTipo[s.type] = (porTipo[s.type] ?? 0) + 1;
  out[f] = {
    version: ar.version.toString(16), sonidos: ar.sounds.length, porTipo, bancos: ar.banks.length, jugadores: ar.players.map((p) => [p.name, p.playableSoundCount]),
    archivos: ar.files.length, grupos: ar.groups.length,
    externos: ar.files.filter((x) => x.extPath).length,
  };
}
console.log(JSON.stringify(out, null, 1));
