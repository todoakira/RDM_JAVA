exec(open('t3.py').read().split("for nm,a,b")[0])
W,H=12,9
src=[KEY]*(W*H)
for y in range(2,7):
  for x in range(3,9): src[y*W+x]=0x4210
src[4*W+5]=KEY  # hole
dst=[0]*(W*H)
for f in (0x202,0x200,0x2):
  out=draw(src,dst,W,H,P(f,col=(255,255,255)))
  print(hex(f))
  for y in range(H): print(''.join('#' if out[y*W+x] else ('o' if src[y*W+x]!=KEY else '.') for x in range(W)))
