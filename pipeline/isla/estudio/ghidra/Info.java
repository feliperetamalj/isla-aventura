// Imprime los bloques de memoria (nombre, inicio, fin, permisos) y el nº de funciones; con argumentos, además las
// referencias a esas direcciones. Sirve para confirmar dónde cargó GameCubeLoader el REL.
// Uso: -postScript Info.java [dir...]
import ghidra.app.script.GhidraScript;
import ghidra.program.model.mem.MemoryBlock;
import ghidra.program.model.address.Address;
import ghidra.program.model.symbol.Reference;
public class Info extends GhidraScript {
  public void run() throws Exception {
    for (MemoryBlock b : currentProgram.getMemory().getBlocks())
      println(String.format("BLOQUE %-28s %s-%s %s%s%s %s", b.getName(), b.getStart(), b.getEnd(), b.isRead() ? "r" : "-", b.isWrite() ? "w" : "-", b.isExecute() ? "x" : "-", b.isInitialized() ? "" : "(sin init)"));
    println("FUNCIONES " + currentProgram.getFunctionManager().getFunctionCount());
    for (String s : getScriptArgs()) {
      Address a = toAddr(Long.decode(s));
      StringBuilder sb = new StringBuilder();
      for (Reference r : currentProgram.getReferenceManager().getReferencesTo(a)) sb.append(r.getFromAddress()).append(' ');
      println("REFS " + a + ": " + sb);
    }
  }
}
