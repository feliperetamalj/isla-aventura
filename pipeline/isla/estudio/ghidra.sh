#!/bin/bash
# Ghidra headless (Asus) para Wii Party SUPE01: analiza el DOL o un REL y vuelca C, funciones y cadenas.
#   ghidra.sh dol            → ~/WiiPartyRE/ghidra/out/asus/dol/{all.c,funcs.tsv,funcs.txt,strxref.txt}
#   ghidra.sh mr001          → …/asus/mr001/ (solo funciones del REL; base 0x802f8820 como GameCubeLoader)
#   ghidra.sh q <m> Script.java args…   consulta sobre un proyecto ya analizado (sin reanalizar)
# Nombres: ~/WiiPartyRE/ghidra/out/isla-re/nombres.tsv (nombres.py) se aplican antes del análisis.
# Basado en wiiparty-web-viejo/scripts/ghidra/rel.sh. Salidas fuera de git.
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"
G="${GHIDRA:-$HOME/ghidra/ghidra_12.2_PUBLIC}"
export JAVA_HOME="${JAVA_HOME:-$HOME/ghidra/jdk-25.0.5.1+2}"
export GHIDRA_HEADLESS_MAXMEM="${GHIDRA_HEADLESS_MAXMEM:-4G}"
RE="$HOME/WiiPartyRE"; ASUS="$RE/ghidra/asus"; OUTR="$RE/ghidra/out/asus"
NOMBRES="$RE/ghidra/out/isla-re/nombres.tsv"
R2=0x802fe900; R13=0x802fd440
SCR=/tmp/isla-re-ghidra-scripts; mkdir -p "$SCR"; cp -f "$AQUI"/ghidra/*.java "$SCR"/ 2>/dev/null || true
if [ "$1" = q ]; then
  M="$2"; S="$3"; shift 3
  PROG=$([ "$M" = dol ] && echo main.dol || echo "$M.rel")
  exec "$G/support/analyzeHeadless" "$ASUS/proj/$M" "$M" -process "$PROG" -noanalysis -readOnly \
    -scriptPath "$SCR" -postScript "$S" "$@" 2>&1 \
    | grep -v -E "^(INFO|WARN)  (Using|Loading|Opening|REPORT|HEADLESS|Headless|Class|Searching|Starting|Packed|Analysis|Program|Save|Processing|SCRIPT:|Initializing|Random|Trust|Trying)|^\s+/" \
    | sed -E 's/^INFO  [A-Za-z]+\.java> //; s/ \(GhidraScript\) *$//'
fi
M="${1%.rel}"
DIR="$ASUS/rel/$M"; PROJ="$ASUS/proj/$M"; OUT="$OUTR/$M"; LOG="$ASUS/logs/$M.log"
rm -rf "$DIR" "$PROJ"; mkdir -p "$DIR" "$PROJ" "$OUT" "$ASUS/logs"
ln "$RE/disc/sys/main.dol" "$DIR/main.dol"
# GameCubeLoader 1.3.2 en Ghidra 12.2 ya no acepta -loader-autoloadMaps false y abre un diálogo si no hay .map:
# un .map vacío lo evita (no trae símbolos).
printf '.text section layout\n' > "$DIR/main.map"; cp "$DIR/main.map" "$DIR/$M.map"
PRE="-preScript SetSDA.java $R2 $R13 -preScript SetGQR.java -preScript SaveRest.java"
if [ "$M" = dol ]; then
  IMPORT="$DIR/main.dol"; MIN=""
  PRE="$PRE -preScript SeedFuncs.java $RE/ghidra/dol-seeds.txt -preScript ApplyNames.java $NOMBRES"
else
  ln "$RE/x/rel/$M.rel" "$DIR/$M.rel"; IMPORT="$DIR/$M.rel"; MIN=0x802f8820
  PRE="$PRE -preScript ApplyNames.java $NOMBRES"
fi
echo "== $(date '+%F %T') $M" | tee "$LOG"
T0=$(date +%s)
nice -n 10 "$G/support/analyzeHeadless" "$PROJ" "$M" -import "$IMPORT" -overwrite \
  -scriptPath "$SCR" $PRE \
  -postScript CreateFuncs.java $MIN -postScript DumpAll.java "$OUT" $MIN >>"$LOG" 2>&1 \
  || { echo "falló: ver $LOG" >&2; tail -30 "$LOG" >&2; exit 1; }
echo "== $(date '+%F %T') $M listo en $(( $(date +%s) - T0 )) s" | tee -a "$LOG"
grep -E "ApplyNames:|SeedFuncs:|CreateFuncs:|DumpAll:" "$LOG" | sed 's/^.*> //' || true
rm -rf "$DIR"
