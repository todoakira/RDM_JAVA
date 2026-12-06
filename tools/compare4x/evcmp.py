import re,json,sys
def load(f):
    t=open(f,'rb').read().decode('cp949','replace'); g={}
    for l in t.splitlines():
        l=l.split(';')[0].strip()
        if not l: continue
        v=l.split()
        try: v=[int(x) for x in v]
        except: continue
        if len(v)>=2: g[v[0]]=v[1:]
    return g
ours=json.load(open('/home/claude/rdm_java/data/events.json'))
ours={int(k):v for k,v in ours.items()}
for name,f in [('4.4','/home/claude/ex/s44/RedmoonSVR/Bin/Data/Event/EventInfo.rse'),('4.503','/home/claude/ex/s4503/RedMoonSvr4.503/Bin/Data/Event/EventInfo.rse'),('4.5','/home/claude/ex/svr45/Bin/Data/Event/EventInfo.rse')]:
    g=load(f); new=[(k,v) for k,v in g.items() if k not in ours]; chg=[(k,ours[k],v) for k,v in g.items() if k in ours and ours[k]!=v]
    gone=[k for k in ours if k not in g]
    print(name,'총',len(g),'우리',len(ours),'새',len(new),'바뀜',len(chg),'없어짐',len(gone))
    print('  새:',new[:40]); print('  바뀜:',chg[:25]); print('  종류별(새):',sorted(set(v[0] for k,v in new)))
