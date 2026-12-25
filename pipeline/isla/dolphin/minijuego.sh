#!/bin/zsh
# Estados + FIFO + PNG de un minijuego, desde cero (tablero «Ronda 1»):  zsh minijuego.sh <n.º mg> [cuadros=150]
#   → estados/mg<n>-reglas.sav, estados/mg<n>-inicio.sav, fifo/mg<n>-inicio.dff y fifo/mg<n>-inicio/png/NNNN.png
DIR=${0:a:h}; MG=$1; N=${2:-150}
zsh $DIR/parar.sh >/dev/null 2>&1
STATE=~/wsr-verdad/isla/estados/tablero-ronda1.sav zsh $DIR/run.sh >/dev/null
python3 -u $DIR/flujo.py mg $MG mg$MG || exit 1
zsh $DIR/grabar-escena.sh mg$MG-inicio ~/wsr-verdad/isla/estados/mg$MG-inicio.sav $N
