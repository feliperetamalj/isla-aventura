#!/usr/bin/env bash
# Arma los paquetes de Isla para el Pro, fuera de git: recomp (wasm principal + los REL que usa Isla) y disco (solo los archivos que usa
# Isla + manifiesto.json), según el catálogo de isla-re-astra (pipeline/isla/estudio/catalogo.py, sacado de DOL, REL y FST).
# Uso: empaquetar.sh [build=~/isla-recomp-build/u-web] [salida=~/wsr-assets-isla]  → <salida>/{recomp-isla,disco-isla}
#      TODO=1 empaquetar.sh …  → el juego completo (los 115 REL y el disco entero) en <salida>/{recomp-todo,disco-todo}
#      PISTAS=1 empaquetar.sh …  → agrega las pistas de rama (pistas.mjs) al principal y a los REL del paquete; desde la v5.6
# La instalación en el sitio se pide aparte: se entrega la carpeta con sus SHA256SUMS.
set -euo pipefail
U=${1:-$HOME/isla-recomp-build/u-web}; A=${2:-$HOME/wsr-assets-isla}; DISCO=$HOME/WiiPartyRE/disc
CAT=${CATALOGO:-$(cd "$(dirname "$0")/../../estudio" && pwd)/catalogo.py}
json() { python3 -c "import sys,json; print(json.dumps([l.strip() for l in sys.stdin if l.strip()]))"; }
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
if [ -n "${TODO:-}" ]; then
  N=todo; (cd "$DISCO" && find . -type f | sed 's|^\./||' | sort) > "$T/archivos.txt"; (cd "$U/rel" && ls *.wasm | sed 's/\.wasm$//') > "$T/wasm.txt"
else
  N=isla; python3 -B "$CAT" --archivos > "$T/archivos.txt"; python3 -B "$CAT" --wasm "$U/games/wiiparty/modules_index_isla.cpp" > "$T/wasm.txt"
fi
R=$A/recomp-$N; D=$A/disco-$N
rm -rf "$R" "$D"; mkdir -p "$R/rel" "$D"
cp "$U/wiiparty.js" "$U/wiiparty.wasm" "$R/"
# necesita.json: lo que el motor exige del navegador. Si usa SIMD, el sitio avisa a los navegadores viejos antes de bajarlo (web/app/isla/shell/motor.js)
OPT=${WASM_OPT:-$HOME/emsdk/upstream/bin/wasm-opt}
"$OPT" "$R/wiiparty.wasm" --all-features -o /dev/null 2>/dev/null || { echo "wasm-opt no pudo leer wiiparty.wasm: no se sabe si usa SIMD" >&2; exit 1; }
"$OPT" "$R/wiiparty.wasm" --all-features --disable-simd -o /dev/null >/dev/null 2>&1 || echo '["simd"]' > "$R/necesita.json"
while read -r m; do cp "$U/rel/$m.wasm" "$R/rel/"; done < "$T/wasm.txt"
# pistas de rama: solo una sección de metadatos, el código queda igual; va antes de comprimir y de sacar sumas
if [ -n "${PISTAS:-}" ]; then
  node "$(dirname "$0")/pistas.mjs" "$R" "$T/pistas"; cp "$T/pistas/wiiparty.wasm" "$R/"; cp "$T/pistas/rel"/*.wasm "$R/rel/"
fi
(cd "$R/rel" && ls *.wasm | sed 's/\.wasm$//' | json > lista.json)
while read -r f; do mkdir -p "$D/$(dirname "$f")"; ln "$DISCO/$f" "$D/$f"; done < "$T/archivos.txt"
# manifiesto {ruta: bytes}: el trabajador fija el largo de cada archivo sin pedir un HEAD (una ida y vuelta menos por archivo)
(cd "$D" && find . -type f ! -name 'manifiesto.json*' ! -name 'precarga.json*' -printf '%P\t%s\n' | sort | python3 -c "import sys,json; print(json.dumps({r: int(n) for r, n in (l.rstrip('\n').split('\t') for l in sys.stdin)}))" > manifiesto.json)
# precarga por escena (precarga.py): qué archivos lee cada REL al cargarse, sacado de los registros de las corridas nativas
# ARRANQUE=<registro de ISLA_LISTA>: además lo que se lee al abrir una partida nueva, hasta el tablero (precarga.py)
CORRIDAS=${CORRIDAS:-$HOME/isla-recomp-build/corridas}
ls "$CORRIDAS"/*/game.log >/dev/null 2>&1 && python3 -I "$(dirname "$0")/precarga.py" --manifiesto "$D/manifiesto.json" --disco "$D" ${ARRANQUE:+--arranque "$ARRANQUE"} "$CORRIDAS"/*/game.log > "$D/precarga.json"
# .br precomprimidos para lo que se pide entero (server/static.js los sirve si el navegador acepta br): el principal, los JSON y cada
# REL (el trabajador lo lee en un solo GET); el disco se lee por rangos y va sin comprimir
for f in "$R/wiiparty.wasm" "$R/wiiparty.js" "$R/rel/lista.json" "$D/manifiesto.json" $(ls "$D/precarga.json" 2>/dev/null) "$R/rel"/*.wasm; do
  brotli -q 9 -f -o "$f.br" "$f"
done
echo "recomp-$N: $(ls "$R/rel"/*.wasm | wc -l) REL, $(du -sh "$R" | cut -f1); disco-$N: $(wc -l < "$T/archivos.txt") archivos, $(du -sh "$D" | cut -f1)"
