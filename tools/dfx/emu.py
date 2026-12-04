import pefile, struct, sys
from unicorn import *
from unicorn.x86_const import *
pe = pefile.PE('/home/claude/ex/rma/Redmoon/Dfx_p5s.dll')
B = pe.OPTIONAL_HEADER.ImageBase
img = pe.get_memory_mapped_image()
mu = Uc(UC_ARCH_X86, UC_MODE_32)
mu.mem_map(B, 0x40000); mu.mem_write(B, bytes(img))
STK = 0x200000; mu.mem_map(STK, 0x100000)
HEAP = 0x400000; mu.mem_map(HEAP, 0x400000)
STOP = 0x900000; mu.mem_map(STOP, 0x1000); mu.mem_write(STOP, b'\xc3')
heap = [HEAP]
def alloc(n):
    a = heap[0]; heap[0] += (n + 15) & ~15; return a
tab = struct.unpack('<16I', img[0x1002019d - B:0x1002019d - B + 64])
def call(fn, **r):
    sp = STK + 0x80000
    mu.mem_write(sp, struct.pack('<I', STOP)); mu.reg_write(UC_X86_REG_ESP, sp)
    for k, v in r.items(): mu.reg_write(getattr(sys.modules['unicorn.x86_const'], 'UC_X86_REG_' + k.upper()), v & 0xffffffff)
    mu.emu_start(tab[fn], STOP, count=50000000)
    return {k: mu.reg_read(getattr(sys.modules['unicorn.x86_const'], 'UC_X86_REG_' + k.upper())) for k in ('eax','ebx','ecx','edx','esi','edi')}
tb = alloc(0x17700)
r = call(1, eax=1, ebx=tb, ecx=1)
HEAP_BASE = heap[0]
def bitplane(w, h, pix):
    p = alloc(w * h * 2); mu.mem_write(p, struct.pack('<%dH' % (w*h), *pix))
    bp = alloc(0x20); mu.mem_write(bp, struct.pack('<7I', p, w, h, 1, w * 2, 0, 0)); return bp, p
KEY = 0x7c1f
def rle_of(w, h, pix):
    bp, _ = bitplane(w, h, pix)
    hdr = alloc(0x40); data = alloc(0x10000); org = alloc(8); mu.mem_write(org, b'\0'*8)
    r = call(3, eax=KEY, esi=bp, edi=hdr, ebx=data, edx=org)
    return hdr
def draw(src_pix, dst_pix, w, h, params):
    heap[0] = HEAP_BASE
    hdr = rle_of(w, h, src_pix)
    bp, p = bitplane(w, h, dst_pix)
    pa = alloc(0x40); mu.mem_write(pa, params.ljust(0x40, b'\0'))
    r = call(6, eax=0, ebx=0, ecx=0, edx=pa, esi=hdr, edi=bp)
    return list(struct.unpack('<%dH' % (w*h), mu.mem_read(p, w*h*2)))
