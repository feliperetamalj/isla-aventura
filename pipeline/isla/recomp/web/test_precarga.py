# SPDX-License-Identifier: GPL-3.0-or-later
"""Regresión de la precarga con registros ficticios, sin necesitar el disco."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


class Precarga(unittest.TestCase):
    def test_variante_de_la_escena_ausente_en_el_registro(self):
        with tempfile.TemporaryDirectory() as carpeta:
            registro = Path(carpeta) / 'game.log'
            registro.write_text('module loaded modules: mg900\ndisc read 64 bytes from /disco/files/mg900/base in 1 ms\n')
            manifiesto = Path(carpeta) / 'manifiesto.json'
            manifiesto.write_text(json.dumps({'files/mg900/base': 64, 'files/mg900/variante': 64,
                                              'files/mg900/grande': 65, 'files/mg901/otra': 32}))
            generador = Path(__file__).with_name('precarga.py')
            listas = json.loads(subprocess.check_output([sys.executable, generador, registro,
                                                         '--manifiesto', manifiesto, '--tope', '64']))
        self.assertEqual(listas['mg900'], ['files/mg900/base', 'files/mg900/variante'])

    def test_escenas_con_codigo_compartido(self):
        def leer(ruta, bytes_leidos=96):
            return f'disc read {bytes_leidos} bytes from /disco/files/{ruta} in 1 ms\n'

        def escena(nombre, descarga=''):
            return ('module loaded modules: menu\n' + leer('rel/inst.rel.lz')
                    + descarga + leer(f'controles/{nombre}') + 'module loaded modules: inst\n'
                    + leer(f'cartel/{nombre}') + leer(f'rel/{nombre}.rel.lz')
                    + leer('rel/mg999.rel.lz', 4)  # relleno del archivo anterior
                    + leer(f'efecto/{nombre}') + descarga
                    + 'module loaded modules: mg901\n' + leer(f'fondo/{nombre}'))

        with tempfile.TemporaryDirectory() as carpeta:
            registro = Path(carpeta) / 'game.log'
            registro.write_text(escena('mg900') + escena('mg901')
                                + escena('mg902', 'module loaded modules: (none)\n'))
            generador = Path(__file__).with_name('precarga.py')
            listas = json.loads(subprocess.check_output([sys.executable, generador, registro]))

        juegos = {'mg900', 'mg901', 'mg902'}
        self.assertEqual({k for k in listas if k.startswith('mg')}, juegos)
        for juego in juegos:
            for recurso in ('controles', 'cartel', 'efecto', 'fondo'):
                self.assertIn(f'files/{recurso}/{juego}', listas[juego])
            for otro in juegos - {juego}:
                self.assertNotIn(f'files/fondo/{otro}', listas[juego])


if __name__ == '__main__':
    unittest.main()
