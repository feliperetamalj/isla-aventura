#!/usr/bin/env bash
# Un trabajo pesado a la vez por esta sesión (flock local) y solo con el candado asus-pesado, que suelta siempre: con-candado.sh "<motivo>" <comando...>
W=$HOME/wsr/wsr-air.sh; MOTIVO=$1; shift
exec 9>/tmp/isla-verif-a.lock
flock 9
# isla-opus 23-12: si hay turno de cupo para otra sesión (~/wsr-sesiones/isla-cupo-turno), esperar
while [ -s "$HOME/wsr-sesiones/isla-cupo-turno" ] && ! grep -qx isla-verif-a "$HOME/wsr-sesiones/isla-cupo-turno"; do sleep 30; done
until zsh "$W" isla-verif-a candado tomar asus-pesado "isla-verif-a: $MOTIVO" >/dev/null 2>&1; do sleep 45; done
trap 'zsh "$W" isla-verif-a candado soltar asus-pesado >/dev/null 2>&1' EXIT
"$@"
