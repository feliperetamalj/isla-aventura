// Fija GQR0 = 0 (cuantización "float sin escala", como __OSPSInit) en todo el código, para que el descompilador
// trate psq_l/psq_st con GQR0 como cargas/escrituras float normales. Uso: -postScript SetGQR.java
import ghidra.app.script.GhidraScript;
import ghidra.program.model.lang.Register;
import ghidra.program.model.mem.MemoryBlock;
import java.math.BigInteger;
public class SetGQR extends GhidraScript {
  public void run() throws Exception {
    Register g = currentProgram.getRegister("GQR0");
    if (g == null) { println("no GQR0 register"); return; }
    var ctx = currentProgram.getProgramContext();
    for (MemoryBlock b : currentProgram.getMemory().getBlocks()) {
      if (!b.isExecute()) continue;
      ctx.setValue(g, b.getStart(), b.getEnd(), BigInteger.ZERO);
    }
    println("GQR0=0 set");
  }
}
