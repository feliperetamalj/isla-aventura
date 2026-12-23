#!/usr/bin/env bash
# Verdad de Dolphin para varios minijuegos, de a uno y con el candado asus-pesado solo mientras corre cada uno (banco de isla-dolphin):
#   dolphin-lote.sh 400 401 …  → ~/wsr-verdad/isla/fifo/mgNNN-inicio/png/NNNN.png (150 cuadros, XFB 640×480) y estados/mgNNN-{reglas,inicio}.sav
# Salta los que ya tienen PNG. Registro en ~/isla-verif/dolphin-lote.log
AQUI=$(cd "$(dirname "$0")" && pwd); LOG=$HOME/isla-verif/dolphin-lote.log
for mg in "$@"; do
  [ -d "$HOME/wsr-verdad/isla/fifo/mg$mg-inicio/png" ] && [ "$(ls $HOME/wsr-verdad/isla/fifo/mg$mg-inicio/png | wc -l)" -ge 100 ] && { echo "$(date +%T) mg$mg ya estaba" >> $LOG; continue; }
  echo "$(date +%T) mg$mg espero candado" >> $LOG
  for intento in 1 2; do
    bash "$AQUI/con-candado.sh" "Dolphin mg$mg (verdad de imagen)" bash -c "timeout 1500 zsh $AQUI/../dolphin/minijuego.sh $mg 150 >> $HOME/isla-verif/dolphin-mg$mg.log 2>&1; zsh $AQUI/../dolphin/parar.sh >/dev/null 2>&1"
    [ "$(ls $HOME/wsr-verdad/isla/fifo/mg$mg-inicio/png 2>/dev/null | wc -l)" -ge 100 ] && break
    echo "$(date +%T) mg$mg intento $intento sin PNG" >> $LOG
  done
  echo "$(date +%T) mg$mg fin: $(ls $HOME/wsr-verdad/isla/fifo/mg$mg-inicio/png 2>/dev/null | wc -l) PNG" >> $LOG
done
