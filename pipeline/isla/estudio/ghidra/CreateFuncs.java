// Crea funciones alcanzadas solo por punteros en datos (vtables, tablas de callbacks): toda palabra alineada de un
// bloque de datos inicializado que apunte dentro de un bloque ejecutable y no esté ya dentro de una función.
// Copiado de WSR y adaptado: los rangos de código se toman de los bloques ejecutables (DOL + REL), sin argumentos.
// Uso headless: -postScript CreateFuncs.java [dirMin]   (dirMin opcional: solo crea funciones en direcciones >= dirMin)
import ghidra.app.script.GhidraScript;
import ghidra.program.model.address.*;
import ghidra.program.model.mem.*;
import ghidra.app.cmd.function.CreateFunctionCmd;
import ghidra.app.cmd.disassemble.DisassembleCommand;
import java.util.*;
public class CreateFuncs extends GhidraScript {
  public void run() throws Exception {
    Memory mem = currentProgram.getMemory();
    AddressSpace sp = currentProgram.getAddressFactory().getDefaultAddressSpace();
    String[] args = getScriptArgs();
    long min = args.length > 0 ? Long.decode(args[0]) : 0;
    List<long[]> code = new ArrayList<>();
    for (MemoryBlock b : mem.getBlocks()) if (b.isExecute() && b.isInitialized()) code.add(new long[]{b.getStart().getOffset(), b.getEnd().getOffset()});
    int created = 0;
    for (int pass = 0; pass < 3; pass++) {
      int before = created;
      for (MemoryBlock b : mem.getBlocks()) {
        if (b.isExecute() || !b.isInitialized()) continue;
        Address a = b.getStart();
        while (a.compareTo(b.getEnd()) < 0) {
          int w;
          try { w = mem.getInt(a); } catch (Exception e) { break; }
          long v = w & 0xffffffffL;
          boolean inCode = false;
          for (long[] r : code) if (v >= r[0] && v <= r[1]) { inCode = true; break; }
          if (inCode && v >= min && (v & 3) == 0) {
            Address t = sp.getAddress(v);
            ghidra.program.model.symbol.Symbol sym = getSymbolAt(t);
            String sn = sym == null ? "" : sym.getName();
            // destinos de tablas de saltos (switch) ya reconocidas: no son funciones
            if (getFunctionContaining(t) == null && !sn.startsWith("caseD_") && !sn.startsWith("switchD_") && !sn.startsWith("switchdataD_")) {
              if (getInstructionAt(t) == null) new DisassembleCommand(t, null, true).applyTo(currentProgram, monitor);
              if (getInstructionAt(t) != null && new CreateFunctionCmd(t).applyTo(currentProgram, monitor)) created++;
            }
          }
          a = a.add(4);
        }
      }
      if (created == before) break;
    }
    println("CreateFuncs: creadas " + created);
  }
}
