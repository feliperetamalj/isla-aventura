#!/usr/bin/env python3
"""Compara dos WAV (Dolphin DumpAudio vs sitio/nativo) de Isla: alinea por envolvente y mide nivel, espectro y cortes.
Uso: python3 -I audio-cmp.py A.wav B.wav [--seg SEG_MAX_S=60] [--json out.json]
A = referencia (Dolphin), B = sitio. Ambos se pasan a mono 32 kHz (se remuestrea si hace falta).
Salida: desfase (s), RMS dBFS de cada uno, diferencia de nivel por ventana de 100 ms (media/p95),
energía por 6 bandas (dB, B-A), y listas de ventanas donde uno suena y el otro está mudo (cortes)."""
import sys, json, wave
import numpy as np
from scipy.signal import resample_poly, fftconvolve

def leer(p, seg):
    # lector propio: el WAV de Dolphin puede quedar con el tamaño de la cabecera en 0 si se cerró a la fuerza
    b = open(p, 'rb').read()
    ch, sr = int.from_bytes(b[22:24], 'little'), int.from_bytes(b[24:28], 'little')
    i = b.find(b'data', 12) + 8
    d = b[i:i + int(seg * sr) * ch * 2]
    d = d[:len(d) // (2 * ch) * 2 * ch]
    x = np.frombuffer(d, dtype='<i2').reshape(-1, ch).astype(np.float32) / 32768
    x = x.mean(1)
    if sr != 32000:
        from math import gcd
        g = gcd(sr, 32000); x = resample_poly(x, 32000 // g, sr // g).astype(np.float32)
    return x

def env(x, hop=3200):  # 100 ms
    n = len(x) // hop
    return np.sqrt((x[:n * hop].reshape(n, hop) ** 2).mean(1) + 1e-12)

def db(v): return 20 * np.log10(np.maximum(v, 1e-6))

def main():
    a = sys.argv[1:]; seg = 60.0; js = None
    if '--seg' in a: i = a.index('--seg'); seg = float(a[i + 1]); del a[i:i + 2]
    if '--json' in a: i = a.index('--json'); js = a[i + 1]; del a[i:i + 2]
    A, B = leer(a[0], seg), leer(a[1], seg)
    def primera(x): i = np.argmax(np.abs(x) > 1e-3); return i / 32000
    r = {'primera_no_nula_s': [round(primera(A), 3), round(primera(B), 3)]}
    ea, eb = env(A), env(B)
    n = min(len(ea), len(eb)); la, lb = db(ea[:n]), db(eb[:n])
    # desfase por correlación de envolventes (±5 s), en ventanas de 100 ms
    ca, cb = la - la.mean(), lb - lb.mean()
    cc = fftconvolve(ca, cb[::-1], mode='full'); lag = np.arange(-n + 1, n)
    m = np.abs(lag) <= 50; k = lag[m][np.argmax(cc[m])]
    r['desfase_s_B_respecto_A'] = round(-k * 0.1, 2)
    # alinear
    if k > 0: la2, lb2 = la[k:], lb[:n - k]
    else: la2, lb2 = la[:n + k], lb[-k:]
    m2 = min(len(la2), len(lb2)); la2, lb2 = la2[:m2], lb2[:m2]
    ok = (la2 > -60) | (lb2 > -60)
    d = (lb2 - la2)[ok]
    r['pico'] = [round(float(abs(A).max()), 3), round(float(abs(B).max()), 3)]   # saturación (zumbador «crujido» en Básquet)
    r['muestras_al_tope'] = [int((abs(A) >= 0.99).sum()), int((abs(B) >= 0.99).sum())]
    r['rms_dBFS'] = [round(float(db(np.sqrt((A ** 2).mean()))), 1), round(float(db(np.sqrt((B ** 2).mean()))), 1)]
    r['dif_nivel_dB'] = {'media': round(float(d.mean()), 2), 'p05': round(float(np.percentile(d, 5)), 2), 'p95': round(float(np.percentile(d, 95)), 2)} if len(d) else None
    r['correlacion_envolvente'] = round(float(np.corrcoef(la2, lb2)[0, 1]), 3) if m2 > 3 else None
    # cortes: uno suena (> -45 dBFS) y el otro mudo (< -70) en ventanas de 100 ms
    sa_sb = [round(float(i * 0.1), 1) for i in np.where((la2 > -45) & (lb2 < -70))[0]]
    sb_sa = [round(float(i * 0.1), 1) for i in np.where((lb2 > -45) & (la2 < -70))[0]]
    r['solo_A_suena_s'] = {'n': len(sa_sb), 'primeras': sa_sb[:12]}
    r['solo_B_suena_s'] = {'n': len(sb_sa), 'primeras': sb_sa[:12]}
    # bandas
    ed = [0, 100, 300, 1000, 3000, 8000, 16000]
    def bandas(x):
        s = np.abs(np.fft.rfft(x[:len(x) // 2 * 2])) ** 2; f = np.fft.rfftfreq(len(x) // 2 * 2, 1 / 32000)
        return [float(10 * np.log10(s[(f >= ed[i]) & (f < ed[i + 1])].sum() + 1e-9)) for i in range(6)]
    ba, bb = bandas(A[:32000 * 30]), bandas(B[:32000 * 30])
    r['bandas_Hz'] = ed
    r['bandas_dif_dB_B_menos_A'] = [round(y - x, 1) for x, y in zip(ba, bb)]
    print(json.dumps(r, ensure_ascii=False, indent=1))
    if js: json.dump(r, open(js, 'w'), ensure_ascii=False, indent=1)

main()
