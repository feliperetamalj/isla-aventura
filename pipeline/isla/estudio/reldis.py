# REL disassembler: loads REL at base like GameCubeLoader (base+fileoff), applies relocations (self + DOL)
import sys,struct
from capstone import *
md=Cs(CS_ARCH_PPC,CS_MODE_32|CS_MODE_BIG_ENDIAN|CS_MODE_PS); md.skipdata=True
BASE=0x802f8820
def load(path):
    b=bytearray(open(path,'rb').read())
    u=lambda o: struct.unpack_from('>I',b,o)[0]
    mid=u(0); nsec=u(0xc); sio=u(0x10); bss=u(0x20); relo=u(0x24); impo=u(0x28); imps=u(0x2c)
    secs=[]
    for i in range(nsec):
        o=u(sio+i*8); s=u(sio+i*8+4); secs.append([o&~1,bool(o&1),s])
    # bss placement: after file end aligned
    bssaddr=(BASE+len(b)+0x1f)&~0x1f
    def secaddr(i):
        o,x,s=secs[i]
        return BASE+o if o else bssaddr
    relocs=[]
    for i in range(0,imps,8):
        mod=u(impo+i); p=u(impo+i+4); sec=-1; pos=0
        while True:
            off,typ,ts,add=struct.unpack_from('>HBBI',b,p); p+=8
            if typ==203: break
            if typ==202: sec=ts; pos=0; continue
            pos+=off
            if typ==201: continue
            tgt = add if mod==0 else secaddr(ts)+add
            relocs.append((sec,pos,typ,mod,ts,add,tgt))
    ann={}
    for sec,pos,typ,mod,ts,add,tgt in relocs:
        fo=secs[sec][0]+pos; a=BASE+fo
        if typ==1: struct.pack_into('>I',b,fo,tgt&0xffffffff)
        elif typ==4: struct.pack_into('>H',b,fo,tgt&0xffff)
        elif typ==5: struct.pack_into('>H',b,fo,(tgt>>16)&0xffff)
        elif typ==6: struct.pack_into('>H',b,fo,((tgt+0x8000)>>16)&0xffff)
        elif typ==10:
            w=struct.unpack_from('>I',b,fo)[0]; d=(tgt-a)&0x3fffffc
            struct.pack_into('>I',b,fo,(w&0xfc000003)|d)
        ann[a&~3]=(typ,mod,tgt)
    return dict(b=b,secs=secs,relocs=relocs,ann=ann,mid=mid,bssaddr=bssaddr,secaddr=secaddr)
def dis(R,a,e,out=sys.stdout):
    b=R['b']; o=a-BASE
    for i in md.disasm(bytes(b[o:o+(e-a)]),a):
        note=''
        if i.address in R['ann']:
            t,m,tg=R['ann'][i.address]; note='  ; ->%s%08x'%('DOL:' if m==0 else '',tg)
        out.write('%08x  %-8s %s%s\n'%(i.address,i.mnemonic,i.op_str,note))
if __name__=='__main__':
    R=load(sys.argv[1])
    if len(sys.argv)>2: dis(R,int(sys.argv[2],16),int(sys.argv[3],16))
    else:
        for i,(o,x,s) in enumerate(R['secs']): print(i,hex(o),x,hex(s),hex(BASE+o) if o else hex(R['bssaddr']))
