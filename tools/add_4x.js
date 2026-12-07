'use strict';
// 4 계열 원작 자료를 3944 자료 뒤에 덧붙인다 (docs/compare_4x.md).
//   - 아이템: 3944 ItemInfo05 는 150 번, ItemInfo06 은 199 번까지다. 4.4 서버의 같은 파일에서 그 뒤 번호를 붙인다
//     (5/151~193 새 퀘스트·나무 아이템, 6/200~254 생명수·보석상자·결혼반지·드림박스 등). 3944 에 있는 번호의 값은 건드리지 않는다.
//   - 특수 상점(35): DB 표 tblSpecialItemShop1. 3944·4.4 DB 는 이 표가 비어 있어 4.503 DB 의 살아 있는 줄을 읽는다
//     (표 페이지의 슬롯 배열이 가리키는 줄만). 4.503 은 중국 사설 꾸러미라 운영자 값일 수 있다.
// 사용: node tools/add_4x.js <4.4 서버 폴더> <4.503 서버 폴더>
//   예) node tools/add_4x.js ~/ex/s44/RedmoonSVR ~/ex/s4503/RedMoonSvr4.503
const fs = require('fs'), path = require('path');
const S44 = process.argv[2], S4503 = process.argv[3]; if (!S44 || !S4503) { console.error('4.4·4.503 서버 폴더를 주세요'); process.exit(1); }
const DATA = path.join(__dirname, '..', 'data');

// 1) 아이템: convert.js 와 같은 읽기
const items = JSON.parse(fs.readFileSync(path.join(DATA, 'items.json'), 'utf8'));
const kr = new TextDecoder('euc-kr');
for (const [k, from] of [[5, 151], [6, 200]]) {
  const b = fs.readFileSync(path.join(S44, 'Bin', 'Data', 'Item', 'Info', `ItemInfo0${k}.rsi`));
  let p = 1 + b[0]; p += 4; const cnt = b.readInt32LE(p); p += 4;
  const list = items[k]; let added = 0;
  for (let i = 0; i < cnt; i++) {
    const kind = b.readInt32LE(p), icon = b.readInt32LE(p + 4); p += 8;
    let n = b[p]; const name = kr.decode(b.subarray(p + 1, p + 1 + n)); p += 1 + n;
    n = b[p]; const desc = kr.decode(b.subarray(p + 1, p + 1 + n)); p += 1 + n;
    const v = []; for (let q = 0; q < 14; q++) v.push(b.readInt32LE(p + q * 4));
    const cls = b.readUInt16LE(p + 56), weight = b.readInt16LE(p + 58), type = b.readInt32LE(p + 62), grade = b[p + 66], range = b[p + 67], wt = b[p + 69], price = b.readInt32LE(p + 70); p += 74;
    if (i < from) continue;                              // 3944 에 있는 번호는 그대로
    list[i] = kind ? { name, desc, icon, hp: v[0], mp: v[1], atk: v[2], def: v[3], v: v.slice(4, 8), req: v[8], reqStat: v.slice(9, 13), fame: v[13], cls, weight, type, grade, range, wt, price, src: '4.4' } : null;
    added++;
  }
  console.log(`분류 ${k} 아이템 ${added} 개 덧붙임 (지금 ${list.length} 개)`);
}
fs.writeFileSync(path.join(DATA, 'items.json'), JSON.stringify(items));

// 2) 특수 상점 표: 7 개 int 칸 줄 (상태 바이트, 고정 길이 끝 0x20, 칸 수 7). 표 페이지의 슬롯 배열로 살아 있는 줄만 고른다
const d = fs.readFileSync(path.join(S4503, 'redmoon_Data.MDF'));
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

// 3) NPC 이벤트 표 (EventInfo.rse): 4.4 에만 있는 번호를 더한다.
//    15~22 맵 41·43 으로 가는 이동(15 는 3944 에도 있던 무기점 노점상의 이벤트), 45 종류 90(시그너스 NPC·수정구), 46~48 종류 91~93(결혼), 99
{
  const events = JSON.parse(fs.readFileSync(path.join(DATA, 'events.json'), 'utf8'));
  const t = new TextDecoder('euc-kr').decode(fs.readFileSync(path.join(S44, 'Bin', 'Data', 'Event', 'EventInfo.rse')));
  let added = 0;
  for (const line of t.split(/\r?\n/)) {
    const l = line.split(';')[0].trim(); if (!l) continue;
    const v = l.split(/\s+/).map(Number); if (v.some(Number.isNaN) || v.length < 2) continue;
    if (events[v[0]]) continue;
    events[v[0]] = v.slice(1); added++;
  }
  fs.writeFileSync(path.join(DATA, 'events.json'), JSON.stringify(events));
  console.log(`NPC 이벤트 ${added} 개 더함`);
}

