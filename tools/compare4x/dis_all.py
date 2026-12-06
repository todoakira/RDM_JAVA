import pefile, sys
from capstone import *
f, out = sys.argv[1], sys.argv[2]
pe=pefile.PE(f); b=pe.OPTIONAL_HEADER.ImageBase
t=[s for s in pe.sections if s.Name.startswith(b'.text')][0]
code=t.get_data(); md=Cs(CS_ARCH_X86,CS_MODE_32); md.skipdata=True
with open(out,'w') as o:
    for i in md.disasm(code,b+t.VirtualAddress):
        o.write('%x %s %s\n'%(i.address,i.mnemonic,i.op_str))
