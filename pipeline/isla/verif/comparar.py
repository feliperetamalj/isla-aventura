#!/usr/bin/env python3
# Compara una captura del juego en la web (PNG) con los cuadros de Dolphin (carpeta de PNG 640×480): busca el cuadro de Dolphin con la menor diferencia media
# y da, a 640×480, la media por píxel (mayor diferencia absoluta entre rojo, verde y azul, de 0 a 255) y el % de píxeles > 8/255.
# Uso: comparar.py <web.png> <carpeta-dolphin> [salida-par.png]   (ImageMagick; sin dependencias de Python)
import glob, subprocess, sys, os
web, carpeta = sys.argv[1], sys.argv[2]
def media(a, b, tam=None, umbral=False):
    pre = ["-resize", f"{tam}!"] if tam else []
    cmd = ["convert", a, b, "-resize", "640x480!"] + pre + ["-compose", "difference", "-composite", "-separate", "-evaluate-sequence", "max"]
    m = float(subprocess.run(cmd + ["-format", "%[fx:mean*255]", "info:"], capture_output=True, text=True).stdout)
    if not umbral: return m
    p = float(subprocess.run(cmd + ["-threshold", "3.1%", "-format", "%[fx:mean*100]", "info:"], capture_output=True, text=True).stdout)
    return m, p
# Reducir el web a 640×480 una sola vez
tmp = f"/tmp/cmp-{os.getpid()}-web.png"
# el web dibuja 16:9 (640×360) con franjas negras en el lienzo de 640×480; el XFB de Dolphin es anamórfico (16:9 estirado a 640×480): recortar y estirar
subprocess.run(["convert", web, "-crop", "640x360+0+60", "+repage", "-resize", "640x480!", tmp], check=True)
frames = sorted(glob.glob(os.path.join(carpeta, "*.png")))
chicos = {}
pri = []
for f in frames[::int(os.environ.get("PASO", "2"))]:
    pri.append((media(tmp, f, "160x120"), f))
pri.sort()
mejor = None
for _, f in pri[:5]:
    m, p = media(tmp, f, None, True)
    if mejor is None or m < mejor[0]: mejor = (m, p, f)
print(f"mejor={os.path.basename(mejor[2])} media={mejor[0]:.2f}/255 sobre8={mejor[1]:.2f}%")
if len(sys.argv) > 3:
    subprocess.run(["convert", tmp, mejor[2], "+append", "-resize", "50%", sys.argv[3]], check=True)
os.remove(tmp)
