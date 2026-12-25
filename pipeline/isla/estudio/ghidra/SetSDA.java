// Fija r2 (SDA2) y r13 (SDA) en todo el código ejecutable, como hace __init_registers del SDK de Wii.
// Uso headless: -postScript SetSDA.java <r2> <r13>   (hex, p. ej. 0x803c6040 0x803c4520)
import ghidra.app.script.GhidraScript;
import ghidra.program.model.lang.Register;
import ghidra.program.model.mem.MemoryBlock;
import java.math.BigInteger;
public class SetSDA extends GhidraScript {
  public void run() throws Exception {
    String[] a = getScriptArgs();
    long r2v = Long.decode(a[0]), r13v = Long.decode(a[1]);
    Register r2 = currentProgram.getRegister("r2"), r13 = currentProgram.getRegister("r13");
    var ctx = currentProgram.getProgramContext();
    for (MemoryBlock b : currentProgram.getMemory().getBlocks()) {
      if (!b.isExecute()) continue;
      ctx.setValue(r2, b.getStart(), b.getEnd(), BigInteger.valueOf(r2v));
      ctx.setValue(r13, b.getStart(), b.getEnd(), BigInteger.valueOf(r13v));
    }
    println(String.format("SDA: r2=%#x r13=%#x", r2v, r13v));
  }
}
