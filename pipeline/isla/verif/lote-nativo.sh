#!/usr/bin/env bash
# Corre en el nativo (sin imagen) los guiones ~/isla-verif/mgNNN.wpin de los minijuegos dados, de a $PAR a la vez, y analiza cada log.
# Uso: lote-nativo.sh 400 401 …   → ~/isla-recomp-build/corridas/v-mgNNN/ y resumen en ~/isla-verif/nativo-resumen.txt
set -u
AQUI=$(cd "$(dirname "$0")" && pwd); PAR=${PAR:-3}
uno() { mg=$1
  nice -n 10 bash "$AQUI/../recomp/correr.sh" nativo "v-mg$mg" "$HOME/isla-verif/mg$mg.wpin" 120 > "$HOME/isla-verif/nativo-mg$mg.out" 2>&1
  echo "mg$mg $(python3 "$AQUI/analizar.py" "$HOME/isla-recomp-build/corridas/v-mg$mg/game.log" mg$mg) $(grep -E 'Elapsed|Maximum resident' "$HOME/isla-recomp-build/corridas/v-mg$mg/time.txt" | sed 's/^\s*//' | tr '\n' ' ')" >> "$HOME/isla-verif/nativo-resumen.txt"; }
export -f uno; export AQUI
printf '%s\n' "$@" | xargs -P "$PAR" -I{} bash -c 'uno {}'
