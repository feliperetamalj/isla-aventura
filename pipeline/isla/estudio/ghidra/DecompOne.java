// Descompila funciones sueltas y las imprime (para probar cambios sin rehacer el volcado completo).
// Uso: -postScript DecompOne.java <dir> [<dir>...]
import ghidra.app.script.GhidraScript;
import ghidra.app.decompiler.*;
import ghidra.program.model.listing.Function;
public class DecompOne extends GhidraScript {
  public void run() throws Exception {
    DecompInterface di = new DecompInterface();
    di.setOptions(new DecompileOptions());
    di.openProgram(currentProgram);
    for (String s : getScriptArgs()) {
      Function f = getFunctionContaining(toAddr(Long.decode(s)));
      if (f == null) { println("sin función en " + s); continue; }
      DecompileResults r = di.decompileFunction(f, 60, monitor);
      println("==== " + f.getEntryPoint() + " " + f.getName() + "\n" + (r.decompileCompleted() ? r.getDecompiledFunction().getC() : r.getErrorMessage()));
    }
    di.dispose();
  }
}
