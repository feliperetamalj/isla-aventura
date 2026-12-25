// Comprueba las importaciones estáticas del motor y los mandos sin ejecutar el juego.
// node --experimental-vm-modules pipeline/isla/estudio/probar_imports.mjs <raíz extraída por git archive>
import { readFileSync } from 'node:fs';
import { resolve, dirname, relative } from 'node:path';
import { SourceTextModule } from 'node:vm';

const app = resolve(process.argv[2] ?? '.', 'web/app');
const vistos = new Set();
function visitar(archivo, origen) {
  if (vistos.has(archivo)) return;
  vistos.add(archivo);
  let fuente;
  try {
    fuente = readFileSync(archivo, 'utf8');
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    console.error('Falta', relative(app, archivo), origen ? 'importado por ' + relative(app, origen) : '');
    process.exitCode = 1;
    return;
  }
  const modulo = new SourceTextModule(fuente, { identifier: archivo });
  for (const ruta of modulo.dependencySpecifiers) visitar(resolve(dirname(archivo), ruta), archivo);
}

for (const archivo of ['recomp/isla.js', 'recomp/trabajador.js', 'input/entrada.js'])
  visitar(resolve(app, 'isla', archivo));
if (!process.exitCode) console.log(vistos.size, 'módulos de Isla comprobados');
