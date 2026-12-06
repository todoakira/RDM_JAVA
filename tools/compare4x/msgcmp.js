const fs=require('fs');
function parse(f) { const b = fs.readFileSync(f); let p = 0;
  const len = () => { let n = b[p++]; if (n === 0xff) { n = b.readUInt16LE(p); p += 2; if (n === 0xffff) { n = b.readUInt32LE(p); p += 4; } } return n; };
  const cs = () => { const n = len(); const v = b.subarray(p, p + n); p += n; return v; };
  const dec = new TextDecoder(process.argv[3]||'euc-kr'); cs(); const cnt = b.readUInt32LE(p); p += 4; const o = {};
  for (let i = 0; i < cnt; i++) { cs(); const g = b.readUInt32LE(p), c = b.readUInt32LE(p + 4), n = b.readUInt32LE(p + 8); p += 12; ((o[g] ||= {})[c] ||= {})[n] = dec.decode(cs()); } return o; }
const a = parse(process.argv[2]); const ours = JSON.parse(fs.readFileSync('/home/claude/rdm_java/assets/messages.json','utf8'));
for (const g in a) for (const c in a[g]) { const add = Object.keys(a[g][c]).filter(n => !(ours[g] && ours[g][c] && n in ours[g][c]) && a[g][c][n].trim()); if (add.length) console.log(g + '/' + c, '새 번호', add.length, '| 예:', add.slice(0, 6).map(n => n + '=' + JSON.stringify(a[g][c][n]).slice(0, 40)).join(' ; ')); }
