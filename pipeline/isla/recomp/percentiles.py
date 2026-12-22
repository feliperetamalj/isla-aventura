# Uso: python3 percentiles.py tiempos.txt [desde] [hasta] → p50/p95/p99/máx en ms por retrace (archivo de WP_TIEMPOS).
import sys
f = sys.argv[1]; a = int(sys.argv[2]) if len(sys.argv) > 2 else 0; b = int(sys.argv[3]) if len(sys.argv) > 3 else 1 << 62
v = sorted(int(ns) / 1e6 for i, ns in (l.split() for l in open(f)) if a <= int(i) < b)
p = lambda q: v[min(len(v) - 1, int(q * len(v)))]
print(f"n={len(v)} p50={p(.5):.2f} p95={p(.95):.2f} p99={p(.99):.2f} max={v[-1]:.1f} media={sum(v)/len(v):.2f} ms")
