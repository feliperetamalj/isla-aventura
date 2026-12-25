// Pone nombres a funciones desde una tabla "0x80012345<TAB>nombre[<TAB>fuente]" (pipeline/isla/estudio/nombres.py).
// Crea la función si falta. Uso headless: -preScript ApplyNames.java <archivo>
import ghidra.app.script.GhidraScript;
import ghidra.program.model.address.Address;
import ghidra.program.model.listing.Function;
import ghidra.program.model.symbol.SourceType;
import ghidra.app.cmd.disassemble.DisassembleCommand;
import ghidra.app.cmd.function.CreateFunctionCmd;
import java.nio.file.*;
public class ApplyNames extends GhidraScript {
  public void run() throws Exception {
    int n = 0, ok = 0;
    for (String line : Files.readAllLines(Paths.get(getScriptArgs()[0]))) {
      if (!line.startsWith("0x")) continue;
      String[] c = line.split("\t");
      Address a = toAddr(Long.decode(c[0]));
      n++;
      Function f = getFunctionAt(a);
      if (f == null) {
        if (getInstructionAt(a) == null) new DisassembleCommand(a, null, true).applyTo(currentProgram, monitor);
        if (getInstructionAt(a) != null) new CreateFunctionCmd(a).applyTo(currentProgram, monitor);
        f = getFunctionAt(a);
      }
      if (f == null) continue;
      try { f.setName(c[1], SourceType.USER_DEFINED); ok++; } catch (Exception e) { println("ApplyNames: " + c[0] + " " + e.getMessage()); }
    }
    println("ApplyNames: " + n + " nombres, " + ok + " aplicados");
  }
}
