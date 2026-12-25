#!/bin/zsh
# Compuerta de determinismo del banco (como la de Tanques): el mismo estado corrido 2 veces con el intérprete y 1 con el JIT debe dar la MISMA traza.
#   zsh determinismo.sh <estado.sav> [cuadros=120]   → ~/wsr-verdad/isla/trazas/det-<estado>-{int1,int2,jit}.jsonl y el veredicto
DIR=${0:a:h}; E=${1:A}; N=${2:-120}; B=${${E:t}%.sav}; T=~/wsr-verdad/isla/trazas
LEER='[["0x802f5e78",4],["0x80231980",384],["0x802f5d4c",4],["0x80235d8c",8],["0x80140b60",4]]'
HOOK=${HOOK:-0x80148940}; CORRIDAS=${CORRIDAS:-int1 int2 jit}; SUF=${SUF:-}
for corrida in ${=CORRIDAS}; do
  zsh $DIR/parar.sh >/dev/null 2>&1
  if [[ $corrida == jit ]]; then STATE=$E zsh $DIR/run.sh >/dev/null; else DETERMINISTA=1 STATE=$E zsh $DIR/run.sh >/dev/null; fi
  python3 $DIR/isla.py "{\"traza\":$N,\"bp\":\"$HOOK\",\"out\":\"$T/det$SUF-$B-$corrida.jsonl\",\"timeout\":300,\"leer\":$LEER}" | cut -c1-120
done
python3 - $T/det$SUF-$B <<'PY'
import json, sys
p = sys.argv[1]
f = lambda n: [json.loads(l) for l in open(f'{p}-{n}.jsonl')]
import os
a, b = f('int1'), f('int2')
c = f('jit') if os.path.exists(p + '-jit.jsonl') else a
n = min(len(a), len(b), len(c))
def igual(x, y): return sum(1 for i in range(min(len(x), len(y))) if (x[i]['pc'], x[i]['r3'], x[i]['leer']) == (y[i]['pc'], y[i]['r3'], y[i]['leer']))
print(f'cuadros {len(a)}/{len(b)}/{len(c)}; intérprete=intérprete: {igual(a,b)}/{n}; intérprete=JIT: {igual(a,c)}/{n}')
PY
