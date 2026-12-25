# UI Automation sobre un Dolphin propio (funciona con la sesión de Windows bloqueada). Lo usa grabar-fifo.sh.
#   uia.ps1 -Pid_ <pid> -Orden listar | fifo | cuadros <n> | pulsar <nombre> | guardar <ruta> | texto
param([int]$Pid_, [string]$Orden = 'listar', [string]$Arg = '')
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$A = [System.Windows.Automation.AutomationElement]; $T = [System.Windows.Automation.TreeScope]
$raiz = $A::RootElement
$cPid = New-Object System.Windows.Automation.PropertyCondition($A::ProcessIdProperty, $Pid_)
function Todos { foreach ($v in $raiz.FindAll($T::Children, $cPid)) { $v; $v.FindAll($T::Descendants, [System.Windows.Automation.Condition]::TrueCondition) } }
function Buscar($n) { foreach ($e in Todos) { if ($e.Current.Name -like $n) { return $e } } }
function Pulsar($e) { try { $e.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke() } catch { $e.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern).Expand() } }
switch ($Orden) {
  'listar' { foreach ($e in Todos) { $c = $e.Current; "{0} | {1} | habil={2}" -f $c.ControlType.ProgrammaticName, $c.Name, $c.IsEnabled } }
  'fifo' {
    if (-not (Buscar 'Reproductor FIFO' | Where-Object { $_.Current.ControlType.ProgrammaticName -eq 'ControlType.Window' })) {
      $h = Buscar 'Herramientas'; $h.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern).Expand(); Start-Sleep -Milliseconds 700
      Pulsar (Buscar 'Reproductor FIFO'); Start-Sleep -Milliseconds 1200 }
    'ok' }
  'cuadros' {
    $lbl = $false
    foreach ($e in Todos) { if ($lbl -and $e.Current.ControlType.ProgrammaticName -eq 'ControlType.Spinner') { $e.GetCurrentPattern([System.Windows.Automation.RangeValuePattern]::Pattern).SetValue([double]$Arg); "cuadros = $Arg"; break }
      if ($e.Current.Name -like 'Fotogramas a grabar*') { $lbl = $true } } }
  'pulsar' { $e = Buscar $Arg; if ($e) { Pulsar $e; "pulsado: " + $e.Current.Name } else { "no está: $Arg" } }
  'guardar' {   # diálogo «Guardar como» de Windows sin teclado: WM_SETTEXT al Edit del campo «Nombre:» y BM_CLICK a «Guardar»
    Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices; using System.Text; using System.Collections.Generic;
public static class W32 {
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, string l);
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, IntPtr l);
  public delegate bool Cb(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr h, Cb f, IntPtr p);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  public static IntPtr Hijo(IntPtr padre, string clase) { IntPtr r = IntPtr.Zero;
    EnumChildWindows(padre, (h, p) => { var sb = new StringBuilder(64); GetClassName(h, sb, 64); if (sb.ToString() == clase) { r = h; return false; } return true; }, IntPtr.Zero); return r; }
}
"@
    Start-Sleep -Milliseconds 500
    $campo = $null; $boton = $null
    foreach ($e in Todos) { $c = $e.Current
      if ($c.Name -like 'Nombre:*' -and $c.NativeWindowHandle) { $campo = [IntPtr]$c.NativeWindowHandle }
      if ($c.Name -eq 'Guardar' -and $c.NativeWindowHandle -and $c.ControlType.ProgrammaticName -ne 'ControlType.MenuItem') { $boton = [IntPtr]$c.NativeWindowHandle } }
    if (-not $campo) { 'sin diálogo'; break }
    $ed = [W32]::Hijo($campo, 'Edit'); if ($ed -eq [IntPtr]::Zero) { $ed = $campo }
    [W32]::SendMessage($ed, 0x000C, [IntPtr]::Zero, $Arg) | Out-Null; "nombre puesto"
    Start-Sleep -Milliseconds 300
    if ($boton) { [W32]::SendMessage($boton, 0x00F5, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null; 'guardado' } else { 'sin botón Guardar' } }
  'texto' { foreach ($e in Todos) { if ($e.Current.ControlType.ProgrammaticName -eq 'ControlType.Text' -and $e.Current.Name) { $e.Current.Name } } }
}
if ($Orden -eq 'menu') {   # despliega un menú (p. ej. Grabación) y lista sus elementos con su estado de alternancia
  $m = Buscar $Arg; $m.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern).Expand(); Start-Sleep -Milliseconds 700
  foreach ($e in $m.FindAll($T::Descendants, [System.Windows.Automation.Condition]::TrueCondition)) {
    $t = ''; try { $t = $e.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern).Current.ToggleState } catch {}
    "  " + $e.Current.Name + " " + $t }
}
