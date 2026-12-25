// Descompila funciones a <dir>/all.c y escribe:
//   funcs.txt   entrada, tamaño, nombre y llamadores (mismo formato que WSR/Votaciones)
//   funcs.tsv   entrada, mín, máx, nº de bytes, rangos del cuerpo, llamados (callees) y llamadores — para el hash de cuerpos
//   strxref.txt cadenas definidas y quién las usa (solo las del rango o las usadas desde funciones del rango)
// Copiado de WSR y adaptado (filtro por rango para no repetir el DOL en cada REL, 4 hilos por los 8 GB de RAM).
// Uso headless: -postScript DumpAll.java <dir_salida> [dirMin] [dirMax]
import ghidra.app.script.GhidraScript;
import ghidra.app.decompiler.*;
import ghidra.program.model.listing.*;
import ghidra.program.model.address.*;
import ghidra.program.model.symbol.*;
import ghidra.program.model.data.*;
import java.util.*;
import java.util.concurrent.*;
import java.io.*;
public class DumpAll extends GhidraScript {
  long min = 0, max = 0xffffffffL;
  boolean in(Address a) { long o = a.getOffset(); return o >= min && o <= max; }
  public void run() throws Exception {
    String[] args = getScriptArgs();
    String outDir = args[0];
    if (args.length > 1) min = Long.decode(args[1]);
    if (args.length > 2) max = Long.decode(args[2]);
    new File(outDir).mkdirs();
    Listing listing = currentProgram.getListing();
    List<Function> funcs = new ArrayList<>();
    for (Function f : listing.getFunctions(true)) if (in(f.getEntryPoint())) funcs.add(f);
    println("DumpAll: funciones en rango " + funcs.size());
    try (PrintWriter pw = new PrintWriter(new FileWriter(outDir + "/funcs.txt"));
         PrintWriter tsv = new PrintWriter(new FileWriter(outDir + "/funcs.tsv"))) {
      tsv.println("entry\tmin\tmax\tbytes\tranges\tcallees\tcallers\tname");
      for (Function f : funcs) {
        StringBuilder callers = new StringBuilder(), cl = new StringBuilder();
        for (Function c : f.getCallingFunctions(monitor)) { callers.append(c.getEntryPoint()).append(' '); if (cl.length() > 0) cl.append(','); cl.append(c.getEntryPoint()); }
        pw.println(f.getEntryPoint() + " " + f.getBody().getNumAddresses() + " " + f.getName() + " callers: " + callers);
        StringBuilder rg = new StringBuilder();
        for (AddressRange r : f.getBody().getAddressRanges()) { if (rg.length() > 0) rg.append(';'); rg.append(r.getMinAddress()).append('-').append(r.getMaxAddress()); }
        // llamados en orden de dirección del sitio de llamada
        TreeMap<Long, String> calls = new TreeMap<>();
        for (Address a : f.getBody().getAddresses(true)) {
          Instruction ins = listing.getInstructionAt(a);
          if (ins == null) continue;
          for (Reference r : ins.getReferencesFrom()) if (r.getReferenceType().isCall()) calls.put(a.getOffset(), r.getToAddress().toString());
        }
        tsv.println(f.getEntryPoint() + "\t" + f.getBody().getMinAddress() + "\t" + f.getBody().getMaxAddress() + "\t" + f.getBody().getNumAddresses()
          + "\t" + rg + "\t" + String.join(",", calls.values()) + "\t" + cl + "\t" + f.getName());
      }
    }
    ReferenceManager rm = currentProgram.getReferenceManager();
    try (PrintWriter pw = new PrintWriter(new FileWriter(outDir + "/strxref.txt"))) {
      DataIterator it = listing.getDefinedData(true);
      while (it.hasNext()) {
        Data d = it.next();
        if (!(d.getDataType() instanceof AbstractStringDataType) && !d.hasStringValue()) continue;
        StringBuilder sb = new StringBuilder();
        boolean keep = in(d.getAddress());
        for (Reference r : rm.getReferencesTo(d.getAddress())) {
          Function f = getFunctionContaining(r.getFromAddress());
          if (in(r.getFromAddress())) keep = true;
          sb.append(r.getFromAddress()).append("@").append(f == null ? "?" : f.getEntryPoint().toString()).append(' ');
        }
        if (keep) pw.println(d.getAddress() + "\t" + String.valueOf(d.getValue()).replace("\n", "\\n") + "\t" + sb);
      }
    }
    int nThreads = Integer.parseInt(System.getenv().getOrDefault("DUMP_HILOS", "4"));
    ConcurrentHashMap<Long, String> res = new ConcurrentHashMap<>();
    ExecutorService ex = Executors.newFixedThreadPool(nThreads);
    List<List<Function>> parts = new ArrayList<>();
    for (int i = 0; i < nThreads; i++) parts.add(new ArrayList<>());
    for (int i = 0; i < funcs.size(); i++) parts.get(i % nThreads).add(funcs.get(i));
    List<Future<?>> fs = new ArrayList<>();
    for (List<Function> part : parts) {
      fs.add(ex.submit(() -> {
        DecompInterface di = new DecompInterface();
        di.setOptions(new DecompileOptions());
        di.toggleCCode(true);
        di.toggleSyntaxTree(true);
        di.setSimplificationStyle("decompile");
        di.openProgram(currentProgram);
        for (Function f : part) {
          String c;
          try {
            DecompileResults r = di.decompileFunction(f, 60, monitor);
            if (r != null && r.decompileCompleted()) c = r.getDecompiledFunction().getC();
            else c = "/* decompile failed: " + (r == null ? "null" : r.getErrorMessage()) + " */\n";
          } catch (Exception e) { c = "/* exception " + e + " */\n"; }
          res.put(f.getEntryPoint().getOffset(), "// ==== FUNC " + f.getEntryPoint() + " " + f.getName() + "\n" + c);
        }
        di.dispose();
      }));
    }
    for (Future<?> fu : fs) fu.get();
    ex.shutdown();
    TreeMap<Long, String> sorted = new TreeMap<>(res);
    try (PrintWriter pw = new PrintWriter(new FileWriter(outDir + "/all.c"))) {
      for (String s : sorted.values()) pw.println(s);
    }
    println("DumpAll: descompiladas " + sorted.size());
  }
}
