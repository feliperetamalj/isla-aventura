// Crea funciones en las direcciones de una lista (una por línea, "0x80012345 …"): sirve para el DOL, cuyas funciones
// usadas solo desde los REL no aparecen al analizarlo solo. La lista sale de pipeline/re/dol-seeds.js.
// Uso headless: -preScript SeedFuncs.java <archivo>
import ghidra.app.script.GhidraScript;
import ghidra.program.model.address.Address;
import ghidra.app.cmd.disassemble.DisassembleCommand;
import ghidra.app.cmd.function.CreateFunctionCmd;
import java.nio.file.*;
public class SeedFuncs extends GhidraScript {
  public void run() throws Exception {
    int n = 0, made = 0;
    for (String line : Files.readAllLines(Paths.get(getScriptArgs()[0]))) {
      line = line.trim();
      if (line.isEmpty() || line.startsWith("#")) continue;
      Address a = toAddr(Long.decode(line.split("\\s+")[0]));
      n++;
      if (getFunctionAt(a) != null) continue;
      if (getInstructionAt(a) == null) new DisassembleCommand(a, null, true).applyTo(currentProgram, monitor);
      if (getInstructionAt(a) != null && new CreateFunctionCmd(a).applyTo(currentProgram, monitor)) made++;
    }
    println("SeedFuncs: " + n + " direcciones, " + made + " funciones nuevas");
  }
}
