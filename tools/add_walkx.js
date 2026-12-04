// data/maps/*.json 에 walkExtra(NPC 자리 비트 50/58, CrsMap::GetCanExistExtra 0x486230)만 더한다. convert.js 와 같은 읽기
// node tools/add_walkx.js <서버 Data 폴더>
// 3944 원작 맵은 212장 모두 walkUser 와 같아서 저장소의 data 에는 넣지 않았다 (world.js 는 없으면 walkUser 를 쓴다)
const fs = require('fs'), path = require('path');
const SRV = process.argv[2], DIR = path.join(__dirname, '..', 'data', 'maps');
const files = fs.readdirSync(path.join(SRV, 'Map')); let n = 0;
for (const f of fs.readdirSync(DIR)) {
  const no = parseInt(f); const j = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
  const name = files.find(x => x.toLowerCase() === `map${String(no).padStart(5, '0')}.smm`); if (!name || !j.walkUser) continue;
  const b = fs.readFileSync(path.join(SRV, 'Map', name)); let p = 1 + b[0]; const w = b.readInt32LE(p), h = b.readInt32LE(p + 4); p += 8; p += 1 + b[p]; p += 4;
  if (j.walkUser.length !== w * h) continue;
  let xw = ''; for (let i = 0; i < w * h; i++) { const hi = b.readUInt32LE(p + i * 8); xw += ((hi >>> 18) & 1) | ((hi >>> 25) & 2); }
  j.walkExtra = xw; fs.writeFileSync(path.join(DIR, f), JSON.stringify(j)); n++;
}
console.log('walkExtra', n);
