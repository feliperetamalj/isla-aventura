import sys,struct
from capstone import *
exec(open('/tmp/isla-re/dol.py').read())
md=Cs(CS_ARCH_PPC,CS_MODE_32|CS_MODE_BIG_ENDIAN|CS_MODE_PS)
md.skipdata=True
def dis(a,b):
    o=a2o(a); code=D[o:o+(b-a)]
    for i in md.disasm(code,a):
        print('%08x  %-8s %s'%(i.address,i.mnemonic,i.op_str))
if __name__=='__main__':
    dis(int(sys.argv[1],16),int(sys.argv[2],16))
