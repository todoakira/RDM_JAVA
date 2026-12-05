'use strict';
// 맵 칸의 넘어가기 표(+0x74, 칸 값 hi 의 (hi >> 3) & 0xff, Main.dll 맵 읽기 0x100361ab)를 assets/maps/N.json 의 links 로 넣는다.
//  원작 클라이언트는 마우스 아래 칸의 이 값이 0 이 아니면 커서를 나침반(cs_map, 종류 3)으로 바꾼다 (0x1001e8b1 → 0x100362b0).
//  맵 68 은 0xff 를 0 으로 본다 (0x100362b0 의 +0x7c == 0x44 검사). links 는 [x, y] 목록
// 사용법: node tools/add_links.js <Redmoon 클라이언트 폴더>
const fs = require('fs'), path = require('path');
const { findFile, parseRmmRaw } = require('./formats');
const src = process.argv[2];
const mapDir = findFile(findFile(src, 'DATAs'), 'Map');
const OUT = path.join(__dirname, '..', 'assets', 'maps');
let n = 0;
for (const f of fs.readdirSync(OUT)) {
  const no = parseInt(f); if (!(no >= 0) || !f.endsWith('.json')) continue;
  const rf = findFile(mapDir, `Map${String(no).padStart(5, '0')}.rmm`); if (!rf) continue;
  const raw = parseRmmRaw(fs.readFileSync(rf)), j = JSON.parse(fs.readFileSync(path.join(OUT, f), 'utf8'));
  if (raw.w !== j.w || raw.h !== j.h) { console.warn('크기 다름', no); continue; }
  const links = [];
  for (let y = 0; y < raw.h; y++) for (let x = 0; x < raw.w; x++) {
    const v = (raw.hi[y * raw.w + x] >>> 3) & 0xff;
    if (v && !(no === 68 && v === 0xff)) links.push([x, y]);
  }
  j.links = links; n++;
  fs.writeFileSync(path.join(OUT, f), JSON.stringify(j));
}
console.log('맵', n);
