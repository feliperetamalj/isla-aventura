#!/usr/bin/env bash
# Una tanda de Dolphin con UN solo cupo de asus-pesado (≤ $MIN minutos, 38 por omisión): graba los minijuegos de la lista que aún no tienen PNG y se detiene al pasar el tiempo.
# Uso (cuando isla-opus dé el turno): dolphin-tanda.sh 402 403 …   (registro en ~/isla-verif/dolphin-lote.log)
AQUI=$(cd "$(dirname "$0")" && pwd); LOG=$HOME/isla-verif/dolphin-lote.log; MIN=${MIN:-38}
bash "$AQUI/con-candado.sh" "Dolphin tanda ≤${MIN} min (verdad de imagen, mitad A)" bash -c '
  FIN=$(( $(date +%s) + '"$MIN"'*60 ))
  for mg in "$@"; do
    [ "$(ls $HOME/wsr-verdad/isla/fifo/mg$mg-inicio/png 2>/dev/null | wc -l)" -ge 100 ] && continue
    [ $(date +%s) -gt $((FIN-300)) ] && { echo "$(date +%T) tanda: tiempo, paro antes de mg$mg" >> '"$LOG"'; break; }
    timeout 1500 zsh '"$AQUI"'/../dolphin/minijuego.sh $mg 150 >> $HOME/isla-verif/dolphin-mg$mg.log 2>&1; zsh '"$AQUI"'/../dolphin/parar.sh >/dev/null 2>&1
    echo "$(date +%T) mg$mg fin: $(ls $HOME/wsr-verdad/isla/fifo/mg$mg-inicio/png 2>/dev/null | wc -l) PNG" >> '"$LOG"'
  done' _ "$@"
