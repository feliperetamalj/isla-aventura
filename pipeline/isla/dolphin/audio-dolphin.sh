#!/bin/zsh
# isla-rev55: como run.sh pero volcando el audio de Dolphin (DumpAudio) a WAV 32 kHz estéreo en ...\wsr-isla-dolphin\user\Dump\Audio\dspdump.wav.
# Uso: STATE=<.sav> SIN_GDB=1 DETERMINISTA=1 zsh audio-dolphin.sh ; esperar N s ; zsh parar.sh ; copiar el WAV. Requiere candado asus-pesado (o asus-isla).
DIR=${0:a:h}
sed -e "s|^DIR=.*|DIR=$DIR|" \
    -e 's|^nohup nice|ARGS+=(-C Dolphin.DSP.DumpAudio=True -C Dolphin.DSP.DumpAudioSilent=True -C Dolphin.Interface.ConfirmStop=False)\nnohup nice|' $DIR/run.sh > /tmp/isla-rev55-run-audio.sh
rm -f /mnt/c/Users/freta/wsr-isla-dolphin/user/Dump/Audio/*dspdump.wav /mnt/c/Users/freta/wsr-isla-dolphin/user/Dump/Audio/*dtkdump.wav
exec zsh /tmp/isla-rev55-run-audio.sh
