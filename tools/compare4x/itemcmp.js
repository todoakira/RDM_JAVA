const fs=require('fs'), path=require('path');
const kr=new TextDecoder('euc-kr');
function read(f){ const b=fs.readFileSync(f); let p=1+b[0]; p+=4; const cnt=b.readInt32LE(p); p+=4; const L=[];
 for(let i=0;i<cnt;i++){ const kind=b.readInt32LE(p), icon=b.readInt32LE(p+4); p+=8; let n=b[p]; const name=kr.decode(b.subarray(p+1,p+1+n)); p+=1+n; n=b[p]; p+=1+n; const raw=b.subarray(p,p+74).toString('hex'); p+=74; L.push(kind?{name,icon,raw}:null);} return L; }
const ours=JSON.parse(fs.readFileSync('/home/claude/rdm_java/data/items.json','utf8'));
const B={ '3944':'/home/claude/ex/svr3944/Redmoon3944_Server/Bin', '4.4':'/home/claude/ex/s44/RedmoonSVR/Bin', '4.503':'/home/claude/ex/s4503/RedMoonSvr4.503/Bin', '4.5':'/home/claude/ex/svr45/Bin' };
for (let k=1;k<=9;k++){
  const row=[];
  for (const [v,d] of Object.entries(B)) { const f=[path.join(d,'Data/Item/Info',`ItemInfo0${k}.rsi`), path.join(d,'Data/Item',`ItemInfo0${k}.rsi`)].find(fs.existsSync); if(!f){row.push(v+':-');continue;} const L=read(f); row.push(v+':'+L.length+'('+L.filter(Boolean).length+')');
    if (v!=='3944') { const o=ours[k]||[]; const add=[],chg=[]; L.forEach((e,i)=>{ if(!e) return; const q=o[i]; if(!q) add.push(i+' '+e.name); else if(q.name!==e.name) chg.push(i+' '+q.name+'→'+e.name); }); if(add.length||chg.length) row.push(`\n   [${v}] 우리에 없음 ${add.length}: ${add.slice(0,40).join(', ')}${add.length>40?' …':''}\n   [${v}] 이름 다름 ${chg.length}: ${chg.slice(0,15).join(', ')}`); }
  }
  console.log('분류',k,'우리:'+(ours[k]||[]).length, row.join(' '));
}
