import re,sys,subprocess
src, exe = sys.argv[1], sys.argv[2]
out = subprocess.run(['python3','/home/claude/tools/sym2.py',exe,'.'],capture_output=True,text=True).stdout
names={}
for l in out.splitlines():
    a,s=l.split(' ',1); names[int(a,16)]=re.sub(r'@@.*','',s).lstrip('?')
lines=open(src).read().splitlines()
res=[]
for i,l in enumerate(lines):
    for f in re.findall(r'(?:FUN_00([0-9a-f]{6})|(?:CMapServerClient(?:::|_))?\b(Process\w+))\(',l):
        nm = names.get(int(f[0],16), 'FUN_'+f[0]) if f[0] else f[1]+'@CMapServerClient'
        if not nm.startswith('Process'): continue
        for j in range(i,max(0,i-6),-1):
            m=re.search(r'case (0x[0-9a-f]+|\d+):',lines[j]) or re.search(r'iVar1 == (0x[0-9a-f]+|\d+)\)',lines[j])
            if m: res.append((int(m.group(1),0),nm)); break
for c,n in sorted(set(res)): print('%#x %s'%(c,n))
