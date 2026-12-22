import sys
sys.argv=[sys.argv[0]]+sys.argv[1:]
exec(open('/tmp/isla-re/reldis.py').read().split("if __name__")[0])
R=load(sys.argv[1])
tg=int(sys.argv[2],16)
for sec,pos,typ,mod,ts,add,tgt in R['relocs']:
    if mod!=0 and tgt==tg: print(hex(BASE+R['secs'][sec][0]+pos),typ,'sec',sec)
