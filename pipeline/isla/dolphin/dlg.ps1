# dlg.ps1 <pid> <cancelar|guardar|listar> [ruta]: maneja los diálogos de archivo (#32770) del Dolphin con mensajes Win32 (sin foco ni UIA)
param([int]$PidX, [string]$Modo = 'listar', [string]$Arg = '')
Add-Type @"
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public class W32 {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc p, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr h, EnumProc p, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr h, int id);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, string l);
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  public static string Clase(IntPtr h) { var s = new StringBuilder(256); GetClassName(h, s, 256); return s.ToString(); }
  public static string Texto(IntPtr h) { var s = new StringBuilder(256); GetWindowText(h, s, 256); return s.ToString(); }
  public static List<IntPtr> Dialogos(uint pid) { var r = new List<IntPtr>(); EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); if (p == pid && Clase(h) == "#32770") r.Add(h); return true; }, IntPtr.Zero); return r; }
  public static List<IntPtr> Hijos(IntPtr d) { var r = new List<IntPtr>(); EnumChildWindows(d, (h, l) => { r.Add(h); return true; }, IntPtr.Zero); return r; }
}
"@
$ds = [W32]::Dialogos($PidX)
if ($Modo -eq 'listar') { foreach ($d in $ds) { 'dialogo {0} "{1}"' -f $d, [W32]::Texto($d); foreach ($h in [W32]::Hijos($d)) { '   {0} {1} "{2}"' -f $h, [W32]::Clase($h), [W32]::Texto($h) } } ; exit }
if ($ds.Count -eq 0) { 'sin diálogo'; exit 3 }
if ($Modo -eq 'cancelar') { foreach ($d in $ds) { [void][W32]::PostMessage($d, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) }; 'cancelados ' + $ds.Count; exit }   # WM_CLOSE
if ($Modo -eq 'guardar') {
  $d = $ds[0]; $ed = [IntPtr]::Zero
  foreach ($h in [W32]::Hijos($d)) { if ([W32]::Clase($h) -eq 'Edit') { $ed = $h; break } }
  if ($ed -eq [IntPtr]::Zero) { 'no hallé el campo de nombre'; exit 4 }
  [void][W32]::SendMessage($ed, 0x000C, [IntPtr]::Zero, $Arg)                 # WM_SETTEXT
  Start-Sleep -Milliseconds 300
  $ok = [W32]::GetDlgItem($d, 1); [void][W32]::SendMessage($ok, 0x00F5, [IntPtr]::Zero, [IntPtr]::Zero)   # BM_CLICK en IDOK
  'enviado ' + $Arg
}
