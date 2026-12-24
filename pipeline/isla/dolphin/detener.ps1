# isla-rev55: detiene la emulación del Dolphin de este banco por UI Automation (menú Emulación → Detener), sin matar el proceso:
# así DumpAudio cierra los WAV con su cabecera. Uso: ISLA_PID=<pid> powershell -File detener.ps1   (como fifo.ps1: solo el PID indicado)
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$UIA = [System.Windows.Automation.AutomationElement]; $TS = [System.Windows.Automation.TreeScope]
if (-not $env:ISLA_PID) { 'falta ISLA_PID'; exit 9 }
$ids = @($env:ISLA_PID -split ',' | ForEach-Object { [int]$_ })
$main = $null
foreach ($c in $UIA::RootElement.FindAll($TS::Children, [System.Windows.Automation.Condition]::TrueCondition)) { if (($ids -contains $c.Current.ProcessId) -and $c.Current.ClassName -like '*MainWindow*') { $main = $c } }
if (-not $main) { 'sin ventana principal'; exit 2 }
$bar = $main.FindFirst($TS::Children, (New-Object System.Windows.Automation.PropertyCondition($UIA::ControlTypeProperty, [System.Windows.Automation.ControlType]::MenuBar)))
foreach ($m in $bar.FindAll($TS::Children, [System.Windows.Automation.Condition]::TrueCondition)) { if ($m.Current.Name -like 'Emulaci*') { $menu = $m } }
if (-not $menu) { 'sin menú Emulación'; exit 3 }
$menu.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern).Expand(); Start-Sleep -Milliseconds 500
foreach ($s in $menu.FindAll($TS::Descendants, [System.Windows.Automation.Condition]::TrueCondition)) {
  if ($s.Current.Name -like 'Detener*') { $s.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke(); 'detenido'; exit 0 } }
'sin opción Detener'; exit 4
