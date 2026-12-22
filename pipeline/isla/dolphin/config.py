#!/usr/bin/env python3
"""Perfil de Dolphin del banco de la verdad de Isla Aventura (Wii Party SUPE01) en el Asus (Dolphin de Windows, órdenes desde WSL).

Escribe el perfil aislado en C:\\Users\\freta\\wsr-isla-dolphin\\user (= /mnt/c/Users/freta/wsr-isla-dolphin/user): SIN audio (No Audio
Output, volumen 0), Wii Remote 1–4 desde mandos virtuales DSU (wiimando.py en WSL, un puerto UDP/TCP por mando, dispositivo
DSUClient/0/isla1…isla4), sin Nunchuk ni MotionPlus, puntero IR en el stick derecho, XFB en la RAM, atajos de captura y estados.
Idempotente. La IP de WSL (eth0) cambia en cada arranque de WSL: se vuelve a escribir cada vez (DSUClient.ini).
  python3 config.py          # escribe todo
"""
import os, re, subprocess, sys

RAIZ = os.environ.get('ISLA_WIN', '/mnt/c/Users/freta/wsr-isla-dolphin')
USER = os.path.join(RAIZ, 'user')
CFG = os.path.join(USER, 'Config')
UDP0, CTL0 = 26830, 26840          # mando k (1–4): udp UDP0+k-1, tcp CTL0+k-1


def ip_wsl():
    s = subprocess.check_output(['ip', '-4', '-o', 'addr', 'show', 'eth0'], text=True)
    return re.search(r'inet (\d+\.\d+\.\d+\.\d+)', s).group(1)


def poner(arch, sec, pares):
    """Pone claves en [sec] de un INI sin tocar lo demás."""
    p = os.path.join(CFG, arch)
    s = open(p, encoding='utf-8').read() if os.path.exists(p) else ''
    m = re.search(r'^\[' + re.escape(sec) + r'\]\r?\n', s, re.M)
    if not m:
        s = s.rstrip('\r\n') + f'\n[{sec}]\n'
        m = re.search(r'^\[' + re.escape(sec) + r'\]\r?\n', s, re.M)
    st = m.end()
    e = re.search(r'^\[', s[st:], re.M)
    e = st + e.start() if e else len(s)
    cuerpo = s[st:e]
    for k, v in pares:
        pat = r'^' + re.escape(k) + r' *=.*$'
        if re.search(pat, cuerpo, re.M):
            cuerpo = re.sub(pat, lambda _: f'{k} = {v}', cuerpo, count=1, flags=re.M)
        else:
            cuerpo = cuerpo.rstrip('\r\n') + f'\n{k} = {v}\n'
    open(p, 'w', encoding='utf-8', newline='\n').write(s[:st] + cuerpo + s[e:])


def escribir(arch, texto):
    open(os.path.join(CFG, arch), 'w', encoding='utf-8', newline='\n').write(texto)


def wiimote(k):
    return f"""[Wiimote{k}]
Source = 1
Device = DSUClient/0/isla{k}
Buttons/A = Cross
Buttons/B = Circle
Buttons/1 = Square
Buttons/2 = Triangle
Buttons/- = Share
Buttons/+ = Options
Buttons/Home = PS
D-Pad/Up = `Pad N`
D-Pad/Down = `Pad S`
D-Pad/Left = `Pad W`
D-Pad/Right = `Pad E`
IR/Up = `Right Y+`
IR/Down = `Right Y-`
IR/Left = `Right X-`
IR/Right = `Right X+`
IR/Relative Input = False
IR/Auto-Hide = False
IMUAccelerometer/Up = `Accel Up`
IMUAccelerometer/Down = `Accel Down`
IMUAccelerometer/Left = `Accel Left`
IMUAccelerometer/Right = `Accel Right`
IMUAccelerometer/Forward = `Accel Forward`
IMUAccelerometer/Backward = `Accel Backward`
IMUGyroscope/Pitch Up = `Gyro Pitch Up`
IMUGyroscope/Pitch Down = `Gyro Pitch Down`
IMUGyroscope/Roll Left = `Gyro Roll Left`
IMUGyroscope/Roll Right = `Gyro Roll Right`
IMUGyroscope/Yaw Left = `Gyro Yaw Left`
IMUGyroscope/Yaw Right = `Gyro Yaw Right`
Extension = None
Extension/Attach MotionPlus = False
Rumble/Motor =
Options/Speaker Pan = 0.
Options/Battery = 95.
"""


