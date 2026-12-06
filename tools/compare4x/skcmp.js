const fs=require('fs'); const { Reader } = require('/home/claude/rdm_java/tools/formats');
function load(f){ const r=new Reader(fs.readFileSync(f)); r.str(); const n=r.i32(), o={}; for(let i=0;i<n;i++){ const v={ a: r.u8(), b: r.str(), c: r.str(), d: r.i32(), e: r.u8(), f: r.u8(), g: r.i32(), h: r.i32(), i: r.i32(), j: r.u8(), k: r.i32(), l: r.i16() & 0xffff, m: r.i32(), n: r.u8(), o: r.i32(), p: r.i32() }; if (v.b!==''||v.d) o[i]=v; } return o; }
const ours=JSON.parse(fs.readFileSync('/home/claude/rdm_java/data/skills.json','utf8'));
for (const [n,f] of [['4.4','/home/claude/ex/s44/RedmoonSVR/Bin/Data/Skill/skill00.rmi'],['4.503','/home/claude/ex/s4503/RedMoonSvr4.503/Bin/Data/Skill/skill00.rmi']]) {
  const s=load(f); const add=Object.keys(s).filter(k=>!ours[k]); const chg=Object.keys(s).filter(k=>ours[k]&&JSON.stringify(s[k])!==JSON.stringify(ours[k]));
  console.log(n,'수',Object.keys(s).length,'우리',Object.keys(ours).length,'새',add.length,add.slice(0,30).join(','),'| 값 다름',chg.length);
  for (const k of chg.slice(0,6)) { const d=Object.keys(s[k]).filter(q=>JSON.stringify(s[k][q])!==JSON.stringify(ours[k][q])).map(q=>q+':'+JSON.stringify(ours[k][q])+'→'+JSON.stringify(s[k][q])); console.log('  ',k,d.join(' ').slice(0,150)); }
}