// 4) 4.4 에 새로 놓인 NPC (Extra000NN.rme). 4.4 는 이름을 영어 식별자로 적었다. 보이는 이름은 같은 인물의 원작 한국어 이름
//    (Message.ctf 0/5: 60 시그너스남자, 61 시그너스여자, 62 시그너스아이, 82 화동, 86 사회자)을 쓴다.
//    결혼식장(11)·주택가3(29)·자유의마을(100)은 맵을 4.4 판으로 바꿀 때 함께 들어간다 (아래 5)
{
  const NAME = { SignusMale: '시그너스남자', SignusMessenger: '시그너스여자', SignusChild: '시그너스아이', FlowerKid: '화동', Emcee: '사회자' };
  for (const m of [3, 21]) {
    const f = path.join(DATA, 'maps', m + '.json'), d = JSON.parse(fs.readFileSync(f, 'utf8'));
    const t = new TextDecoder('euc-kr').decode(fs.readFileSync(path.join(S44, 'Bin', 'Data', 'Extra', `Extra${String(m).padStart(5, '0')}.rme`)));
    for (const line of t.split(/\r?\n/)) {
      const v = line.split(';')[0].trim().split(/\s+/); if (!v[0] || v[0][0] !== '+') continue;
      const id = v[0].slice(1); if (!NAME[id]) continue;
      const n = v.slice(1).map(Number);
      if (d.npcs.some(q => q.name === NAME[id])) continue;
      d.npcs.push({ name: NAME[id], img: n[0], event: n[1], rect: [n[2], n[3], n[4], n[5]], move: n[6] });
      console.log(`맵 ${m}: ${NAME[id]} 더함`);
    }
    fs.writeFileSync(f, JSON.stringify(d));
  }
}

// 5) 4.4 판 맵: 결혼식장(11)·주택가3(29). 3944 의 11 은 어디서도 가는 곳이 없는 병원 맵이고, 4.4 는 이 번호를 결혼식장으로 바꿨다.
//    그림(assets/maps/11·29.json, 새 바닥 574·575, 물체 3460~3467)은 4.4 클라이언트(Zeus)에서 convert.js·add_walkc·add_links·map_rects 로 만든다:
//      node tools/convert.js <Zeus 폴더> --map 11,29 (임시 폴더에서) → 그 맵 두 장과 새 그림만 옮긴다
//    서버 쪽: 이벤트 파일·서버 맵(.smm)은 4.4 것. 11 의 NPC 는 4.4 Extra00011(사회자). 29 는 3944 몬스터·NPC 를 두고 4.4 의 화동만 더한다.
//    자유의마을은 4.4 에서 100 번이다(그림 파일이 3944 의 300 과 같다). 4.4 Extra00100 의 시그너스남자를 우리 300 에 놓는다.
{
  const NAME = { SignusMale: '시그너스남자', FlowerKid: '화동', Emcee: '사회자' };
  const D44 = path.join(S44, 'Bin', 'Data'), pad = n => String(n).padStart(5, '0');
  const txt = f => fs.existsSync(f) ? new TextDecoder('euc-kr').decode(fs.readFileSync(f)) : '';
  const extras = m => txt(path.join(D44, 'Extra', `Extra${pad(m)}.rme`)).split(/\r?\n/).map(l => l.split(';')[0].trim().split(/\s+/)).filter(v => v[0] && v[0][0] === '+' && NAME[v[0].slice(1)])
    .map(v => { const n = v.slice(1).map(Number); return { name: NAME[v[0].slice(1)], img: n[0], event: n[1], rect: [n[2], n[3], n[4], n[5]], move: n[6] || 0 }; });
  const index = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'maps', 'index.json'), 'utf8'));
  for (const m of [11, 29]) {
    const f = path.join(DATA, 'maps', m + '.json'), d = JSON.parse(fs.readFileSync(f, 'utf8')), mi = index.find(x => x.id === m);
    d.events = {};
    for (const l of txt(path.join(D44, 'Event', `Event${pad(m)}.rse`)).split(/\r?\n/)) { const s = l.split(';')[0].trim(); if (!s) continue; const v = s.split(/\s+/).map(Number); if (v.length >= 2 && !v.some(isNaN)) d.events[v[0]] = v.slice(1); }
    // convert.js 와 같은 서버 맵 읽기 (CrsMap::Serialize 0x486af5)
    const b = fs.readFileSync(path.join(D44, 'Map', `Map${pad(m)}.smm`)); let p = 1 + b[0]; const w = b.readInt32LE(p), h = b.readInt32LE(p + 4); p += 8; p += 1 + b[p]; p += 4;
    if (w !== mi.w || h !== mi.h) throw new Error(`맵 ${m} 크기 다름`);
    const ev = Buffer.alloc(w * h); let uw = '', mw = '', xw = '';
    for (let i = 0; i < w * h; i++) {
      const hi = b.readUInt32LE(p + i * 8), lo = b.readUInt32LE(p + i * 8 + 4);
      ev[i] = ((hi & 0x3f) << 2) | (lo >>> 30); uw += ((hi >>> 16) & 1) | ((hi >>> 23) & 2); mw += ((hi >>> 17) & 1) | ((hi >>> 24) & 2); xw += ((hi >>> 18) & 1) | ((hi >>> 25) & 2);
    }
    d.ev = ev.toString('base64'); d.walkUser = uw; d.walkMop = mw; if (xw !== uw) d.walkExtra = xw; else delete d.walkExtra;
    if (m === 11) { d.spawns = []; d.npcs = extras(11); }
    else for (const n of extras(29)) if (!d.npcs.some(q => q.name === n.name)) d.npcs.push(n);
    fs.writeFileSync(f, JSON.stringify(d)); console.log(`맵 ${m}: 4.4 이벤트 ${Object.keys(d.events).length} 줄, NPC ${d.npcs.map(n => n.name).join(',')}`);
  }
  const f = path.join(DATA, 'maps', '300.json'), d = JSON.parse(fs.readFileSync(f, 'utf8'));
  for (const n of extras(100)) if (!d.npcs.some(q => q.name === n.name)) { d.npcs.push(n); console.log(`맵 300: ${n.name} 더함`); }
  fs.writeFileSync(f, JSON.stringify(d));
}

