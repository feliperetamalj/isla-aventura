#!/bin/zsh
# Imprime el PID de Windows del Dolphin de ESTE banco (el lanzado con -u C:\Users\freta\wsr-isla-dolphin\user); otras sesiones del Asus
# (isla-gx: …\wsr-isla-gx\user) tienen los suyos y NO deben tocarse.
/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='Dolphin.exe'\" | Where-Object { \$_.CommandLine -like '*-u C:\\Users\\freta\\wsr-isla-dolphin\\user *' } | ForEach-Object { \$_.ProcessId }" | tr -d '\r'
