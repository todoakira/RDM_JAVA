import sys,re,json
# 사용: btndesc.py 시작 끝 → 범위 안 CxDXCButton::Create (call [0x100ab0e0]) 마다 desc 글 자리(+0x118,+0x11c)·글 색(+0x120)
# 스택: 가져온 함수는 Ghidra 정리 크기(/tmp/mimp.txt) 또는 이름 풀이, 안쪽 함수는 ret N, 나머지(가상)는 직전 call 뒤 push 수
L=[l for l in open('/tmp/main_all.txt').read().split('\n') if l]
IDX={l.split()[0]:i for i,l in enumerate(L)}
PUR={}
for l in open('/tmp/mimp.txt'):
    a,n,p=l.rstrip('\n').split('\t'); p=int(p)
    if 0<=p<1000: PUR[int(a,16)]=p
MANG=json.load(open('/tmp/main_imports.json'))
SZ={'H':4,'I':4,'J':4,'K':4,'D':4,'E':4,'F':4,'G':4,'M':4,'N':8,'_N':4}
def mpurge(n):
    m=re.match(r'\?\w+@\w+@@[QIA](A|B)E(.*)',n)
    if not m: return None
    s=m.group(2)
    # 돌려주는 형 건너뛰기
    def skip(s):
        if s.startswith('_N'): return s[2:]
        if s[0] in 'PA' : # 포인터/참조
            s=s[2:]; return skip(s)
        if s[0] in 'VU':
            return s[s.index('@@')+2:]
        return s[1:]
    s=skip(s); tot=0
    while s and s[0] not in 'Z@' and s!='XZ':
        if s.startswith('X'): break
        if s[0] in 'VU' and s[0]!='P':
            nm=s[1:s.index('@@')]; tot+={'CRect':16,'CPoint':8,'CSize':8,'tagRECT':16,'tagPOINT':8}.get(nm,4)
        else: tot+=8 if s[0]=='N' else 4
        s=skip(s)
    return tot
def callee_purge(addr):
    if addr in PUR: return PUR[addr]
    n=MANG.get(hex(addr))
    if n:
        p=mpurge(n)
        if p is not None: return p
    i=IDX.get('%08x'%addr)
    if i is None: return None
    for j in range(i,min(i+4000,len(L))):
        w=L[j].split()
        if len(w)>1 and w[1]=='ret': return int(w[2],0) if len(w)>2 else 0
        if len(w)>1 and w[1]=='jmp' and w[2].startswith('dword ptr [0x100ab'): return callee_purge(int(w[-1].strip('[]'),16))
    return None
s,e=sys.argv[1],sys.argv[2]
ins=[l.split(None,2) for l in L if s<=l.split()[0]<=e]
esp=0; mem={}; reg={}; npush=0; lastmsg=None
def val(x):
    x=x.strip()
    if re.fullmatch(r'0x[0-9a-f]+|-?\d+',x): return int(x,0)&0xffffffff
    return reg.get(x)
def ea(x):
    m=re.match(r'(?:dword ptr )?\[esp(?: \+ (0x[0-9a-f]+|\d+))?\]$',x.strip())
    return esp+int(m.group(1) or '0',0) if m else None
out=[]
for k,t in enumerate(ins):
    a,op=t[0],t[1]; args=t[2] if len(t)>2 else ''
    if op=='push':
        esp-=4; npush+=1; p=ea(args); mem[esp]=mem.get(p) if p is not None else val(args) if not args.startswith('dword') else None
    elif op=='pop': esp+=4; npush=max(0,npush-1); reg[args]=None
    elif op=='add' and re.match(r'esp, (0x[0-9a-f]+|\d+)$',args): esp+=int(args.split(',')[1],0); npush=0
    elif op=='sub' and re.match(r'esp, (0x[0-9a-f]+|\d+)$',args): esp-=int(args.split(',')[1],0)
    elif op=='mov':
        d,src=[x.strip() for x in args.split(',',1)]
        p=ea(d)
        if p is not None: mem[p]=val(src); continue
        if re.fullmatch(r'e..',d):
            m=re.match(r'dword ptr \[(0x100ab[0-9a-f]+)\]',src)
            if m: reg[d]=('imp',int(m.group(1),16))
            elif src.startswith('dword'): reg[d]=mem.get(ea(src)) if ea(src) is not None else None
            else: reg[d]=val(src)
    elif op=='xor':
        m=re.match(r'(e..), (e..)',args)
        if m and m.group(1)==m.group(2): reg[m.group(1)]=0
    elif op=='lea':
        d,src=[x.strip() for x in args.split(',',1)]
        m=re.match(r'\[esp(?: \+ (0x[0-9a-f]+|\d+))?\]$',src)
        reg[d]=('esp',esp+int(m.group(1) or '0',0)) if m else None
    elif op=='call':
        tgt=None
        m=re.match(r'dword ptr \[(0x100ab[0-9a-f]+)\]$',args)
        if m: tgt=int(m.group(1),16)
        elif re.fullmatch(r'0x[0-9a-f]+',args): tgt=int(args,16)
        elif re.fullmatch(r'e..',args) and isinstance(reg.get(args),tuple) and reg[args][0]=='imp': tgt=reg[args][1]
        if tgt==0x100ab74c: lastmsg=mem.get(esp+4)
        if tgt==0x100ab744: lastmsg=mem.get(esp+8)
        if tgt==0x100ab0e0:
            d=mem.get(esp)
            if isinstance(d,tuple):
                b=d[1]; g=lambda o: mem.get(b+o)
                wd=g(0); out.append((a,g(0x118),g(0x11c),g(0x120),lastmsg)); lastmsg=None
            else: out.append((a,'desc?',d,None,lastmsg)); lastmsg=None
        pur=callee_purge(tgt) if tgt else None
        nxt=ins[k+1] if k+1<len(ins) else None
        if pur is None:
            cdecl = nxt and nxt[1]=='add' and nxt[2].startswith('esp,')
            pur = 0 if cdecl else 4*npush
        esp+=pur; npush=0
        for r in ('eax','ecx','edx'): reg[r]=None
for o in out: print(o[0],'msg',hex(o[4]) if isinstance(o[4],int) else o[4],'text',o[1],o[2],'color',hex(o[3]) if isinstance(o[3],int) else o[3])