// 6) 4.4 에서 새로 생긴 몬스터 둘을 3944 방식으로: 쉐도우(그림 153, 맵 199~203)·화동(그림 37, 맵 177).
//    4.4 는 능력치를 레벨로 만든다 (InitializeMopInstance 0x46c0d0: u = (L/100 + 2L) × 비율합 / 100, 능력치 = 비율 × u / 100 × 무기 배수 + 10).
//    3944 는 MopInfo 에 능력치를 그대로 적는다. 두 값의 크기를 맞추는 기준(같은 4.4 레벨·장비로 나오는 3944 몬스터):
//     - 쉐도우: 4.4 에서 비하드(그림 98)와 레벨 2500·장비 2500·경험치 4231010 이 같다. 3944 비하드의 능력치 합 ÷ 4.4 식의 비하드 합을 곱한다.
//     - 화동: 맵 177 의 같은 몬스터(안드로·박쥐·케킬·리치맨1·리치맨2)끼리 3944 값 합 ÷ 4.4 식 값 합 (4.4 는 마릿수 가중 평균).
//    경험치도 같은 기준의 비율. 나머지(시야·속도·사거리·간격·기술)는 4.4 MopInfo 그대로. 배치(맵·마릿수·다시 나오는 시간·영역)는 4.4 Mop.rsm 그대로.
//    드롭: 화동은 4.4 확률 0 → 없음. 쉐도우는 3944 비하드 배치의 아이템 칸을 따른다 (4.4 드롭 표 체계는 3944 의 다섯 칸에 옮길 수 없다).
//    맵 43(방송대기실) 의 쉐도우 두 줄은 배틀용이라 넣지 않는다.
{
  const D44 = path.join(S44, 'Bin', 'Data', 'Mop'), mops = JSON.parse(fs.readFileSync(path.join(DATA, 'mops.json'), 'utf8'));
  const rows = f => new TextDecoder('euc-kr').decode(fs.readFileSync(path.join(D44, f))).split(/\r?\n/).map(l => l.split(';')[0].trim().split(/\s+/)).filter(c => c.length > 10 && /^\d+$/.test(c[0]));
  const info = {}; for (const c of rows('MopInfo.rsm')) info[+c[0]] = c.map(Number);
  const mult = w => w >= 1 && w <= 3 ? [13, 11, 11, 14] : w === 4 || w === 5 ? [10, 12, 14, 13] : w === 6 || w === 7 ? [11, 14, 11, 13] : [12, 12, 12, 12];
  const st44 = (L, img) => { const i = info[img], r = i.slice(15, 19), u = Math.floor((Math.floor(L / 100) + 2 * L) * (r[0] + r[1] + r[2] + r[3]) / 100), m = mult(i[4]); return r.map((x, k) => Math.floor(x * u / 100) * m[k] + 10); };
  const sum = a => a.reduce((s, x) => s + x, 0), uexp = e => e >>> 0;
  const kindOf = img => Object.keys(mops).find(k => mops[k].img === img);
  const mop = rows('Mop.rsm');
  // 기준 비율
  const wy = mops[kindOf(98)], wy44 = mop.find(c => c[2] === '98');
  const kShadow = sum([wy.str, wy.spi, wy.dex, wy.con]) / sum(st44(+wy44[3], 98)), eShadow = uexp(wy.exp) / +wy44[6];
  const m177 = JSON.parse(fs.readFileSync(path.join(DATA, 'maps', '177.json'), 'utf8')).spawns;
  let a39 = 0, a44 = 0, e39 = 0, e44 = 0;
  for (const img of [63, 64, 65, 95, 96]) {
    // 4.4 는 같은 몬스터를 레벨 120·170·220 줄로 나눠 둔다. 마릿수로 가중 평균한 값을 3944 의 한 값과 맞댄다
    const rs = mop.filter(c => c[0] === '177' && +c[2] === img && +c[7] === 0), n = sum(rs.map(c => +c[8]));
    const s = m177.find(x => mops[x.kind] && mops[x.kind].img === img && x.pattern === 0), v = mops[s.kind];
    a39 += v.str + v.spi + v.dex + v.con; a44 += sum(rs.map(c => +c[8] * sum(st44(+c[3], img)))) / n; e39 += uexp(v.exp); e44 += sum(rs.map(c => +c[8] * +c[6])) / n;
  }
  const kKid = a39 / a44, eKid = e39 / e44;
  const make = (img, L, exp, k, ke, name) => {
    const i = info[img], s = st44(L, img).map(x => Math.round(x * k));
    return { img, sight: i[2], speed: i[3], range: i[5], range2: i[6], interval: i[7], interval2: i[8], bullet: i[9], bullet2: i[10], skill: i[11], skill2: i[12], skillMs: i[13], skillMs2: i[14],
      str: s[0], spi: s[1], dex: s[2], con: s[3], exp: Math.min(0xffffffff, Math.round(exp * ke)), dir1: i[19] || 0, dir2: i[20] || 0, fame: 0, noOccupy: i[21] || 0, name, src: '4.4' };
  };
  // 종류 번호: 3944 의 마지막 번호 뒤에 (그림/레벨) 순서대로 고정
  for (const k of Object.keys(mops)) if (mops[k].src === '4.4') delete mops[k];
  const base = Math.max(...Object.keys(mops).map(Number)) + 1, ORDER = ['153/2500', '153/2700', '37/250'];
  const kindFor = (m, L) => { const kind = base + ORDER.indexOf(m.img + '/' + L); mops[kind] = m; return kind; };
  const wyDrops = (() => { const d = JSON.parse(fs.readFileSync(path.join(DATA, 'maps', '179.json'), 'utf8')).spawns.find(s => mops[s.kind] && mops[s.kind].img === 98); return d ? d.drops : []; })();
  const add = (map, list) => {
    const f = path.join(DATA, 'maps', map + '.json'), d = JSON.parse(fs.readFileSync(f, 'utf8'));
    d.spawns = d.spawns.filter(s => s.kind < base).concat(list);   // 3944 종류만 남기고 새로
    fs.writeFileSync(f, JSON.stringify(d));
  };
  const byMap = {};
  for (const c of mop) {
    const img = +c[2], map = +c[0]; if (!((img === 153 && map >= 199 && map <= 203) || (img === 37 && map === 177))) continue;
    const m = img === 153 ? make(153, +c[3], +c[6], kShadow, eShadow, '쉐도우') : make(37, +c[3], +c[6], kKid, eKid, '화동');
    const kind = kindFor(m, +c[3]), rc = (c[10] || '').match(/\((\d+),(\d+)\)\((\d+),(\d+)\)/).slice(1).map(Number);
    (byMap[map] ||= []).push({ name: m.name, kind, rect: rc, drops: img === 153 ? wyDrops : [], pattern: +c[7], count: +c[8], regen: +c[9] });
  }
  fs.writeFileSync(path.join(DATA, 'mops.json'), JSON.stringify(mops));
  for (const map of Object.keys(byMap)) { add(map, byMap[map]); console.log(`맵 ${map}: ${byMap[map].map(s => `${s.name}(종류 ${s.kind}) ${s.count}마리 ${s.regen}초`).join(', ')}`); }
  for (const k of Object.keys(mops)) if (mops[k].src === '4.4') { const v = mops[k]; console.log(`종류 ${k} ${v.name}: 근력 ${v.str} 정신 ${v.spi} 민첩 ${v.dex} 기골 ${v.con} 경험치 ${v.exp}`); }
}
