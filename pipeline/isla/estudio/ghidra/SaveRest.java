// Marca como "inline" las rutinas del runtime de CodeWarrior _savegpr_14.._31, _restgpr_14.._31, _savefpr_14.._31 y
// _restfpr_14.._31 (cada registro es una entrada distinta que cae hasta el blr). Sin esto el descompilador cree que
// `bl _savegpr_25` devuelve algo en r3 y pierde el `this` (aparece como `puVar1 = FUN_801c8388();`).
// Cada entrada queda como función de una sola instrucción (Ghidra no admite cuerpos solapados) marcada inline: el
// descompilador sigue el flujo desde la entrada hasta el blr al expandirla.
// Se ubican por patrón (stw/lwz/stfd/lfd r14/f14,-x(r11) … r31/f31 + blr), así sirve para el DOL y para cualquier REL.
// Uso headless: -preScript SaveRest.java (antes del análisis) o -postScript (proyecto ya analizado).
import ghidra.app.script.GhidraScript;
import ghidra.program.model.address.*;
import ghidra.program.model.mem.*;
import ghidra.program.model.listing.*;
import ghidra.program.model.symbol.SourceType;
import ghidra.app.cmd.disassemble.DisassembleCommand;
public class SaveRest extends GhidraScript {
  public void run() throws Exception {
    Memory mem = currentProgram.getMemory();
    int[] first = { 0x91cbffb8, 0x81cbffb8, 0xd9cbff70, 0xc9cbff70 };
    String[] name = { "_savegpr_", "_restgpr_", "_savefpr_", "_restfpr_" };
    int done = 0;
    for (MemoryBlock b : mem.getBlocks()) {
      if (!b.isExecute() || !b.isInitialized()) continue;
      for (Address a = b.getStart(); a.compareTo(b.getEnd().subtract(18 * 4)) < 0; a = a.add(4)) {
        int w = mem.getInt(a);
        for (int k = 0; k < 4; k++) {
          if (w != first[k] || mem.getInt(a.add(18 * 4)) != 0x4e800020) continue;
          new DisassembleCommand(a, new AddressSet(a, a.add(18 * 4 + 3)), false).applyTo(currentProgram, monitor);
          // primero se borran las funciones que haya creado el análisis (con cuerpos largos)
          for (int r = 0; r <= 18; r++) { Function f = getFunctionAt(a.add(r * 4)); if (f != null) removeFunction(f); }
          for (int r = 0; r < 18; r++) {
            Address e = a.add(r * 4);
            Address end = r == 17 ? a.add(18 * 4 + 3) : e.add(3); // la última incluye el blr
            Function f = currentProgram.getFunctionManager().createFunction(name[k] + (14 + r), e, new AddressSet(e, end), SourceType.USER_DEFINED);
            f.setInline(true);
            done++;
          }
          println("SaveRest: " + name[k] + "14 @ " + a);
        }
      }
    }
    println("SaveRest: " + done + " entradas marcadas inline");
  }
}
