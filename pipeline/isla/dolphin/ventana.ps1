# Captura de la ventana de Dolphin (solo su rectángulo) a PNG: ventana.ps1 <salida.png> — depuración visual del banco
param([string]$Salida)
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System; using System.Runtime.InteropServices;
public class W { [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; } }
"@
[void][W]::SetProcessDPIAware()
$p = Get-Process Dolphin -ErrorAction Stop | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
$r = New-Object W+RECT; [void][W]::GetWindowRect($p.MainWindowHandle, [ref]$r)
$w = $r.R - $r.L; $h = $r.B - $r.T
$bmp = New-Object System.Drawing.Bitmap $w, $h
$g = [System.Drawing.Graphics]::FromImage($bmp); $dc = $g.GetHdc()
if ($env:MODO -eq 'pantalla') { $g.ReleaseHdc($dc); $g.CopyFromScreen($r.L, $r.T, 0, 0, $bmp.Size) } else { [void][W]::PrintWindow($p.MainWindowHandle, $dc, 2); $g.ReleaseHdc($dc) }
$bmp.Save($Salida, [System.Drawing.Imaging.ImageFormat]::Png); "$($p.MainWindowTitle) ${w}x${h}"
