#!/usr/bin/env bash
# Arma los paquetes de Isla para el Pro, fuera de git: recomp (wasm principal + los REL que usa Isla) y disco (solo los archivos que usa
# Isla + manifiesto.json), según el catálogo de isla-re-astra (pipeline/isla/estudio/catalogo.py, sacado de DOL, REL y FST).
# Uso: empaquetar.sh [build=~/isla-recomp-build/u-web] [salida=~/wsr-assets-isla]  → <salida>/{recomp-isla,disco-isla}
# Instalar: zsh ~/wsr/isla/instalar-pro.sh <salida>/recomp-isla recomp ; … <salida>/disco-isla disco
set -euo pipefail
U=${1:-$HOME/isla-recomp-build/u-web}; A=${2:-$HOME/wsr-assets-isla}; DISCO=$HOME/WiiPartyRE/disc
CAT=${CATALOGO:-$(cd "$(dirname "$0")/../../estudio" && pwd)/catalogo.py}
json() { python3 -c "import sys,json; print(json.dumps([l.strip() for l in sys.stdin if l.strip()]))"; }
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
python3 -B "$CAT" --archivos > "$T/archivos.txt"
python3 -B "$CAT" --wasm "$U/games/wiiparty/modules_index_isla.cpp" > "$T/wasm.txt"
rm -rf "$A/recomp-isla" "$A/disco-isla"; mkdir -p "$A/recomp-isla/rel" "$A/disco-isla"
cp "$U/wiiparty.js" "$U/wiiparty.wasm" "$A/recomp-isla/"
while read -r m; do cp "$U/rel/$m.wasm" "$A/recomp-isla/rel/"; done < "$T/wasm.txt"
(cd "$A/recomp-isla/rel" && ls *.wasm | sed 's/\.wasm$//' | json > lista.json)
while read -r f; do mkdir -p "$A/disco-isla/$(dirname "$f")"; ln "$DISCO/$f" "$A/disco-isla/$f"; done < "$T/archivos.txt"
(cd "$A/disco-isla" && find . -type f | sed 's|^\./||' | sort | json > manifiesto.json)
# .br precomprimidos para lo que se pide entero (server/static.js los sirve si el navegador acepta br); los REL y el disco se leen
# por rangos y van sin comprimir
for f in "$A/recomp-isla/wiiparty.wasm" "$A/recomp-isla/wiiparty.js" "$A/recomp-isla/rel/lista.json" "$A/disco-isla/manifiesto.json"; do
  brotli -q 9 -f -o "$f.br" "$f"
done
echo "recomp-isla: $(ls "$A/recomp-isla/rel"/*.wasm | wc -l) REL, $(du -sh "$A/recomp-isla" | cut -f1); disco-isla: $(wc -l < "$T/archivos.txt") archivos, $(du -sh "$A/disco-isla" | cut -f1)"
