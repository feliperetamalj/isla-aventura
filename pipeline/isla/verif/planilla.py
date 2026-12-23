#!/usr/bin/env python3
# Vuelca los resultados de ~/isla-verif/multi (e2e-isla-multi.mjs) a las filas de docs/isla/VERIFICACION.md de la mitad A. Uso: planilla.py [--aplicar]
# Cada columna se marca solo con lo que hay medido; las notas de otras sesiones se conservan y se agrega la mía.
import json, os, re, subprocess, sys
S = os.path.expanduser("~/isla-verif")
MD = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../../docs/isla/VERIFICACION.md")
ch = {m["n"]: m for m in json.load(open(f"{S}/multi/chromium-resumen.json"))["minijuegos"]}
wk = {m["n"]: m for m in json.load(open(f"{S}/multi/webkit-resumen.json"))["minijuegos"]} if os.path.exists(f"{S}/multi/webkit-resumen.json") else {}
extra = json.load(open(f"{S}/planilla-extra.json")) if os.path.exists(f"{S}/planilla-extra.json") else {}   # {mgNNN: {"celdas": {col: texto}, "nota": texto}}
npila = {}   # nativo de pila única (nativo-pila.sh): {mgNNN: (carga, resultados, errores, "huellas nativo=wasm a/b")}
if os.path.exists(f"{S}/nativo-pila.txt"):
    for l in open(f"{S}/nativo-pila.txt"):
        m = re.match(r"(mg\d+)L? .*carga=(\w+) resultados=(\w+).*errores=(\d+) \| (.*)$", l)
        if m: npila[m[1]] = m.groups()[1:]
def iguales(n):
    a, b = f"{S}/multi/chromium-{n}/huellas.txt", f"{S}/multi/webkit-{n}/huellas.txt"
    if not (os.path.exists(a) and os.path.exists(b)): return None
    la, lb = open(a).read().split(), open(b).read().split()
    k = min(len(la), len(lb)) // 2
    return sum(la[2 * i:2 * i + 2] == lb[2 * i:2 * i + 2] for i in range(k)), k
def carga(m):
    return next(int(x.split("@")[1]) for x in m["modulos"].split() if re.match(r"mg\d", x))
filas = open(MD).read().split("\n")
for i, l in enumerate(filas):
    m = re.match(r"\| (mg\d+) · ([^|]+)\|(.*)\|$", l)
    if not m or m[1] not in ch: continue
    n, nombre, resto = m[1], m[2].strip(), [c.strip() for c in m[3].split("|")]
    if len(resto) != 6: continue
    c = dict(ch[n]); ig = iguales(n)
    c.update(extra.get(n, {}).get("datos", {}))   # datos de corridas posteriores (guion largo)
    ok = c["resultados"] is not None and ig and ig[0] == ig[1]
    if extra.get(n, {}).get("datos"): ig = None; ok = c["resultados"] is not None and bool(extra[n].get("web2"))   # guion largo: huellas solo de la corrida larga (sin WebKit)
    nota = f"isla-verif-a 23-12: Juego libre (1 humano + 3 CPU), wasm u-web 22-12 23:17. Carga ≈ cuadro {carga(c)}"
    if c["resultados"] is not None:
        nota += f", resultados ≈ {c['resultados']}; Chromium = WebKit en {ig[0]}/{ig[1]} huellas." if ig else f", resultados ≈ {c['resultados']}."
    else:
        nota += f"; no llegó a resultados en {c['hasta']} cuadros (en estudio)."
    if n in npila:
        cg, rs, er, hu = npila[n]
        nota += f" Nativo (pila única, 115 REL): carga={cg}, resultados={rs}, {er} errores; {hu}."
    e = extra.get(n, {})
    if e.get("nota"): nota += " " + e["nota"]
    cel = {0: "OK" if ok else resto[0]}
    for k, v in e.get("celdas", {}).items(): cel[int(k)] = v
    for k, v in cel.items(): resto[k] = v
    previo = re.sub(r"\s*isla-verif-a 23-12:.*$", "", resto[5]).strip() or "—"   # idempotente: reemplaza mi nota anterior
    resto[5] = nota if previo in ("—", "") else previo + " " + nota
    filas[i] = f"| {n} · {nombre} | " + " | ".join(resto) + " |"
nuevo = "\n".join(filas)
if "--aplicar" in sys.argv: open(MD, "w").write(nuevo); print("planilla actualizada")
else: print("\n".join(f for f in filas if "isla-verif-a" in f)[:3000])