def main():
    os.makedirs(CFG, exist_ok=True)
    ip = ip_wsl()
    n = int(os.environ.get('MANDOS', '4'))
    escribir('WiimoteNew.ini', ''.join(wiimote(k) for k in range(1, n + 1))
             + ''.join(f'[Wiimote{k}]\nSource = 0\n' for k in range(n + 1, 5)) + '[BalanceBoard]\nSource = 0\n')
    # atajos con el mando 1: captura = L3, estado 1 = R3, estado 2 = L2 (wiimando: SHOT, SAVE1, SAVE2; LOAD1 = Touch, LOAD2 = R2)
    escribir('Hotkeys.ini', """[Hotkeys]
Device = DSUClient/0/isla1
General/Take Screenshot = L3
Save State/Save State Slot 1 = R3
Load State/Load State Slot 1 = `Touch Button`
Save State/Save State Slot 2 = L2
Load State/Load State Slot 2 = R2
""")
    escribir('DSUClient.ini', '[Server]\nEnabled = True\nEntries = ' + ''.join(f'isla{k}:{ip}:{UDP0 + k - 1};' for k in range(1, 5)) + '\n')
    poner('Dolphin.ini', 'Core', [('CPUThread', 'False'), ('WiimoteContinuousScanning', 'False'), ('EnableCustomRTC', 'True'),
                                  ('CustomRTCValue', '1577836800'), ('CPUCore', os.environ.get('CPUCORE', '1')),
                                  ('SlotA', '255'), ('SlotB', '255'),
                                  ('OverrideRegionSettings', 'True')])   # sin esto Dolphin vuelve el idioma del Wii a inglés al arrancar
    poner('Dolphin.ini', 'DSP', [('Backend', 'No Audio Output'), ('Volume', '0')])      # silencio absoluto
    poner('Dolphin.ini', 'General', [('GDBPort', os.environ.get('GDB', '2230')), ('HotkeysRequireFocus', 'False')])
    poner('Dolphin.ini', 'Interface', [('DebugModeEnabled', 'True'), ('ConfirmStop', 'False'), ('UsePanicHandlers', 'False'),
                                       ('ShowActiveTitle', 'False')])
    poner('Dolphin.ini', 'Input', [('BackgroundInput', 'True')])
    poner('Dolphin.ini', 'Analytics', [('PermissionAsked', 'True'), ('Enabled', 'False')])
    poner('Dolphin.ini', 'AutoUpdate', [('UpdateTrack', '')])
    poner('GFX.ini', 'Hacks', [('XFBToTextureEnable', 'False'), ('ImmediateXFBEnable', 'False'),
                               ('EFBToTextureEnable', 'False'), ('DeferEFBCopies', 'False')])
    poner('GFX.ini', 'Settings', [('ShowFPS', 'False'), ('WaitForShadersBeforeStarting', 'True'),
                                  ('DumpFramesAsImages', 'True' if os.environ.get('VOLCADO') else 'False'),
                                  # isla-gx: XFB crudo sin escalar (0 = ventana, 1 = XFB con la relación de aspecto, 2 = XFB crudo)
                                  ('FrameDumpsResolutionType', os.environ.get('RES_VOLCADO', '2'))])   # el -C GFX.Settings.* no lo toma
    print('perfil listo:', USER, '· IP de WSL', ip)


if __name__ == '__main__':
    main()
