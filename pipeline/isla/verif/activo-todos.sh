#!/usr/bin/env bash
# Regenera ~/isla-verif/mgNNN[L]-activo.wpin de todos los minijuegos de la mitad A con activo.mjs (entrada del sitio), desde el cuadro de carga que da gpu2/chromium-resumen.json.
AQUI=$(cd "$(dirname "$0")" && pwd)
python3 - "$AQUI" <<'PY'
import json, os, re, subprocess, sys
for m in json.load(open(os.path.expanduser("~/isla-verif/gpu2/chromium-resumen.json")))["minijuegos"]:
    n = m["n"]; L = "L" if n.endswith("L") else ""; mg = n[2:].rstrip("L")
    f0 = next(int(x.split("@")[1]) for x in m["modulos"].split() if re.match(r"mg\d", x))
    subprocess.run(["python3", f"{sys.argv[1]}/armar-activo.py", mg, str(f0)] + ([L] if L else []), check=True)
PY
