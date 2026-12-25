#!/bin/zsh
# Grabación FIFO (.dff) + capturas PNG de una escena, desde un estado guardado (verdad del GX de isla-gx).
#   zsh grabar-escena.sh <nombre> <estado.sav> <cuadros> [guion.jsonl]
# Dos corridas del MISMO estado (Dolphin es determinista por ciclos: el reloj de pared no cambia lo emulado):
#  1) JIT, sin volcado: «Grabar» (Reproductor FIFO por UI Automation) → corre → guarda ~/wsr-verdad/isla/fifo/<nombre>.dff
#  2) con volcado de cuadros: framedump_1…N = los mismos cuadros → ~/wsr-verdad/isla/fifo/<nombre>/png/0001.png…
# guion.jsonl: órdenes de la sonda entre «arrancar» y «parar» (p. ej. pulsar botones); por omisión solo corre.
set -e
DIR=${0:a:h}; NOMBRE=$1; ESTADO=${2:A}; N=$3; GUION=$4
SALIDA=~/wsr-verdad/isla/fifo; mkdir -p $SALIDA/$NOMBRE/png
CORRER=$(( N / 55 + 3 ))
correr() {   # corre s segundos de pared; con guion, el guion (una sola vez, la primera)
  if [[ -n $GUION && -z $GUION_USADO ]]; then GUION_USADO=1; python3 $DIR/isla.py < $GUION >/dev/null; else python3 $DIR/isla.py "{\"run\":$1}" >/dev/null; fi
}
zsh $DIR/parar.sh >/dev/null 2>&1 || true
STATE=$ESTADO zsh $DIR/run.sh >/dev/null
zsh $DIR/fifo.sh abrir >/dev/null; zsh $DIR/fifo.sh grabar $N
# corre en tramos hasta que el grabador termine (con el Asus cargado la emulación va lenta: no se fija un tiempo)
for t in {1..60}; do correr 4; zsh $DIR/fifo.sh estado | grep -q "Guardar... habilitado=True" && break; done
zsh $DIR/fifo.sh esperar
zsh $DIR/fifo.sh guardar $SALIDA/$NOMBRE.dff
# segunda corrida: PNG
zsh $DIR/parar.sh >/dev/null 2>&1 || true
rm -rf /mnt/c/Users/freta/wsr-isla-dolphin/dump
VOLCADO='C:\Users\freta\wsr-isla-dolphin\dump\' STATE=$ESTADO zsh $DIR/run.sh >/dev/null
GUION_USADO=; for t in {1..120}; do correr 4; [[ -f /mnt/c/Users/freta/wsr-isla-dolphin/dump/Frames/framedump_$N.png ]] && break; done
python3 $DIR/isla.py '{"stop":1}' >/dev/null
FR=/mnt/c/Users/freta/wsr-isla-dolphin/dump/Frames
for i in {1..$N}; do [[ -f $FR/framedump_$i.png ]] && cp $FR/framedump_$i.png $SALIDA/$NOMBRE/png/$(printf %04d $i).png; done
echo "$NOMBRE: $(ls $SALIDA/$NOMBRE/png | wc -l) PNG de $N, $(du -h $SALIDA/$NOMBRE.dff | cut -f1) .dff"
