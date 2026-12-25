#!/bin/zsh
# Arranque en frío del juego en Dolphin (la verdad de lo que hace isla-vm al arrancar desde main.dol), determinista (intérprete, un hilo, reloj fijo):
#   zsh arranque-frio.sh <cuadros>
#  1) el stub detiene el CPU en la entrada del DOL (pc 0x80004050): volcado MEM1+MEM2+registros → ~/wsr-verdad/isla/volcados/arranque-frio/
#  2) traza por cuadro presentado (bp en VISetNextFrameBuffer 0x80148940; r3 = dirección del XFB) → ~/wsr-verdad/isla/trazas/arranque-frio.jsonl
#     con el generador (0x802f5e78), los jugadores (0x80231980, 0x180 B), las banderas (0x802f5d4c) y minijuego/tipo (0x80235d8c)
DIR=${0:a:h}; N=${1:-300}
zsh $DIR/parar.sh >/dev/null 2>&1
DETERMINISTA=1 zsh $DIR/run.sh >/dev/null
python3 $DIR/isla.py '{"volcar":"~/wsr-verdad/isla/volcados/arranque-frio"}'
python3 $DIR/isla.py "{\"traza\":$N,\"bp\":\"0x80148940\",\"out\":\"~/wsr-verdad/isla/trazas/arranque-frio.jsonl\",\"timeout\":600,\"leer\":[[\"0x802f5e78\",4],[\"0x80231980\",384],[\"0x802f5d4c\",4],[\"0x80235d8c\",8]]}"
