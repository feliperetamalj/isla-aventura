# SPDX-License-Identifier: GPL-3.0-or-later
# Isla Aventura (GPL-3.0) · ¿el audio del runtime suena a la velocidad y altura del original? Toma un tramo del volcado del runtime
# (WP_DUMP_AUDIO) y busca su mejor correlación con la pista de referencia (la música original, convertida fuera de git) estirando el tramo
# por varios factores: con el reloj de audio correcto el mejor factor es 1,000 (el modo determinista antes de audio/0002 daba ~0,2).
# Uso: python3 -I ritmo.py volcado.wav referencia.(wav|m4a) [desde_s=2] [largo_s=8]   (necesita ffmpeg y numpy)
import subprocess, sys
import numpy as np

TASA = 8000


def cargar(ruta):
    crudo = subprocess.run(['ffmpeg', '-v', 'error', '-i', ruta, '-ac', '1', '-ar', str(TASA), '-f', 'f32le', '-'],
                           check=True, capture_output=True).stdout
    return np.frombuffer(crudo, dtype=np.float32).astype(np.float64)


def mejor(tramo, ref):
    # correlación normalizada máxima del tramo contra todas las posiciones de la referencia (FFT)
    n = len(tramo)
    if len(ref) < n:
        return 0.0, 0
    t = (tramo - tramo.mean()) / (tramo.std() + 1e-12)
    m = 1 << int(np.ceil(np.log2(len(ref) + n)))
    corr = np.fft.irfft(np.fft.rfft(ref, m) * np.conj(np.fft.rfft(t, m)), m)[:len(ref) - n + 1]
    s1 = np.concatenate([[0], np.cumsum(ref)]); s2 = np.concatenate([[0], np.cumsum(ref * ref)])
    suma, suma2 = s1[n:] - s1[:-n], s2[n:] - s2[:-n]
    desv = np.sqrt(np.maximum(suma2 - suma * suma / n, 1e-12))
    c = corr / (desv * np.sqrt(n))   # correlación de Pearson del tramo con cada ventana de la referencia
    i = int(np.argmax(c))
    return float(c[i]), i


def main():
    volcado, referencia = sys.argv[1], sys.argv[2]
    desde, largo = (float(sys.argv[3]) if len(sys.argv) > 3 else 2.0), (float(sys.argv[4]) if len(sys.argv) > 4 else 8.0)
    v, r = cargar(volcado), cargar(referencia)
    tramo = v[int(desde * TASA):int((desde + largo) * TASA)]
    print(f'volcado {len(v) / TASA:.1f} s, referencia {len(r) / TASA:.1f} s, tramo {desde}–{desde + largo} s')
    filas = []
    for f in [0.2, 0.5, 0.95, 0.98, 0.99, 0.995, 1.0, 1.005, 1.01, 1.02, 1.05]:
        # f = cuánto más rápido suena el volcado que el original: se lleva el tramo a la velocidad original
        x = np.arange(0, len(tramo) - 1, f)
        estirado = np.interp(x, np.arange(len(tramo)), tramo)
        c, i = mejor(estirado, r)
        filas.append((c, f, i))
        print(f'  factor {f:.3f}: correlación {c:.3f} en {i / TASA:.2f} s de la referencia')
    c, f, i = max(filas)
    print(f'mejor: factor {f:.3f} (correlación {c:.3f})')


if __name__ == '__main__':
    main()
