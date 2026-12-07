'use strict';
// 움직이는 바닥 표시: 바닥 한 칸의 장면(frame)에 그림(paint)이 둘 이상이면 원작은 그중 하나만 그린다.
//   고르는 번호 = (화면장 수 >> 2) % 그림 수 (Main.dll 0x10036770: CxFXFrame::GetPaintCount → Get((DAT_100c6bc0 >> 2) % n)). 물·불 같은 바닥이 이것이다.
//   convert.js 는 바닥 장면의 겹(그림)을 모두 한 줄로 이어 둔다. 여기서 그 줄이 그림 몇 개짜리 움직임인지 맵 파일에 tileAnim { 바닥 번호: 그림 수 } 로 적는다.
//   node tools/add_tile_anim.js <RMA 폴더> <Zeus 폴더>      (맵 11·29 는 Zeus 자료에서 왔다: tools/add_4x.js)
const fs = require('fs'), path = require('path');
const { findFile, parseRmm, parseRmd } = require('./formats');
const [rma, zeus] = process.argv.slice(2);
const OUT = path.join(__dirname, '..', 'assets', 'maps');
const src = n => (n === 11 || n === 29) ? zeus : rma;
const cache = new Map();
const tle = (root, n) => { const k = root + n; if (!cache.has(k)) { const f = findFile(findFile(findFile(root, 'DATAs'), 'Tle'), `tle${String(n).padStart(5, '0')}.rmd`); cache.set(k, f ? parseRmd(fs.readFileSync(f)) : null); } return cache.get(k); };
let maps = 0, defs = 0;
for (const f of fs.readdirSync(OUT).filter(f => /^\d+\.json$/.test(f))) {
  const n = +f.replace('.json', ''), file = path.join(OUT, f), m = JSON.parse(fs.readFileSync(file, 'utf8'));
  const rf = findFile(findFile(findFile(src(n), 'DATAs'), 'Map'), `Map${String(n).padStart(5, '0')}.rmm`); if (!rf) continue;
  const r = parseRmm(fs.readFileSync(rf)); if (r.w !== m.w || r.h !== m.h) { console.log(n, '크기가 다름'); continue; }
  const anim = {};
  for (let i = 0; i < m.ground.length; i++) {
    const di = m.ground[i]; if (di < 0) continue;
    const t = r.tiles[i], ent = t.tleFile && tle(src(n), t.tleFile)?.ents[t.tleIdx]; if (!ent || ent.length < 2) continue;
    const parts = m.tileDefs[di].length / 7;
    if (parts !== ent.length) { console.log(n, '바닥', di, '그림 수가 다름', parts, ent.length); continue; }
    anim[di] = ent.length;
  }
  delete m.tileAnim; if (Object.keys(anim).length) { m.tileAnim = anim; maps++; defs += Object.keys(anim).length; }
  fs.writeFileSync(file, JSON.stringify(m));
}
console.log(`움직이는 바닥이 있는 맵 ${maps}장, 바닥 ${defs}종`);
