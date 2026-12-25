import sys,struct
exec(open('/tmp/isla-re/reldis.py').read().split("if __name__")[0])
R=load(sys.argv[1]); b=R['b']
a=int(sys.argv[2],16); n=int(sys.argv[3])
for i in range(n):
    o=a-BASE+4*i
    w=struct.unpack_from('>I',b,o)[0]
    print(hex(a+4*i), '%08x'%w, struct.unpack_from('>i',b,o)[0])
