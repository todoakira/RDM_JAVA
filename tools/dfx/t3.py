import sys; sys.path.insert(0,'.')
exec(open('emu.py').read())
def P(flags, a=0,b=0,c=0, col=(0,0,0), six=(0,0,0,0,0,0)):
  return struct.pack('<4I', flags,a&0xffffffff,b,c)+bytes(col)+b'\0'*5+struct.pack('<6I',*six)
def chk(name, par, f):
  bad=0
  for d in range(32):
    src=[]; 
    for s in range(32):
      v=(s<<10)|(s<<5)|s
      if v==KEY: v^=1
      src.append(v)
    dst=[(d<<10)|(d<<5)|d]*32
    out=draw(src,dst,32,1,par)
    for s in range(32):
      sv=src[s]; ss=[(sv>>10)&31,(sv>>5)&31,sv&31]
      got=[(out[s]>>10)&31,(out[s]>>5)&31,out[s]&31]
      exp=[f(ss[k],d,k) for k in range(3)]
      if got!=exp:
        bad+=1
        if bad<4: print(name,'s',ss,'d',d,'got',got,'exp',exp)
  print(name,'mismatch',bad)
fl=lambda x:int(x)




for nm,a,b in [('add',100,100),('add150',150,100),('add200',200,100),('sub',-100,100),('b25',25,75)]:
  chk(nm, P(4,a,b), lambda s,d,k,a=a,b=b: max(0,min(31, (s*a//100 if a>=0 else -((s*-a)//100)) + d*b//100)))
