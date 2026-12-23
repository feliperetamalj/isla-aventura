#!/usr/bin/env python3
# Compara el cuadro «inicio» de cada minijuego (web, Chrome GPU, ~/isla-verif/gpu2) con los 150 PNG de Dolphin (~/wsr-verdad/isla/fifo/mgNNN-inicio/png).
# Salida: ~/isla-verif/comparacion.json {mgNNN: {cuadro_web, mejor_dolphin, media, sobre8}} y pares en ~/isla-verif/pares/. Uso: cmp-lote.py [mg400 mg401 …]
import glob, json, os, re, subprocess, sys
S = os.path.expanduser("~/isla-verif"); V = os.path.expanduser("~/wsr-verdad/isla/fifo")
AQUI = os.path.dirname(os.path.abspath(__file__)); os.makedirs(f"{S}/pares", exist_ok=True)
sal = json.load(open(f"{S}/comparacion.json")) if os.path.exists(f"{S}/comparacion.json") else {}
for d in sorted(glob.glob(f"{S}/gpu2/chromium-mg*")):
    n = re.search(r"(mg\d+)", d)[1]
    if len(sys.argv) > 1 and n not in sys.argv[1:]: continue
    png = f"{V}/{n}-inicio/png"
    if not os.path.isdir(png) or len(os.listdir(png)) < 100: continue
    # «inicio denso» (gpu4: cuadros web cada 30 desde la carga +270) si existe; si no, el tercer cuadro de gpu2 (28 890 en la mayoría)
    web = sorted(glob.glob(f"{S}/gpu4/chromium-{n}*/f*.png")) or sorted(glob.glob(f"{d}/f*.png"))[2:3]
    mejor = None
    for w in web:
        r = subprocess.run(["python3", f"{AQUI}/comparar.py", w, png, f"/tmp/par-{n}.png"], capture_output=True, text=True, env={**os.environ, "PASO": "3"}).stdout
        m = re.search(r"mejor=(\S+) media=([\d.]+)/255 sobre8=([\d.]+)%", r)
        if m and (mejor is None or float(m[2]) < mejor[2]):
            mejor = (os.path.basename(w), m[1], float(m[2]), float(m[3])); os.replace(f"/tmp/par-{n}.png", f"{S}/pares/{n}-inicio.png")
    if mejor:
        sal[n] = {"web": mejor[0], "dolphin": mejor[1], "media": mejor[2], "sobre8": mejor[3], "candidatos": len(web)}; print(n, sal[n])
json.dump(sal, open(f"{S}/comparacion.json", "w"), indent=1)
