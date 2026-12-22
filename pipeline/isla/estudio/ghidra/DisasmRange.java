// Vuelca el desensamblado de un rango, con la dirección efectiva de los accesos relativos a r2/r13 y su valor
// (float y u32), más las llamadas. r2/r13 se leen del contexto del programa (los fija SetSDA.java).
// Copiado de WSR y adaptado. Uso: -postScript DisasmRange.java <inicio> <fin> <archivo_salida>
import ghidra.app.script.GhidraScript;
import ghidra.program.model.listing.*;
import ghidra.program.model.lang.*;
import ghidra.program.model.scalar.Scalar;
import ghidra.program.model.mem.*;
import java.io.*;
import java.math.BigInteger;
public class DisasmRange extends GhidraScript {
  public void run() throws Exception {
    String[] a = getScriptArgs();
    long s = Long.decode(a[0]), e = Long.decode(a[1]);
    Memory mem = currentProgram.getMemory();
    Listing L = currentProgram.getListing();
    var ctx = currentProgram.getProgramContext();
    BigInteger r2v = ctx.getValue(currentProgram.getRegister("r2"), toAddr(s), false);
    BigInteger r13v = ctx.getValue(currentProgram.getRegister("r13"), toAddr(s), false);
    long R2 = r2v == null ? 0 : r2v.longValue(), R13 = r13v == null ? 0 : r13v.longValue();
    try (PrintWriter pw = new PrintWriter(new FileWriter(a[2]))) {
      InstructionIterator it = L.getInstructions(toAddr(s), true);
      Function cur = null;
      while (it.hasNext()) {
        Instruction ins = it.next();
        if (ins.getAddress().getOffset() >= e) break;
        Function f = getFunctionContaining(ins.getAddress());
        if (f != null && f != cur && f.getEntryPoint().equals(ins.getAddress())) { pw.println(); pw.println("FUNC " + f.getEntryPoint() + " " + f.getName()); cur = f; }
        StringBuilder sb = new StringBuilder();
        sb.append(ins.getAddress()).append("  ").append(ins.toString());
        for (int op = 0; op < ins.getNumOperands(); op++) {
          Register base = null; Scalar sc = null;
          for (Object o : ins.getOpObjects(op)) { if (o instanceof Register) base = (Register) o; if (o instanceof Scalar) sc = (Scalar) o; }
          if (base != null && sc != null && (base.getName().equals("r2") || base.getName().equals("r13"))) {
            long ea = (base.getName().equals("r2") ? R2 : R13) + sc.getSignedValue();
            sb.append("   ; [").append(String.format("%08x", ea)).append("]");
            try { int w = mem.getInt(toAddr(ea)); sb.append(String.format(" = %08x f=%s", w, Float.toString(Float.intBitsToFloat(w)))); } catch (Exception ex) { sb.append(" (bss)"); }
          }
        }
        for (var r : ins.getReferencesFrom()) if (r.getReferenceType().isCall()) sb.append("   -> ").append(r.getToAddress());
        pw.println(sb);
      }
    }
    println("DisasmRange: ok");
  }
}
