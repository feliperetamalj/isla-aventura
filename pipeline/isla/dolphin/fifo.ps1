# fifo.ps1 <modo> [arg]: automatiza el Reproductor FIFO de Dolphin por UI Automation (funciona con la sesión de Windows bloqueada)
#   abrir | grabar <N> | detener | estado | clic-guardar (modal: en segundo plano; el diálogo lo cierra dlg.ps1) | cerrar
param([string]$Modo = 'estado', [string]$Arg = '')
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$UIA = [System.Windows.Automation.AutomationElement]; $TS = [System.Windows.Automation.TreeScope]
if (-not $env:ISLA_PID) { 'falta ISLA_PID (usa fifo.sh): no toco el Dolphin de otras sesiones'; exit 9 }
$ids = @($env:ISLA_PID -split ',' | ForEach-Object { [int]$_ })
$desk = $UIA::RootElement
function Top($patron) { foreach ($c in $desk.FindAll($TS::Children, [System.Windows.Automation.Condition]::TrueCondition)) { if (($ids -contains $c.Current.ProcessId) -and ($c.Current.ClassName -like $patron -or $c.Current.Name -like $patron)) { return $c } } }
function Hijos($el) { $el.FindAll($TS::Descendants, [System.Windows.Automation.Condition]::TrueCondition) }
function Buscar($el, $tipo, $nombre) { foreach ($e in Hijos $el) { if ($e.Current.ControlType.ProgrammaticName -eq "ControlType.$tipo" -and $e.Current.Name -like $nombre) { return $e } } }
function Abrir() {
  $f = Top 'FIFOPlayerWindow'; if ($f) { return $f }
  $main = Top 'MainWindow'
  $bar = $main.FindFirst($TS::Children, (New-Object System.Windows.Automation.PropertyCondition($UIA::ControlTypeProperty, [System.Windows.Automation.ControlType]::MenuBar)))
  foreach ($m in $bar.FindAll($TS::Children, [System.Windows.Automation.Condition]::TrueCondition)) { if ($m.Current.Name -like 'Herramientas*') { $item = $m } }
  $ec = $item.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern); $ec.Expand(); Start-Sleep -Milliseconds 400
  foreach ($s in Hijos $item) { if ($s.Current.Name -like 'Reproductor FIFO*') { $s.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke(); break } }
  Start-Sleep -Milliseconds 1200; return (Top 'FIFOPlayerWindow')
}
function Pulsar($b) { $b.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke() }
$f = Abrir
switch ($Modo) {
  'abrir' { 'abierto' }
  'estado' {
    foreach ($e in Hijos $f) { $t = $e.Current.ControlType.ProgrammaticName; if ($t -eq 'ControlType.Text' -and $e.Current.Name -match 'archivo|cuadro|fotograma|Objeto|grab|Rango') { 'TEXTO: ' + $e.Current.Name } ; if ($t -eq 'ControlType.Button') { 'BOTON: {0} habilitado={1}' -f $e.Current.Name, $e.Current.IsEnabled } }
  }
  'grabar' {
    $sp = Buscar $f 'Spinner' 'Opciones de grabaci*'
    $sp.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).SetValue($Arg)
    $g = Buscar $f 'Button' 'Grabar*'; if (-not $g.Current.IsEnabled) { 'Grabar deshabilitado'; exit 2 }
    Pulsar $g; 'grabando ' + $Arg + ' fotogramas'
  }
  'clic-guardar' {   # BLOQUEA hasta que se cierre el diálogo de archivo (es modal): fifo.sh lo lanza en segundo plano
    $b = Buscar $f 'Button' 'Guardar*'; if (-not $b.Current.IsEnabled) { 'Guardar deshabilitado (aún no hay grabación)'; exit 2 }
    Pulsar $b
  }
  'detener' { Pulsar (Buscar $f 'Button' 'Detener*'); 'detenido' }
  'cerrar' { Pulsar (Buscar $f 'Button' 'Cerrar') }
}
