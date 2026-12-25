# isla-rev55: cierra con gracia (WM_CLOSE a todas las ventanas) el Dolphin cuyo PID se pasa; así DumpAudio escribe el WAV completo.
param([int]$ProcId)
Add-Type @"
using System; using System.Runtime.InteropServices; using System.Collections.Generic;
public class W { public delegate bool CB(IntPtr h, IntPtr l);
 [DllImport("user32.dll")] public static extern bool EnumWindows(CB cb, IntPtr l);
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
 [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
 public static int Close(uint pid){ int n=0; EnumWindows((h,l)=>{ uint p; GetWindowThreadProcessId(h,out p); if(p==pid){ PostMessage(h,0x10,IntPtr.Zero,IntPtr.Zero); n++; } return true; }, IntPtr.Zero); return n; } }
"@
"ventanas cerradas: " + [W]::Close($ProcId)
