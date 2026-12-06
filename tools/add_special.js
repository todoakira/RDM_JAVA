'use strict';
// 특수 상점(35)과 생명수(6/200) 자료를 4.503 원작 서버에서 가져와 덧붙인다.
//   3944 서버의 ItemInfo06.rsi 는 199 번까지라 6/200 생명수 이후가 없다. 4.503 의 ItemInfo06.rsi (255 개)에서 200 번 이후를 붙인다.
//   특수 상점 목록은 파일이 아니라 DB 표 tblSpecialItemShop1 (ShopNumber, ItemKind, ItemIndex, ItemDurability, ItemCount, Price, InstantItem) 에 있다.
//   3944 DB 는 이 표가 비어 있어 4.503 DB (redmoon_Data.MDF) 의 살아 있는 줄을 읽는다: 표 페이지의 슬롯 배열이 가리키는 줄만.
// 사용: node tools/add_special.js <4.503 서버 폴더>   예) node tools/add_special.js ~/ex/s4503/RedMoonSvr4.503
const fs = require('fs'), path = require('path');
const SRV = process.argv[2]; if (!SRV) { console.error('4.503 서버 폴더를 주세요'); process.exit(1); }
const DATA = path.join(__dirname, '..', 'data');

// 1) 아이템: convert.js 와 같은 읽기
const items = JSON.parse(fs.readFileSync(path.join(DATA, 'items.json'), 'utf8'));
const b = fs.readFileSync(path.join(SRV, 'Bin', 'Data', 'Item', 'Info', 'ItemInfo06.rsi')), kr = new TextDecoder('euc-kr');
let p = 1 + b[0]; p += 4; const cnt = b.readInt32LE(p); p += 4;
const list = items[6]; let added = 0;
for (let i = 0; i < cnt; i++) {
  const kind = b.readInt32LE(p), icon = b.readInt32LE(p + 4); p += 8;
  let n = b[p]; const name = kr.decode(b.subarray(p + 1, p + 1 + n)); p += 1 + n;
  n = b[p]; const desc = kr.decode(b.subarray(p + 1, p + 1 + n)); p += 1 + n;
  const v = []; for (let q = 0; q < 14; q++) v.push(b.readInt32LE(p + q * 4));
  const cls = b.readUInt16LE(p + 56), weight = b.readInt16LE(p + 58), type = b.readInt32LE(p + 62), grade = b[p + 66], range = b[p + 67], wt = b[p + 69], price = b.readInt32LE(p + 70); p += 74;
  if (i < list.length) continue;                       // 3944 에 있는 것은 그대로 둔다
  list[i] = kind ? { name, desc, icon, hp: v[0], mp: v[1], atk: v[2], def: v[3], v: v.slice(4, 8), req: v[8], reqStat: v.slice(9, 13), fame: v[13], cls, weight, type, grade, range, wt, price, src: '4.503' } : null;
  added++;
}
fs.writeFileSync(path.join(DATA, 'items.json'), JSON.stringify(items));
console.log(`분류 6 아이템 ${added} 개 덧붙임 (지금 ${list.length} 개)`);

// 2) 특수 상점 표: 7 개 int 칸 줄 (상태 바이트, 고정 길이 끝 0x20, 칸 수 7). 표 페이지의 슬롯 배열로 살아 있는 줄만 고른다
const d = fs.readFileSync(path.join(SRV, 'redmoon_Data.MDF'));
const isRow = x => (d[x] === 0x10 || d[x] === 0x30) && d[x + 1] === 0 && d.readUInt16LE(x + 2) === 0x20 && d.readUInt16LE(x + 32) === 7;
const pages = new Set();
for (let x = 0; x + 34 < d.length; x++) {
  if (d[x + 2] !== 0x20 || !isRow(x)) continue;
  const k = d.readInt32LE(x + 8), dur = d.readInt32LE(x + 16), inst = d.readInt32LE(x + 28);
  if (d.readInt32LE(x + 4) === 35 && k === 6 && inst >= 0 && inst <= 1 && dur >= -1 && dur <= 4) pages.add(Math.floor(x / 8192));
}
const rows = [];
for (const pg of pages) {
  const base = pg * 8192, slots = d.readUInt16LE(base + 0x16);
  for (let s = 0; s < slots; s++) {
    const o = d.readUInt16LE(base + 8192 - 2 * (s + 1)); if (!o) continue;
    const x = base + o; if (!isRow(x)) continue;
    const r = []; for (let q = 0; q < 7; q++) r.push(d.readInt32LE(x + 4 + q * 4));
    if (r[0] !== 35) continue;                          // 35 번 상점만 (같은 페이지의 33 번 한 줄은 쓰지 않는 시험 줄)
    // 이 백업의 두 줄은 한 비트가 깨져 있다 (+256): 6/97 내구 260 → 4, 6/462 → 6/206 (같은 표의 지난 판에 4 와 206 으로 남아 있다)
    if (r[3] === 260) r[3] = 4;
    if (r[2] === 462) r[2] = 206;
    rows.push({ k: r[1], i: r[2], d: r[3], count: r[4], price: r[5], instant: r[6] });
  }
}
// 원작 읽는 순서: InstantItem, ItemKind, ItemIndex, ItemDurability desc (CSpecialItemShop::ReadAllShopItem 의 SELECT)
rows.sort((a, b) => a.instant - b.instant || a.k - b.k || a.i - b.i || b.d - a.d);   // desc 는 내구에만 붙는다
fs.writeFileSync(path.join(DATA, 'special_shop.json'), JSON.stringify(rows));
console.log(`특수 상점 ${rows.length} 줄`);
