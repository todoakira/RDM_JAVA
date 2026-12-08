'use strict';
// 레드문 JS 클라이언트: 화면 그리기와 입력만 담당한다. 판정은 모두 서버가 한다.
const $ = id => document.getElementById(id);
const cv = $('cv'), ctx = cv.getContext('2d');
const CH = 16;                 // 바닥 캐시 한 덩어리의 크기(타일)
const ANIM_MS = 50;            // 동작표 한 칸의 재생 시간
const FONT = 'Gulim, GulimChe, 굴림, Dotum, "Malgun Gothic", sans-serif';   // 원작 글꼴은 굴림 쪽 (도움말 창 글꼴 높이 -12, 대화 줄 0x1000de8c)

let map = null, ws = null, myId = 0, safeStr = '', stat = null;
let zoom = 1, altHeld = false, ctrlHeld = false;
// 게임 화면 800×600 판 (#stage) 을 창에 맞춰 키운다. 마우스의 창 좌표는 sx·sy 로 판 좌표가 된다
const STAGE = { k: 1, x: 0, y: 0 };
const sx = c => (c - STAGE.x) / STAGE.k, sy = c => (c - STAGE.y) / STAGE.k;
window.toStage = (cx, cy) => ({ x: sx(cx), y: sy(cy) }); window.stageK = () => STAGE.k;
function fitStage() {
  const k = Math.min(innerWidth / 800, innerHeight / 600); STAGE.k = k; STAGE.x = Math.round((innerWidth - 800 * k) / 2); STAGE.y = Math.round((innerHeight - 600 * k) / 2);
  const st = document.getElementById('stage'); if (st) st.style.transform = `translate(${STAGE.x}px, ${STAGE.y}px) scale(${k})`;
}
fitStage(); addEventListener('resize', fitStage);
// 달리기: 걷기를 시작할 때 ALT(VK_MENU 0x12)를 누르고 있고 기력이 0 보다 크면 (Main.dll 0x10011c07~0x10011c3f, 내 종류 0~9 일 때).
//   기력 0 알림을 받으면 달리기를 끈다 (0x10024d53~0x10024d5c) → 서버도 기력 0 이면 걷게 한다
const wantRun = () => { const me = ents.get(myId); return altHeld && !!stat && stat.sp > 0 && !!me && me.chr >= 0 && me.chr <= 9; };
const ents = new Map();        // 주인공과 몬스터 전부 (id -> 개체)
const images = { tle: new Map(), obj: new Map() };
const chrSets = new Map();     // 캐릭터 그림 묶음 (번호 -> {def, img})
const chunks = new Map();
const ground = new Map();      // 바닥에 떨어진 아이템
const icoSets = new Map();     // 아이템 아이콘 묶음 (분류 -> {def, img})
let myPk = 0;
const ignored = new Set(); let ignoreAll = false;   // 귓속말 거부 목록 (클라이언트가 가진다)
let objBuckets = null, marker = null, redrawTiles = false, hoverId = 0, nameId = 0, hoverItem = 0, targetId = 0, mouse = null, inv = { money: 0, items: [] };

// ---------- 자료 불러오기 ----------
function image(kind, id) {
  const m = images[kind]; let e = m.get(id);
  if (!e) {
    e = { img: new Image(), ok: false };
    e.img.onload = () => { e.ok = true; if (kind === 'tle') redrawTiles = true; };
    e.img.src = `assets/${kind}/${id}.png`;
    m.set(id, e);
  }
  return e.ok ? e.img : null;
}
const ACT = { walk: 0, run: 1, attack: 2, attack2: 3, hit: 4, stand: 6, die: 57 };   // 동작 번호 (원본 정의 파일 기준)
// 무기 갈래마다 동작 번호가 바뀐다 (Main.dll 0x10032a80 무기 없음, 0x10030788 갈래 1~7): [걷기, 달리기, 공격, 공격2, 맞음, (+0x100), 서기]
const ACT_SET = { 0: [0, 1, 2, 3, 4, 5, 6], 1: [7, 8, 9, 10, 11, 12, 13], 2: [14, 15, 16, 16, 18, 19, 20], 3: [21, 22, 23, 23, 25, 26, 27], 4: [28, 29, 30, 31, 32, 33, 34],
  5: [35, 36, 37, 38, 39, 40, 41], 6: [0, 1, 44, 44, 4, 5, 6], 7: [0xac, 0xaa, 0xa7, 0xa7, 0xa9, 0xa8, 0xab] };
const ACT_IDX = { walk: 0, run: 1, attack: 2, attack2: 3, hit: 4, stand: 6 };
// 그 그림에 동작이 없으면 무기 없는 동작을 쓴다 (원작 그림에는 그 캐릭터가 드는 무기의 동작만 있다)
function actNo(e, s, name) { const k = ACT_IDX[name]; if (k === undefined) return ACT[name]; const set = !e.mob && !e.npc && !e.obj && ACT_SET[e.wc || 0]; const n = set ? set[k] : ACT[name]; return s.def.anims[n] ? n : ACT[name]; }
function chrSet(no) {
  let s = chrSets.get(no);
  if (!s) {
    s = { def: null, pages: [] }; chrSets.set(no, s);
    fetch(`assets/chr/${no}.json`).then(r => r.ok ? r.json() : null).then(d => { s.def = d; }).catch(() => {});
  }
  return s.def ? s : null;
}
// 염색: 겹 속성 0x200 은 +0x4154 색, 0x400 은 +0x4155 색 (Main.dll 0x10031762~0x100317b6, 0x1003007f). 색 번호 30 이상이면 그대로.
//   칠하기는 DigitalFX 효과 0x80 (Dfx_p5s.dll 0x10004c34): 그림 점의 파랑 5비트를 번호로 색표 32칸에서 고른다.
//   색표 30줄 × 32칸은 Main.dll 0x1009a6e0 이 만든다 (data/dye.json)
let DYE = null; fetch('data/dye.json').then(r => r.json()).then(d => { DYE = d.map(row => row.map(h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)])); }).catch(() => {});
function dyed(s, no, f, fi, hair, cloth) {
  if (!DYE || !s.def.dye || !(hair < 30 || cloth < 30)) return null;
  const key = `${fi}/${hair}/${cloth}`; s.dyed ||= new Map();
  let cv = s.dyed.get(key); if (cv !== undefined) return cv;
  const img = chrPage(s, no, f[0]); let m = s.pages['m' + f[0]];
  if (!m) { m = s.pages['m' + f[0]] = { img: new Image(), ok: false }; m.img.onload = () => { m.ok = true; }; m.img.onerror = () => { m.bad = true; }; m.img.src = `assets/chr/${no}_${f[0]}m.png`; }
  if (m.bad) { s.dyed.set(key, null); return null; }
  if (!img || !m.ok) return null;
  const w = f[3], h = f[4]; cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d'); g.drawImage(img, f[1], f[2], w, h, 0, 0, w, h);
  const t = document.createElement('canvas'); t.width = w; t.height = h; const tg = t.getContext('2d'); tg.drawImage(m.img, f[1], f[2], w, h, 0, 0, w, h);
  const a = g.getImageData(0, 0, w, h), b = tg.getImageData(0, 0, w, h).data, d = a.data;
  for (let i = 0; i < d.length; i += 4) {
    const row = b[i] ? (hair < 30 ? DYE[hair] : null) : b[i + 1] ? (cloth < 30 ? DYE[cloth] : null) : null; if (!row) continue;
    const q = row[d[i + 2] >> 3]; d[i] = q[0]; d[i + 1] = q[1]; d[i + 2] = q[2];
  }
  g.putImageData(a, 0, 0);
  if (s.dyed.size > 600) s.dyed.clear();
  s.dyed.set(key, cv); return cv;
}
// ---------- 겹 그림 (tools/layers.js, ExStage CxFXPaint::Draw_CZV 0x10016b00) ----------
const layerSets = new Map();
function layerSet(no) {
  let s = layerSets.get(no);
  if (!s) { s = { def: null, pages: [], bad: false }; layerSets.set(no, s); fetch(`assets/chr/${no}L.json`).then(r => r.ok ? r.json() : null).then(d => { if (d) s.def = d; else s.bad = true; }).catch(() => { s.bad = true; }); }
  return s;
}
function layerPage(s, no, pg) {
  let e = s.pages[pg];
  if (!e) { e = s.pages[pg] = { img: new Image(), ok: false }; e.img.onload = () => { e.ok = true; }; e.img.src = `assets/chr/${no}_L${pg}.png`; }
  return e.ok ? e.img : null;
}
// 염색 (Dfx 0x80, ExStage 번호 0xb): 점의 파랑 5비트로 색표 32칸에서 고른다. 그림·색표마다 한 번 만들어 둔다
const dyeCache = new Map();
function dyeImg(img, r, row) {
  const k = r.join(',') + '/' + row; let cv = dyeCache.get(k); if (cv) return cv;
  cv = document.createElement('canvas'); cv.width = r[3]; cv.height = r[4];
  const g = cv.getContext('2d'); g.drawImage(img, r[1], r[2], r[3], r[4], 0, 0, r[3], r[4]);
  const a = g.getImageData(0, 0, r[3], r[4]), d = a.data, P = DYE[row];
  for (let i = 0; i < d.length; i += 4) if (d[i + 3]) { const q = P[d[i + 2] >> 3]; d[i] = q[0]; d[i + 1] = q[1]; d[i + 2] = q[2]; }
  g.putImageData(a, 0, 0); if (dyeCache.size > 3000) dyeCache.clear(); dyeCache.set(k, cv); return cv;
}
// 캐릭터 한 항목(ent)을 겹마다 그린다. 그림 순번 표 [{0x80, 무기 순번}, {모두, 0}], 효과 표 [{0x20·0x620, 효과}, {0x200, 0xb, 머리 색표}, {0x400, 0xb, 옷 색표}, {모두, 0xff}]
//   (Main.dll 캐릭터 만들기 0x1002fe10: +4·+8 순번 표, +0xc·+0x10 효과 표, 0x10031730: 색표는 정보 +0x24·+0x25, 30 이상이면 0xfe = 그리지 않음)
function drawLayers(s, e, ent, x0, y0) {
  const D = s.def, ls = D.ents[ent]; if (!ls) return;
  const player = !e.mob && !e.npc && !e.obj, cf = charFx(e), m0 = cf && cf !== 2 ? 0x620 : 0x20, f0 = cf || 0xff;
  const hair = player ? (e.hair ?? 255) : 0, cloth = player ? (e.cloth ?? 255) : 0;
  for (const [rt, z, dx, dy, ids] of ls) {
    const id = ids.length > 1 ? ids[(rt & 0x80) ? (e.wi || 0) : 0] : ids[0]; if (id === undefined || id < 0) continue;
    let fx, par = 0;
    if (rt & m0) fx = f0; else if (rt & 0x200) { fx = hair < 30 ? 0xb : 0xfe; par = hair; } else if (rt & 0x400) { fx = cloth < 30 ? 0xb : 0xfe; par = cloth; } else fx = 0xff;
    if (fx === 0xff) fx = z;
    if (fx === 0xfe) continue;
    const r = D.imgs[id]; if (!r) continue;
    const img = layerPage(s, e.chr, r[0]); if (!img) continue;
    const X = x0 + dx + r[5], Y = y0 + dy + r[6];
    if (fx === 0xb) { if (DYE) ctx.drawImage(dyeImg(img, r, par), X, Y); continue; }
    if (fx && DFX[fx]) dfxDraw(fx, img, r[1], r[2], r[3], r[4], X, Y);
    else ctx.drawImage(img, r[1], r[2], r[3], r[4], X, Y, r[3], r[4]);
  }
}
function chrPage(s, no, pg) {
  let e = s.pages[pg];
  if (!e) { e = s.pages[pg] = { img: new Image(), ok: false }; e.img.onload = () => { e.ok = true; }; e.img.src = `assets/chr/${no}_${pg}.png`; }
  return e.ok ? e.img : null;
}
// 아이콘 묶음: 항목 2n 이 소지품 칸 그림, 2n+1 이 바닥에 놓인 그림이다
function icoSet(k) {
  let s = icoSets.get(k);
  if (!s) {
    s = { def: null, img: new Image(), ok: false }; icoSets.set(k, s);
    fetch(`assets/ico/${k}.json`).then(r => r.ok ? r.json() : null).then(d => { if (!d) return; s.def = d; s.img.onload = () => { s.ok = true; drawInv(); }; s.img.src = `assets/ico/${k}_0.png`; }).catch(() => {});
  }
  return s.ok ? s : null;
}
const icoFrame = (s, icon, onGround) => { const e = s.def.entries[icon * 2 + (onGround ? 1 : 0)]; return e >= 0 ? s.def.frames[e] : null; };
// 한 자리에 쌓인 아이템은 맨 위 하나만 보이고 누를 수 있다. 오른쪽 단추로 누르면 다음 것이 위로 온다 (0x10011e2c → 0x10038e30: 끝이면 처음으로)
const pileTop = new Map();
const pileKey = g => g.x + ' ' + g.y + ' ' + g.z;
function pileOf(g) { const k = pileKey(g); return [...ground.values()].filter(q => pileKey(q) === k); }
function topOf(g) { const L = pileOf(g); return L[(pileTop.get(pileKey(g)) || 0) % L.length]; }
function groundAt(wx, wy) {
  for (const g of ground.values()) { const [gx, gy] = cellPx(g.x, g.y, g.z); if (Math.abs(wx - gx) <= 18 && Math.abs(wy - gy) <= 14) return topOf(g); }
  return null;
}
const seqOf = (s, act, dir) => (s.def.anims[act] && (s.def.anims[act][dir] || s.def.anims[act][2])) || null;
async function loadAssets(mapId) {
  map = await fetch(`assets/maps/${mapId}.json`).then(r => r.json());
  map.pw = map.w * map.tw; map.ph = map.h * map.th;
  // 오브젝트 조각을 덩어리별로 묶어 둔다 (화면에 보이는 것만 빨리 찾기 위해)
  objBuckets = new Map();
  const xs = new Map(); for (let i = 0; i < (map.xStatic || []).length; i += 2) xs.set(map.xStatic[i], map.xStatic[i + 1]);
  for (let i = 0; i < map.objs.length; i += 3) {
    const x = map.objs[i], y = map.objs[i + 1], d = map.objDefs[map.objs[i + 2]];
    const o = { d, x: x * map.tw + d[5], y: y * map.th + d[6], key: y * map.th + d[7], xr: xs.get(i / 3) || 0 };
    const k = ((y / CH) | 0) * 1000 + ((x / CH) | 0);
    if (!objBuckets.has(k)) objBuckets.set(k, []);
    objBuckets.get(k).push(o);
  }
  // 움직이는 오브젝트: 장마다 겹 목록이 따로 있다. 그릴 때 화면장 수로 장을 고른다 (Main.dll 0x100363e0)
  const an = map.animObjs || [], xa = map.xAlt || [];
  // 바뀌는 문 (맵 0x47): 열린 곳(패킷 0x38f)의 정적 오브젝트 0x185 대신 움직이는 0x184 를 그린다 (Main.dll 0x100363e0, 0x10027c55)
  const list = []; for (let i = 0; i < an.length; i += 3) list.push([an[i], an[i + 1], an[i + 2], 0]); for (let i = 0; i < xa.length; i += 4) list.push([xa[i], xa[i + 1], xa[i + 2], -xa[i + 3]]);
  for (const [x, y, ai, xr] of list) {
    const A = map.objAnims[ai];
    for (const v of Object.keys(A.frames)) for (const di of A.frames[v]) {
      const d = map.objDefs[di];
      const o = { d, x: x * map.tw + d[5], y: y * map.th + d[6], key: y * map.th + d[7], anim: A, v: Number(v), xr };
      const k = ((y / CH) | 0) * 1000 + ((x / CH) | 0);
      if (!objBuckets.has(k)) objBuckets.set(k, []);
      objBuckets.get(k).push(o);
    }
  }
}
// 화면장 수: 원작은 화면을 한 장 그릴 때마다 (50ms) 하나 올린다 (0x10036784). 표는 거꾸로 읽힌다: 표[(길이 − 수 % 길이) % 길이]
const animVal = (A, now) => { const n = Math.floor(now / ANIM_MS), L = A.seq.length; return A.seq[(L - n % L) % L]; };

// ---------- 바닥: 덩어리 단위로 미리 그려 두고 재사용 ----------
// 움직이는 바닥 (map.tileAnim, tools/add_tile_anim.js): 그림 여럿 중 (화면장 수 >> 2) % 그림 수 번째 하나만 그린다 (Main.dll 0x10036770).
//   그런 바닥이 든 덩어리는 고르는 번호가 바뀔 때마다 다시 그린다
let tilePhase = 0;
function chunk(cx, cy) {
  const k = cy * 1000 + cx; let c = chunks.get(k);
  if (c && c.done && (!c.anim || c.phase === tilePhase)) return c.cv;
  if (!c) { c = { cv: document.createElement('canvas'), done: false }; c.cv.width = CH * map.tw; c.cv.height = CH * map.th; chunks.set(k, c); }
  else if (!redrawTiles && !(c.anim && c.phase !== tilePhase)) return c.cv;
  const g = c.cv.getContext('2d'); let all = true;
  if (c.anim) g.clearRect(0, 0, c.cv.width, c.cv.height);
  c.phase = tilePhase;
  for (let ty = 0; ty < CH; ty++) for (let tx = 0; tx < CH; tx++) {
    const mx = cx * CH + tx, my = cy * CH + ty;
    if (mx >= map.w || my >= map.h) continue;
    const di = map.ground[my * map.w + mx]; if (di < 0) continue;
    const d = map.tileDefs[di], an = map.tileAnim && map.tileAnim[di];
    if (an) c.anim = true;
    for (let i = an ? (tilePhase % an) * 7 : 0, e = an ? i + 7 : d.length; i < e; i += 7) {
      const im = image('tle', d[i]);
      if (!im) { all = false; continue; }
      g.drawImage(im, d[i + 1], d[i + 2], d[i + 3], d[i + 4], tx * map.tw + d[i + 5], ty * map.th + d[i + 6], d[i + 3], d[i + 4]);
    }
  }
  c.done = all;
  return c.cv;
}

// ---------- 개체(주인공·몬스터) ----------
// 칸마다 서는 자리가 둘: z=0 은 칸의 왼쪽 위 모서리, z=1 은 칸 한가운데 (원작 서버의 위치 체계)
const cellPx = (x, y, z = 1) => [x * map.tw + (z ? map.tw / 2 : 0), y * map.th + (z ? map.th / 2 : 0)];
const isSafe = (x, y) => safeStr.charCodeAt(y * map.w + x) === 49;
// 섞어 그리기: ExStage CxDDGround::Draw (0x10009090) 의 번호 → DigitalFX(Dfx_p5s.dll) 효과. 점마다 5비트 색으로 셈한다 (Dfx 를 에뮬레이터로 돌려 맞춘 식)
//   4 섞기 (a, b): 색 = ⌊그림×a/100⌋ + ⌊바탕×b/100⌋ (0~31). a = b = 100 은 따로: min(30, (그림 & ~1) + (바탕 & ~1)).
//   0x800 칸마다 (r, g, b, R, G, B): 색 = ⌊그림×r/100⌋ + ⌊바탕×R/100⌋ …
//   번호: 1 (75,25) 2 (50,50) 3 (25,75) 4 (100,100) 5 (150,100) 6 (200,100) 0xc (−100,100),
//         0x32 빨강 (100,0,0 / 0,0,0) 0x33 파랑 (0,0,100) 0x34 (50,0,0 / 50,50,50) 0x35 (0,0,50 / 50,50,50) 0x36 (70,70,100) 0x37 (100,70,70)
//         0x65 노랑 (100,100,0) 0x67 (50,50,0 / 50,50,50)
const DFX = { 1: [75, 25], 2: [50, 50], 3: [25, 75], 4: [100, 100], 5: [150, 100], 6: [200, 100], 0xc: [-100, 100],
  0x32: [100, 0, 0, 0, 0, 0], 0x33: [0, 0, 100, 0, 0, 0], 0x34: [50, 0, 0, 50, 50, 50], 0x35: [0, 0, 50, 50, 50, 50],
  0x36: [70, 70, 100, 0, 0, 0], 0x37: [100, 70, 70, 0, 0, 0], 0x65: [100, 100, 0, 0, 0, 0], 0x67: [50, 50, 0, 50, 50, 50] };
function dfxFn(fx) {
  const p = DFX[fx]; if (!p) return null;
  const cl = v => v < 0 ? 0 : v > 31 ? 31 : v, term = (v, a) => a >= 0 ? Math.floor(v * a / 100) : -Math.floor(v * -a / 100);
  if (p.length === 2) { const [a, b] = p; if (a === 100 && b === 100) return (s, d) => Math.min(30, (s & ~1) + (d & ~1)); return (s, d) => cl(term(s, a) + term(d, b)); }
  return (s, d, k) => cl(term(s, p[k]) + term(d, p[k + 3]));
}
const srcData = new WeakMap();
function srcPixels(img, sx, sy, w, h) {
  let m = srcData.get(img); if (!m) srcData.set(img, m = new Map());
  const k = sx + ',' + sy + ',' + w + ',' + h; let d = m.get(k);
  if (!d) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.drawImage(img, sx, sy, w, h, 0, 0, w, h); d = g.getImageData(0, 0, w, h).data; m.set(k, d); }
  return d;
}
// (dx, dy) 는 세계 좌표. 화면 점을 읽어 셈한 뒤 다시 쓴다 (확대는 정수배, 부드럽게 하지 않음)
// 7·8 (0x10009f88·0x10009fab): Dfx 0x202 = 가로 줄마다 보이는 점 묶음의 첫 점과 끝 점만 (0x200), 한 색으로 (0x2). 7 노랑 (255,255,0), 8 흰색.
//   에뮬레이터로 확인 (tools/dfx/t7.py). Main.dll 코드·캐릭터 겹·맵 물체 자료 어디서도 7·8 을 쓰지 않아 지금은 부르는 곳이 없다
const EDGE = { 7: [255, 255, 0], 8: [255, 255, 255] };
function dfxDraw(fx, img, sx, sy, w, h, dx, dy) {
  if (EDGE[fx]) return edgeDraw(EDGE[fx], img, sx, sy, w, h, dx, dy);
  const f = dfxFn(fx); if (!f) { ctx.drawImage(img, sx, sy, w, h, dx, dy, w, h); return; }
  const S = srcPixels(img, sx, sy, w, h), Z = zoom;
  let X0 = Math.round((dx - camX) * Z), Y0 = Math.round((dy - camY) * Z), W = w * Z, H = h * Z;
  const x0 = Math.max(0, X0), y0 = Math.max(0, Y0), x1 = Math.min(cv.width, X0 + W), y1 = Math.min(568, Y0 + H);   // 맵 판 (800×568) 밖은 쓰지 않는다
  if (x1 <= x0 || y1 <= y0) return;
  const D = ctx.getImageData(x0, y0, x1 - x0, y1 - y0), dd = D.data, DW = x1 - x0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const si = ((Math.floor((y - Y0) / Z) * w) + Math.floor((x - X0) / Z)) * 4; if (S[si + 3] < 128) continue;
    const di = ((y - y0) * DW + (x - x0)) * 4;
    for (let k = 0; k < 3; k++) { const v = f(S[si + k] >> 3, dd[di + k] >> 3, k); dd[di + k] = (v << 3) | (v >> 2); }
  }
  ctx.putImageData(D, x0, y0);
}
function edgeDraw(col, img, sx, sy, w, h, dx, dy) {
  const S = srcPixels(img, sx, sy, w, h), on = i => S[i * 4 + 3] >= 128;
  ctx.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (!on(i)) continue;
    if (x > 0 && on(i - 1) && x < w - 1 && on(i + 1)) continue;
    ctx.fillRect(dx + x, dy + y, 1, 1);   // 그리기 변환(확대·카메라)이 걸려 있으므로 세계 좌표로
  }
}
// 머리 위 상태 그림 (Main.dll 0x1003b520, rm3944cl NewSetIcons 0x1000191e). [효과 번호, 그림 이름] 을 이 차례로 보며 켜지면 뒤에 붙이고 꺼지면 뺀다 (CPtrList)
const ST_ICONS = [[0, 'pu'], [1, 'wj'], [13, 'hr'], [2, 'pb'], [10, 'sa'], [11, 'ys'], [3, 'su'], [7, 'gj'], [14, 'sl'], [4, 'uh'], [12, 'jd'], [9, 'ps'], [15, 'p2'], [17, 'a2'],
  [20, 'd1'], [21, 'k1'], [22, 'c1'], [23, 'c2'], [25, 'h2'], [16, 'p1'], [27, 'jd-00'], [30, 'd4'], [31, 'd3'], [32, 'a4'], [33, 'a3'], [34, 'c3'], [42, 'p4'], [43, 'p3'],
  [44, 'a5'], [45, 'a6'], [46, 's2'], [47, 'd5'], [48, 'k3'], [49, 'k2'], [50, 'c5'], [51, 'c6'], [52, 'l1'], [53, 'h3'], [54, 'r4'], [55, 'r5'],
  [60, 's3'], [61, 'd6'], [62, 'c7'], [63, 'l2'], [67, 'p5'], [68, 'p6'], [69, 'a7'], [70, 's4'], [71, 'd7'], [73, 'c8'], [74, 'c9'], [75, 'h4'], [76, 'l3'], [77, 'r4']];
const ST_IMG = name => INTIDX_BY_NAME[name.includes('-') ? 'ic-' + name : `ic-${name}-st`];
// 그림 자리 (0x100c73b8): 5칸 × 3줄, 11점 간격. 판 전체의 어긋남은 그림 수로 정한다 (0x1003b940)
const ST_POS = [[0, 0], [11, 0], [22, 0], [33, 0], [44, 0], [0, 11], [11, 11], [22, 11], [33, 11], [44, 11], [0, 22], [11, 22], [22, 22], [33, 22], [44, 22], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]];
const stOff = n => n === 0 ? [0, 0] : n === 1 ? [-5, -11] : n === 2 ? [-11, -11] : n === 3 ? [-16, -11] : n === 4 ? [-22, -11] : n === 5 ? [-27, -11] : n <= 10 ? [-27, -22] : [-27, -33];
// PK 그림(ic-pk-st, 26번): 그 캐릭터의 효과 37 과 (나면 늘, 남이면) 내 효과 38 이 둘 다 있을 때 (0x10032bd0, 0x100236e2)
// 움직임 빠르기 (Main.dll 0x100310a0, 깃발은 0x10031d60~0x10031e1f·rm3944cl NewQuickEffect): 한 장(50ms)마다 빠르면 두 칸, 느리면 두 장에 한 칸, 둘 다거나 아니면 한 칸.
//   공격 동작은 +0x28(빠름)·+0x2c(느림), 그 밖은 +0x30·+0x34
// 캐릭터 그리기 효과 (Main.dll 0x10031e1f~0x10031f9f, 정보 +0x1a~ 의 효과 비트): 0 이면 그대로
//   효과 26·35 → 2 (반반 섞기). 효과 39 → 0x65 노랑 (반투명이면 0x67). 효과 18·43 → 0x33 파랑 (0x35). 효과 5·43 → 0x32 빨강 (0x34).
//   효과 5·26·35·39·18 이 하나도 없으면 그대로.
function charFx(e) {
  const S = e.stSet; if (!S || !S.size) return 0;
  let n = 0; const half = () => n >= 1 && n <= 3;
  if (S.has(26) || S.has(35)) n += 2;
  if (S.has(39)) n = half() ? 0x67 : 0x65;
  if (S.has(18) || S.has(43)) n = half() ? 0x35 : 0x33;
  if (S.has(5) || S.has(43)) n = half() ? 0x34 : 0x32;
  if (!S.has(5) && !S.has(26) && !S.has(35) && !S.has(39) && !S.has(18)) n = 0;
  return n;
}
function animIdx(e, ticks, atk) {
  const S = e.stSet || new Set(), wc = e.wc || 0, hasten = S.has(3) || S.has(36), quick = (S.has(74) && wc === 7) || S.has(49);
  const slow = S.has(14) || S.has(55) || S.has(43);
  const fast = atk ? hasten || (S.has(10) && wc === 2) || (S.has(49) && wc === 4) || quick : hasten || quick;
  return fast && !slow ? ticks * 2 : slow && !fast ? Math.floor(ticks / 2) : ticks;
}
function setSt(e, list) {
  e.stSet = new Set(list || []); const L = e.stIcons || (e.stIcons = []);
  const on = (key, yes) => { const i = L.indexOf(key); if (yes && i < 0) L.push(key); else if (!yes && i >= 0) L.splice(i, 1); };
  for (const [n, nm] of ST_ICONS) on(n + ':' + nm, e.stSet.has(n));
  const me = ents.get(myId), mine = e.id === myId;
  on('pk', e.stSet.has(37) && (mine || !!(me && me.stSet && me.stSet.has(38))));
  if (mine) for (const o of ents.values()) if (o !== e && o.stSet) setStPk(o, e);
}
function setStPk(o, me) { const L = o.stIcons, i = L.indexOf('pk'), yes = o.stSet.has(37) && me.stSet.has(38); if (yes && i < 0) L.push('pk'); else if (!yes && i >= 0) L.splice(i, 1); }
// 그리기 (0x10030990·0x1003b2d0): 머리 점 = 발 − (그림 높이 + 10). 판은 그 점 + 어긋남에, 그림은 판 안의 자리에 11×11 로
// 발밑 빛 효과 (Main.dll 0x1003b2d0, 그림 0x1003a270, 깃발 0x1003b8a6~0x1003b8f0, rm3944cl NewLoadEffects·NewSetEffects 0x10001f6c):
//   [효과, 이름 앞, 장 수, 장 순번, 한 장 ms, 어긋남 x, y]. 발 점 + 어긋남 + 그림 자신의 자리에 효과 4 (더하기)로 그린다.
//   원작 것은 한 장(50ms)마다 CtPump 로 넘기고, 3944 것은 GetTickCount 로 100·120ms 마다 넘긴다. 효과 64 가 있으면 효과 8 은 그리지 않는다.
const AURAS = [[8, '0_ssalbac1_', 16, 0, 100, -95, -144], [64, '2_ujikn1_', 7, 16, 100, -158, -144], [72, 'park_guard_', 10, 0, 120, -95, -124],
  [6, '0_uaae00na1_', 7, 9, 150, -73, -105], [24, '0_srucpac1_', 8, 0, 100, -92, -140], [58, '2_nbgwk1_', 5, 0, 100, -60, -126]];
function drawAuras(e, now) {
  const S = e.stSet; if (!S || !S.size) return;
  const s = chrSet(e.chr), sz = s && s.def.size; if (!sz) return;
  const fx = Math.round(e.px), fy = Math.round(e.py), hy = fy - Math.abs(sz[1]) - 10;
  for (const [n, pre, cnt, base, ms, ox, oy] of AURAS) {
    if (!S.has(n) || (n === 8 && S.has(64))) continue;
    const k = Math.floor(now / ms) % cnt, no = INTIDX_BY_NAME[pre + String(base + k).padStart(4, '0')], r = INTIDX && INTIDX[no];
    const img = no !== undefined && intImg(no); if (!r || !img || !img.complete || !img.naturalWidth) continue;
    dfxDraw(4, img, 0, 0, r[3], r[4], fx + ox + r[1], fy + oy + r[2]);
  }
  // 효과 28 rm-fc-mk (효과 4)·효과 29 ic-ex-hd (효과 6): 상태 그림 판 위 15점, x − 7, 15×15 까지
  const L = e.stIcons ? e.stIcons.length : 0, top = hy + stOff(L)[1] - 15;
  for (const [n, nm, f] of [[28, 'rm-fc-mk', 4], [29, 'ic-ex-hd', 6]]) {
    if (!S.has(n)) continue;
    const no = INTIDX_BY_NAME[nm], r = INTIDX && INTIDX[no], img = no !== undefined && intImg(no);
    if (r && img && img.complete && img.naturalWidth) dfxDraw(f, img, 0, 0, Math.min(15, r[3]), Math.min(15, r[4]), fx - 7 + r[1], top + r[2]);
  }
}
function drawSt(e) {
  const L = e.stIcons; if (!L || !L.length) return;
  const s = chrSet(e.chr), sz = s && s.def.size; if (!sz) return;
  const [ox, oy] = stOff(L.length), hx = Math.round(e.px) + ox, hy = Math.round(e.py) - Math.abs(sz[1]) - 10 + oy;
  L.forEach((k, i) => {
    if (i >= ST_POS.length) return;
    const no = k === 'pk' ? INTIDX_BY_NAME['ic-pk-st'] : ST_IMG(k.split(':')[1]), img = no !== undefined && intImg(no);
    if (img && img.complete && img.naturalWidth) ctx.drawImage(img, 0, 0, 11, 11, hx + ST_POS[i][0], hy + ST_POS[i][1], 11, 11);
  });
}
function addEnt(p) {
  const [px, py] = cellPx(p.x, p.y, p.z);
  ents.set(p.id, { ...p, px, py, fx: px, fy: py, tx: px, ty: py, t0: 0, dur: 0, moving: false, run: 0, say: '', sayUntil: 0, act: '', actAt: 0, deadAt: p.dead ? -1e9 : 0, shownAt: 0 });
  setSt(ents.get(p.id), p.st ? String(p.st).split(',').filter(Boolean).map(Number) : []);
}
function updateEnt(e, now) {
  if (!e.moving) return;
  const k = e.dur ? Math.min(1, (now - e.t0) / e.dur) : 1;
  e.px = e.fx + (e.tx - e.fx) * k; e.py = e.fy + (e.ty - e.fy) * k;
  if (k >= 1 && (e.last || now - e.t0 > e.dur + 200)) { e.moving = false; if (e.id === myId) arrivePick(e); }
}
const onScreen = e => e.px > camX - 50 && e.px < camX + cv.width / zoom + 50 && e.py > camY - 50 && e.py < camY + cv.height / zoom + 150;
function drawEnt(e, now) {
  const s = chrSet(e.chr); if (!s) return;
  const Ls = layerSet(e.chr); if (!Ls.def && !Ls.bad) return;   // 겹 그림을 받는 동안은 그리지 않는다 (합친 그림으로 잠깐 잘못 보이지 않게)
  const S = Ls.def ? Ls : s;          // 겹 그림이 있으면 그 동작표(항목 번호)를 쓴다
  let seq = null, i = 0;
  if (e.deadAt) { seq = seqOf(S, ACT.die, e.dir); if (seq) { i = Math.min(seq.length - 1, Math.floor((now - e.deadAt) / ANIM_MS)); if (e.deadAt > 0 && onScreen(e)) Sound.frameSound(s.def, ACT.die, i, e, 'snd' + e.deadAt); } }
  else if (e.act) {
    let a = typeof e.act === 'number' ? e.act : actNo(e, S, e.act);          // 숫자면 기술의 동작 번호 (기술 칸 g, SetAction 0x10032250)
    seq = seqOf(S, a, e.dir); if (!seq && (e.act === 'attack2' || typeof e.act === 'number')) { a = actNo(e, S, 'attack2'); seq = seqOf(S, a, e.dir); if (!seq) { a = actNo(e, S, 'attack'); seq = seqOf(S, a, e.dir); } }
    i = animIdx(e, Math.floor((now - e.actAt) / ANIM_MS), e.act === 'attack' || e.act === 'attack2');
    if (!seq || i >= seq.length) { e.act = ''; seq = null; }
    else if (onScreen(e)) { const me = ents.get(myId); Sound.frameSound(s.def, a, i, e, 'snd' + e.actAt, me ? e.px - me.px : 0, me ? e.py - me.py : 0); }   // 동작 소리 (ExStage SOUND_SET), 나와의 거리로 좌우
  }
  if (!seq) {
    seq = (e.moving ? (e.run && seqOf(S, actNo(e, S, 'run'), e.dir)) || seqOf(S, actNo(e, S, 'walk'), e.dir) : null) || (e.idle && seqOf(S, 0x31, e.dir)) || seqOf(S, actNo(e, S, 'stand'), e.dir) || seqOf(S, actNo(e, S, 'walk'), e.dir);
    if (!seq) return;
    i = animIdx(e, Math.floor(now / ANIM_MS), false) % seq.length;
  }
  const fi = seq[Math.max(0, Math.min(i, seq.length - 1))];
  if (Ls.def) { if (e.deadAt && e.mob) ctx.globalAlpha = Math.max(0, Math.min(1, (e.deadAt + 4000 - now) / 800)); drawLayers(Ls, e, fi, Math.round(e.px), Math.round(e.py)); ctx.globalAlpha = 1; return; }
  const f = s.def.frames[fi]; if (!f) return;
  const img = chrPage(s, e.chr, f[0]); if (!img) return;
  if (e.deadAt && e.mob) ctx.globalAlpha = Math.max(0, Math.min(1, (e.deadAt + 4000 - now) / 800));
  const dc = f[3] && !e.mob && !e.npc && !e.obj ? dyed(s, e.chr, f, fi, e.hair ?? 30, e.cloth ?? 30) : null;
  const cf = charFx(e);
  if (dc) { if (cf) dfxDraw(cf, dc, 0, 0, dc.width, dc.height, Math.round(e.px) + f[5], Math.round(e.py) + f[6]); else ctx.drawImage(dc, Math.round(e.px) + f[5], Math.round(e.py) + f[6]); }
  else if (f[3]) { if (cf) dfxDraw(cf, img, f[1], f[2], f[3], f[4], Math.round(e.px) + f[5], Math.round(e.py) + f[6]); else ctx.drawImage(img, f[1], f[2], f[3], f[4], Math.round(e.px) + f[5], Math.round(e.py) + f[6], f[3], f[4]); }
  // 밝게 더해 그리는 겹(빛·기술 효과)
  const g = s.def.adds && s.def.adds[fi], gi = g && chrPage(s, e.chr, g[0]);
  if (gi) { ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(gi, g[1], g[2], g[3], g[4], Math.round(e.px) + g[5], Math.round(e.py) + g[6], g[3], g[4]); ctx.globalCompositeOperation = 'source-over'; }
  ctx.globalAlpha = 1;
}
// 사람 이름 색: 명성 단계 (클라이언트 Main.dll 0x10031ff0 의 표, COLORREF → CSS). 0 과 그 밖은 흰색
const FAME_COLOR = { '-5': '#9b0505', '-4': '#af3737', '-3': '#c36969', '-2': '#d79b9b', '-1': '#ebcdcd', 1: '#cdcdeb', 2: '#9b9bd7', 3: '#6969c3', 4: '#3737af', 5: '#05059b' };
// 머리 위 말풍선 (Main.dll 0x10001db0 만들기, 0x10001d40 그리기, 그림 balloon 27×24 를 아홉 조각으로 0x10001900~0x10001a20)
//  - 한 줄 25 바이트(0x10001f26, 한글은 2 바이트)로 나누고 10 줄까지.
//  - 넓이 = 글자 폭 + 가장 긴 줄 폭 + 10, 높이 = 11×줄 수 + 27 (꼬리 11 포함).
//  - 글은 (8, 7+12i) 에 쓴다. 자리는 기준점에서 (−넓이/2, −25 − 11×줄 수).
//  - 조각: 모서리·가장자리 6×6 칸 (0,0)~(19,19), 꼬리 (20,12)~(26,23).
//  - 50 장(2.5초) 보인다 (0x10030a0d). 캐릭터 깃발(+0x58) 4 = 정보 종류 1(몬스터) 이면 100 장 (AddCharacter 0x10033880: 종류 0 사람 → 2, 1 → 4, 2 NPC → 8, 3 → 0x40).
const SAY_MS = 50 * 50;
const balloonImg = new Image(); balloonImg.src = 'assets/int/161.png';
const bytesKr = ch => ch.charCodeAt(0) > 0x7f ? 2 : 1;
function wrapSay(t) {
  const out = []; let cur = '', n = 0;
  for (const ch of t) { const b = bytesKr(ch); if (n + b > 25) { out.push(cur); cur = ''; n = 0; if (out.length >= 10) break; } cur += ch; n += b; }
  if (cur && out.length < 10) out.push(cur);
  return out;
}
function drawBalloon(lines, color, ax, ay) {
  ctx.font = `12px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  const cw = ctx.measureText('a').width, L = lines.length;
  const W = Math.round(cw + Math.max(...lines.map(l => ctx.measureText(l).width)) + 10), H = 11 * L + 16;
  const x0 = Math.round(ax - W / 2), y0 = Math.round(ay - 25 - 11 * L);
  if (balloonImg.complete && balloonImg.naturalWidth) {
    const S = (sx, sy, sw, sh, dx, dy, dw, dh) => ctx.drawImage(balloonImg, sx, sy, sw, sh, dx, dy, dw, dh);
    S(0, 0, 6, 6, x0, y0, 6, 6); S(6, 0, 6, 6, x0 + 6, y0, W - 13, 6); S(12, 0, 7, 6, x0 + W - 7, y0, 7, 6);
    S(0, 6, 6, 6, x0, y0 + 6, 6, H - 13); S(6, 6, 6, 6, x0 + 6, y0 + 6, W - 13, H - 13); S(12, 6, 7, 6, x0 + W - 7, y0 + 6, 7, H - 13);
    S(0, 12, 6, 7, x0, y0 + H - 7, 6, 7); S(6, 12, 6, 7, x0 + 6, y0 + H - 7, W - 13, 7); S(12, 12, 7, 7, x0 + W - 7, y0 + H - 7, 7, 7);
    S(20, 12, 6, 11, Math.round(ax - 3), y0 + H - 1, 6, 11);
  } else { ctx.fillStyle = '#000'; ctx.fillRect(x0, y0, W, H); }
  ctx.fillStyle = color; lines.forEach((l, i) => ctx.fillText(l, x0 + 8, y0 + 7 + 12 * i));
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
}
function outlined(text, x, y, color) { ctx.lineWidth = 3; ctx.strokeStyle = '#000'; ctx.strokeText(text, x, y); ctx.fillStyle = color; ctx.fillText(text, x, y); }
// 머리 위 이름표 (Main.dll 0x1002e780 만들기, 0x1002eaf0 글 쓰기, 0x1002e970·0x1002ea40 그리기, 0x10030990 머리 점)
//  - 머리 점 = 발 − (그림 높이 + 10). 이름표는 그 점 + (−바이트 수×7÷2, −5), 글꼴 굴림체 12 (0/0/0x1b8~0x1bb), 줄 높이 16.
//  - 이름은 마우스를 올린 캐릭터만 (rm3944cl NewMindseyeEffect: 내가 효과 61 이면 모두). 색은 CIS +0x26 (명성 단계), 그 밖은 흰색.
//  - 글 모드 3 (ExStage CxDDSurface::TextOutA): 글을 (1,1) 에 쓰고 같은 글을 효과 0xe(Dfx 0x2002)로 (0,0) 에 덧그리는데, Dfx_p5s·p6s 는 0x2002 를 지원하지 않아 그려지지 않는다.
//  - 체력 막대: 맞은 뒤 30 번 그릴 동안 (+0xe0, 0x10030a37) 이름표의 16 줄 아래에 redbar·blackbar(30×4) 를 (바이트 수×7÷2 − 14, 0 미만이면 0) 에. 붉은 폭 = 30×체력% ÷ 100 (0x1002eb70).
const byteLen = s => [...String(s || '')].reduce((n, ch) => n + (ch.charCodeAt(0) > 0x7f ? 2 : 1), 0);
const hpPct = (hp, mx) => hp >= mx ? 100 : hp <= 20000000 ? Math.min(100, Math.floor(hp * 100 / mx)) : Math.min(100, Math.floor(hp / Math.floor(mx / 100)));   // 서버 0x45b6xx
function drawLabels(e, now) {
  const s = chrSet(e.chr), sz = s && s.def.size; if (!sz) return;
  const hx = Math.round(e.px), hy = Math.round(e.py) - Math.abs(sz[1]) - 10;
  const half = Math.trunc(byteLen(e.name) * 7 / 2), lx = hx - half, ly = hy - 5;
  const me = ents.get(myId), mind = me && me.stSet && me.stSet.has(61);
  if (e.id === nameId || mind) {
    ctx.font = `12px GulimChe, 굴림체, monospace`; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    const col = e.mob || e.npc ? '#fff' : FAME_COLOR[e.ft] || '#fff';
    ctx.fillStyle = col; ctx.fillText(e.name, lx + 1, ly + 1);
    ctx.textBaseline = 'alphabetic';
  }
  if (e.hitAt && now - e.hitAt < 30 * 50 && e.maxHp) {
    const pct = hpPct(e.hp, e.maxHp), w = Math.trunc(30 * pct / 100), bx = lx + Math.max(0, half - 14), by = ly + 16;
    const r = intImg(INTIDX_BY_NAME.redbar), b = intImg(INTIDX_BY_NAME.blackbar);
    if (r.complete && r.naturalWidth && w > 0) ctx.drawImage(r, 0, 0, w, 4, bx, by, w, 4);
    if (b.complete && b.naturalWidth && w < 30) ctx.drawImage(b, w, 0, 30 - w, 4, bx + w, by, 30 - w, 4);
  }
  if (e.say && now < e.sayUntil) drawBalloon(e.sayLines || (e.sayLines = wrapSay(e.say)), e.sayColor || '#fff', hx, hy);   // 말풍선 기준점 = 머리 점 (0x10001d40)
}
// 화면 좌표에 있는 몬스터 찾기
// 끌어 놓은 자리 (ui.js dragStart). 원작 0x10019fd0: 화면 y 568 이상(아래 막대)은 무시, 그 자리에 사람이 있으면 건네기, 없으면 그 칸에 버리기
window.dropTarget = (cx, cy) => {
  if (!map) return null;
  const wx = sx(cx) + camX, wy = sy(cy) + camY; let best = null;
  if (sy(cy) >= 568) return null;
  for (const e of ents.values()) {
    if (e.mob || e.npc || e.obj || e.id === myId || e.dead || e.deadAt) continue;
    if (inBody(e, wx, wy) && (!best || e.py > best.py)) best = e;   // 가장 아래(앞)에 선 것 (0x10035230)
  }
  if (best) return { name: best.name };
  const x0 = Math.round(wx / map.tw), y0 = Math.round(wy / map.th), x1 = Math.floor(wx / map.tw), y1 = Math.floor(wy / map.th);
  const d0 = Math.abs(wx - x0 * map.tw) / 2 + Math.abs(wy - y0 * map.th), d1 = Math.abs(wx - (x1 + .5) * map.tw) / 2 + Math.abs(wy - (y1 + .5) * map.th);
  const [x, y, z] = d0 < d1 ? [x0, y0, 0] : [x1, y1, 1];
  return { x, y, z };
};
// 캐릭터 몸 네모 (Main.dll 0x100329f0): 그림 크기 (cx, cy) 로 x ± cx, y − cy ~ y + 3 (cy 가 음수면 y + cy ~ y + cy + 50). PtInRect 라 오른쪽·아래는 빼고 본다
function inBody(e, wx, wy) {
  const s = chrSet(e.chr), sz = (s && s.def.size) || null; if (!sz) return false;
  const [cx, cy] = sz, top = cy < 0 ? e.py + cy : e.py - cy, bot = cy < 0 ? e.py + cy + 50 : e.py + 3;
  return wx >= e.px - cx && wx < e.px + cx && wy >= top && wy < bot;
}
function mobAt(wx, wy, npc) {
  let best = null;
  for (const e of ents.values()) {
    // PK 모드가 켜져 있으면 다른 사람도 고를 수 있다
    if (e.obj || (npc ? !e.npc : (e.npc || e.deadAt || (!e.mob && (myPk !== 2 || e.id === myId || e.dead))))) continue;
    if (inBody(e, wx, wy) && (!best || e.py > best.py)) best = e;   // 가장 아래(앞)에 선 것 (0x10035230)
  }
  return best;
}

// ---------- 화면 그리기 ----------
let camX = 0, camY = 0, xIdx = 0;   // xIdx: 바뀌는 문의 열린 곳 (패킷 0x38f → +0xac)
function frame() {
  requestAnimationFrame(frame);
  if (!map || !myId) return;
  const now = performance.now(), me = ents.get(myId);
  if (cv.width !== 800 || cv.height !== 600) { cv.width = 800; cv.height = 600; }
  const vw = 800, vh = 568;           // 맵을 그리는 판: 800×568 (아래 32 는 메뉴 막대 자리)
  for (const e of ents.values()) { updateEnt(e, now); if (e.mob && e.deadAt && now - e.deadAt > 4000) ents.delete(e.id); }
  // 화면 왼쪽 위 (Main.dll 0x100363e0): 가로는 맵 칸이 19 보다 적거나 내 x 가 448 보다 작으면 48, 맵 오른쪽 끝 − 400 을 넘으면 맵 너비 − 800, 아니면 x − 400.
  //   세로는 내 y 가 308 보다 작으면 24, 맵 아래 끝 − 284 를 넘으면 맵 높이 − 568, 아니면 y − 284. 그래서 맵 맨 왼쪽 한 칸·맨 위 한 칸은 보이지 않는다
  if (me) {
    const px = Math.round(me.px), py = Math.round(me.py);
    camX = map.w < 0x13 || px < 0x1c0 ? 0x30 : map.w * 0x30 - 400 < px ? map.w * 0x30 - 800 : px - 400;
    camY = py < 0x134 ? 0x18 : map.h * 0x18 - 0x11c < py ? map.h * 0x18 - 0x238 : py - 0x11c;
  }
  if (mouse) { const h = mobAt(mouse.x + camX, mouse.y + camY); const hn = h ? null : mobAt(mouse.x + camX, mouse.y + camY, true); hoverId = h ? h.id : 0; const gi = h || hn ? null : groundAt(mouse.x + camX, mouse.y + camY); hoverItem = gi ? gi.id : 0;
    // 이름을 보일 캐릭터 (WM_MOUSEMOVE 0x1001e700~0x1001e801): 마우스 아래 가장 앞의 다른 캐릭터, 없고 아이템도 없으면 내 몸 위일 때 나
    { const wx = mouse.x + camX, wy = mouse.y + camY, o = bodyAt(wx, wy), me = ents.get(myId); nameId = o ? o.id : gi ? 0 : me && inBody(me, wx, wy) ? myId : 0; } }
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, vw, vh); ctx.clip();
  ctx.setTransform(zoom, 0, 0, zoom, -camX * zoom, -camY * zoom); ctx.imageSmoothingEnabled = false;

  tilePhase = Math.floor(now / ANIM_MS) >> 2;
  const cwp = CH * map.tw, chp = CH * map.th;
  for (let cy = Math.floor(camY / chp); cy * chp < camY + vh; cy++)
    for (let cx = Math.floor(camX / cwp); cx * cwp < camX + vw; cx++)
      if (cx >= 0 && cy >= 0 && cx * CH < map.w && cy * CH < map.h) ctx.drawImage(chunk(cx, cy), cx * cwp, cy * chp);
  redrawTiles = false;

  // 보이는 오브젝트 조각 모으기 (큰 건물이 화면 밖 칸에 걸쳐 있을 수 있어 여유를 둔다)
  const M = 260, list = [];
  for (let cy = Math.floor((camY - M) / chp); cy * chp < camY + vh + M; cy++)
    for (let cx = Math.floor((camX - M) / cwp); cx * cwp < camX + vw + M; cx++) {
      const b = objBuckets.get(cy * 1000 + cx); if (!b) continue;
      for (const o of b) {
        if (o.x > camX + vw || o.y > camY + vh || o.x + o.d[3] < camX || o.y + o.d[4] < camY) continue;
        if (o.anim && animVal(o.anim, now) !== o.v) continue;
        if (o.xr && (o.xr > 0 ? xIdx === o.xr : xIdx !== -o.xr)) continue;   // 정적(곳 > 0)은 열린 곳이면 숨기고, 움직이는 것(곳 < 0)은 열린 곳일 때만
        list.push(o);
      }
    }
  if (marker && now < marker.until) {
    const [mx, my] = cellPx(marker.x, marker.y, marker.z), r = 4 + 6 * ((marker.until - now) / 600);
    ctx.strokeStyle = '#ff5050'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(mx, my, r * 1.6, r * 0.8, 0, 0, 7); ctx.stroke();
  }
  for (const g of ground.values()) {
    if (topOf(g) !== g) continue;
    const [gx, gy] = cellPx(g.x, g.y, g.z); if (gx < camX - 40 || gx > camX + vw + 40 || gy < camY - 40 || gy > camY + vh + 40) continue;
    const s = icoSet(g.k), f = s && icoFrame(s, g.icon, true);
    if (f) ctx.drawImage(s.img, f[1], f[2], f[3], f[4], Math.round(gx) + f[5], Math.round(gy) + f[6], f[3], f[4]);
    if (g.id === hoverItem) { ctx.font = `12px ${FONT}`; ctx.textAlign = 'center'; outlined(g.n > 1 ? `${g.name} ×${g.n.toLocaleString()}` : g.name, gx, gy - 18, '#fff3a0'); }
  }
  const tg = ents.get(targetId);
  if (tg && !tg.deadAt) { ctx.strokeStyle = '#ff3030'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(tg.px, tg.py, 20, 9, 0, 0, 7); ctx.stroke(); } else targetId = 0;

  // 깊이 순서: 기준선(발 위치)이 위쪽인 것부터 그린다
  const visible = [];
  for (const e of ents.values()) if (e.px > camX - 120 && e.px < camX + vw + 120 && e.py > camY - 60 && e.py < camY + vh + 160) { visible.push(e); list.push({ e, key: e.deadAt ? e.py - 12 : e.py }); }
  list.sort((a, b) => a.key - b.key);
  for (const o of list) {
    if (o.e) drawEnt(o.e, now);
    else { const im = image('obj', o.d[0]); if (im) { if (o.d[9]) dfxDraw(o.d[9], im, o.d[1], o.d[2], o.d[3], o.d[4], o.x, o.y); else ctx.drawImage(im, o.d[1], o.d[2], o.d[3], o.d[4], o.x, o.y, o.d[3], o.d[4]); } }
  }
  drawBullets(now);
  for (const e of visible) { drawAuras(e, now); drawSt(e); drawLabels(e, now); }
  ctx.restore();
  if (me) {
    $('hud').innerHTML = `<b>${map.name}</b> (맵 ${map.id})${isSafe(me.x, me.y) ? ' · <span style="color:#8f8">안전지대</span>' : ''}<br>위치 ${me.x}, ${me.y}${me.z ? "" : "\u00b7"} · ${wantRun() ? '달리기' : '걷기'}`;
  }
}

// ---------- 기술 효과 그림 (총알) ----------
// 기술 정보의 e(+8) 가 총알 그림 번호다: DATAs/Bul/bul<e>.rmd (Main.dll 0x10023f33 에서 기술의 +8 바이트를 총알 만들기 0x1002f820 에 넘긴다).
// 총알 그림의 동작 0 은 날아가는 모양(방향별), 동작 1 은 맞은 자리의 모양. 동작 0 이 없으면 맞은 자리 모양만 나온다.
// 총알 만들기 0x1002f820 의 분기표: 총알 번호마다 [기다리는 장 수, 빠르기]. 나머지는 [23, 4].
//   기다리는 장 수(+0x40): 그동안 총알은 보이지 않는다 (그리기 0x1002ef90). 시전 동작을 기다리는 몫이다.
//   빠르기(+0x5c): 한 장(50ms)에 긴 축으로 빠르기×8 점, 짧은 축은 그 비율만큼 (0x1002eff0).
const BUL_TAB = { 1: [15, 6], 2: [15, 4], 3: [15, 4], 16: [15, 4], 64: [15, 4], 65: [15, 4], 67: [15, 4], 6: [25, 4], 13: [20, 4], 18: [13, 6], 19: [18, 3],
  23: [10, 4], 52: [10, 4], 53: [10, 4], 83: [10, 4], 24: [10, 6], 25: [10, 6], 40: [18, 6], 43: [23, 6], 54: [14, 4], 71: [8, 4], 81: [1, 8], 82: [1, 8], 84: [10, 8],
  85: [1, 10], 86: [1, 10], 87: [1, 10], 88: [1, 10], 90: [12, 4] };
const bulSets = new Map(), bullets = [];
function bulSet(no) {
  let s = bulSets.get(no);
  if (!s) { s = { def: null, pages: [] }; bulSets.set(no, s); fetch(`assets/bul/${no}.json`).then(r => r.ok ? r.json() : null).then(d => { s.def = d; }).catch(() => {}); }
  return s.def ? s : null;
}
function bulPage(s, no, pg) {
  let e = s.pages[pg];
  if (!e) { e = s.pages[pg] = { img: new Image(), ok: false }; e.img.onload = () => { e.ok = true; }; e.img.src = `assets/bul/${no}_${pg}.png`; }
  return e.ok ? e.img : null;
}
function pxDir(ax, ay, bx, by) {                                   // grid.direction 과 같은 규칙을 화면 좌표에 적용
  const dx = Math.round(bx - ax), dy = Math.round(by - ay), adx = Math.abs(dx), ady = Math.abs(dy);
  if (dy === 0) return dx > 0 ? 6 : dx < 0 ? 4 : 2;
  if (dx === 0) return dy > 0 ? 2 : 8;
  if (2 * ady < adx) return dx > 0 ? 6 : 4;
  if (dx > 0) return dy > 0 ? (2 * adx >= ady ? 3 : 2) : (2 * adx >= ady ? 9 : 8);
  return dy > 0 ? (2 * adx < ady ? 2 : 1) : (2 * adx < ady ? 8 : 7);
}
// from: 시작 엔티티(없으면 to 자리에서 바로 터짐), to: 엔티티 또는 {px, py}
// 원작 (0x10023d97, 0x1002f1b0): 시작점과 겨누는 점은 캐릭터 자리(+0x80,+0x84)에서 15점 위. 맞은 모양도 대상 자리 15점 위에 그린다.
function addBullet(no, from, to, miss) {
  if (!no) return;
  bulSet(no);
  const [wait, spd] = BUL_TAB[no] || [23, 4];
  bullets.push({ miss: !!miss, no, x: from ? from.px : to.px, y: from ? from.py - 15 : to.py - (to.id !== undefined ? 15 : 0), to, phase: from ? 0 : 1, wait: from ? wait : 0, spd, dir: 2, k: 0, vx: 0, vy: 0, acc: 0, last: performance.now() });
}
// 한 장(50ms) 처리: 0x1002f1b0
function bulTick(b, s) {
  if (b.wait > 0) { b.wait--; return true; }
  b.vis = true;
  const tx = b.to.px, ty = b.to.py - (b.to.id !== undefined || b.phase === 0 ? 15 : 0);
  if (b.phase === 0) {
    // 대상 자리 ±20 점 네모 안에 들어오면 맞음 (0x10032970)
    if (b.x >= b.to.px - 20 && b.x < b.to.px + 20 && b.y >= b.to.py - 20 && b.y < b.to.py + 20) { if (b.miss) return false; b.phase = 1; b.k = 0; }   // 빗나간 대상(0xfe)은 종류 2: 닿으면 맞은 모양 없이 사라진다
    else {                                                        // 겨누기 0x1002eff0
      b.dir = pxDir(b.x, b.y, tx, ty);
      const ux = tx - b.x, uy = ty - b.y, v = b.spd * 8;
      if (Math.abs(uy) <= Math.abs(ux)) { b.vx = Math.sign(ux) * v; b.vy = ux ? Math.trunc(v * uy / Math.abs(ux)) : 0; }
      else { b.vy = Math.sign(uy) * v; b.vx = Math.trunc(v * ux / Math.abs(uy)); }
    }
  }
  if (b.phase === 1) { b.x = tx; b.y = ty; b.vx = b.vy = 0; }
  if (b.to.id !== undefined && ents.get(b.to.id) !== b.to) return false;   // 대상이 없어지면 총알도 없앤다 (0x100353e0 실패)
  let fr = s.def.anims[b.phase] && (s.def.anims[b.phase][b.dir] || s.def.anims[b.phase][2]);
  if (b.phase === 0 && !fr) { b.phase = 1; b.k = 0; fr = s.def.anims[1] && (s.def.anims[1][b.dir] || s.def.anims[1][2]); b.x = tx; b.y = b.to.py - 15; }
  if (b.phase === 1) { if (!fr || b.k >= fr.length) return false; b.fi = fr[b.k]; }   // 맞은 모양을 다 돌면 끝 (+0x4c)
  else b.fi = fr[b.k % fr.length];
  b.k++;
  // 옮기기: 남은 거리가 한 걸음보다 짧은 축은 목표에 붙인다
  const dx = Math.abs(tx - b.x), dy = Math.abs(ty - b.y), sx = Math.abs(b.vx), sy = Math.abs(b.vy);
  if (dx <= sx && dy <= sy) { b.x = tx; b.y = ty; }
  else if (dx < sx && sy <= dy) { b.x = tx; b.y += b.vy; }
  else if (!(dx < sx) && dy < sy) { b.y = ty; b.x += b.vx; }
  else { b.x += b.vx; b.y += b.vy; }
  return true;
}
function drawBullets(now) {
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i], s = bulSet(b.no);
    if (!s) { if (now - b.last > 3000) bullets.splice(i, 1); continue; }
    let alive = true;
    while (alive && now - b.last >= ANIM_MS) { b.last += ANIM_MS; alive = bulTick(b, s); if (alive && b.vis && b.fi !== undefined) Sound.frameSound(s.def, b.phase, b.k - 1, b, 's' + b.phase); }
    if (!alive) { bullets.splice(i, 1); continue; }
    if (b.vis && b.fi !== undefined) drawBulFrame(s, b, b.fi);
  }
}
function drawBulFrame(s, b, fi) {
  const f = s.def.frames[fi], g = s.def.adds && s.def.adds[fi];
  if (f && f[3]) { const im = bulPage(s, b.no, f[0]); if (im) ctx.drawImage(im, f[1], f[2], f[3], f[4], Math.round(b.x) + f[5], Math.round(b.y) + f[6], f[3], f[4]); }
  if (g && g[3]) { const im = bulPage(s, b.no, g[0]); if (im) { ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(im, g[1], g[2], g[3], g[4], Math.round(b.x) + g[5], Math.round(b.y) + g[6], g[3], g[4]); ctx.globalCompositeOperation = 'source-over'; } }
}

// ---------- 입력 ----------
let holdTimer = null, lastPtr = null;
const send = m => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); };
// ---------- 마우스 커서 (Main.dll: 읽기 0x10039550, 고르기 0x10039a80, 그리기 0x10039880, 맵 위 판정 0x1001e560) ----------
//  종류: 0 보통 cs_nor (-12,-10), 1 공격 cs_atk (-8,-4), 2 이벤트 cs_evt (-6,-9), 3 넘어가기 cs_map (-28,-30), 4 줍기 cs_get (-10,-30),
//   5 아이템 칸 cs_sel (-16,-18), 6 끌기 cs_grp (-12,-10). 그림은 마우스 + 그 값 + 그림 자체의 (ox,oy) 에 그린다.
//  애니메이션(CtPump)은 그 종류를 보일 때 화면 한 장(50ms)마다 한 칸: 보통 0×7·1×7, 공격 0,0,0,1,1,1,2,2,2,3,3,3, 넘어가기 0~4 를 셋씩, 줍기 0×5·1×5
const CURS = [
  { off: [-12, -10], img: ['cs_nor00', 'cs_nor01'], seq: [0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1] },
  { off: [-8, -4], img: ['cs_atk00', 'cs_atk01', 'cs_atk02', 'cs_atk03'], seq: [0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3] },
  { off: [-6, -9], img: ['cs_evt00'] },
  { off: [-28, -30], img: ['cs_map00', 'cs_map01', 'cs_map02', 'cs_map03', 'cs_map04'], seq: [0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4] },
  { off: [-10, -30], img: ['cs_get00', 'cs_get01'], seq: [0, 0, 0, 0, 0, 1, 1, 1, 1, 1] },
  { off: [-16, -18], img: ['cs_sel00'] },
  { off: [-12, -10], img: ['cs_grp00'] },
];
const curStep = [0, 0, 0, 0, 0, 0, 0]; let curPos = null, curOver = null, curDrag = null, linkSet = null, linkMap = null;
document.addEventListener('pointermove', e => { curPos = { x: sx(e.clientX), y: sy(e.clientY) }; curOver = e.target; }, true);
// 화면 점 → 칸 (0x10004fa0): 48×24 마름모
function tileOfPx(wx, wy) {
  let x = Math.floor(wx / 48), y = Math.floor(wy / 24); const rx = ((wx % 48) + 48) % 48, ry = (((wy % 24) + 24) % 24) * 2;
  if (24 - rx < ry) { if (rx - 24 < ry) { if (rx + 24 < ry) y++; else if (72 - rx < ry) { x++; y++; } } else x++; }
  return { x, y };
}
// 맵 위 (0x1001e560): 마우스 아래 다른 캐릭터가 있으면 이벤트 캐릭터(+0xa8)는 2, 몬스터(8)나 사람(2, PK 켬 +0xbeed0)이 사거리 안이면 1, 아니면 0.
//   없으면 땅의 아이템 4, 내 몸 위 0, 클릭 영역 2, 넘어가기 칸(+0x74 표) 3, 그 밖 0. 화면 y 568 이상(아래 막대)은 0
function mapCursor() {
  if (!map || !myId || !curPos) return 0;
  const px = curPos.x, py = curPos.y; if (py > 0x237) return 0;
  const wx = px + camX, wy = py + camY, me = ents.get(myId), o = bodyAt(wx, wy);
  if (o) {
    if (o.event) return 2;                                          // +0xa8 = 캐릭터 정보 +0x22 (0x1003174a): NPC 의 이벤트 번호
    if (o.npc) return 0;
    // 사람은 PK 켬이거나 깃발 0x10 (모습 번호 50~99, AddCharacter 0x100339cf) 일 때 공격 커서
    if (me && (o.mob || myPk === 2 || (o.chr >= 50 && o.chr <= 99)) && !o.dead && !o.deadAt) {
      let R = (stat && stat.range) || 1; if (stat && stat.gun && fxOn(11)) R += 2; if (stat && stat.gun && fxOn(34)) R = 25;   // 사거리: 무기 +0x55, 총이면 효과 11 +2, 효과 34 면 25 (0x1001e5ff~0x1001e664)
      if (tileDist(me, o) <= R) return 1;
    }
    return 0;
  }
  if (groundAt(wx, wy)) return 4;
  if (me && inBody(me, wx, wy)) return 0;
  if (rectAt(wx, wy)) return 2;
  if (linkMap !== map) { linkMap = map; linkSet = new Set((map.links || []).map(([x, y]) => x * 65536 + y)); }
  const t = tileOfPx(wx, wy); return linkSet.has(t.x * 65536 + t.y) ? 3 : 0;
}
// 두 칸 사이 거리 (0x10005280 = 서버와 같은 식)
function tileDist(a, b) { const d = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)); if (a.z === b.z) return d; if (!a.z && b.x > a.x && b.y > a.y) return d + 1; if (!b.z && a.x > b.x && a.y > b.y) return d + 1; return d; }
function cursorKind() {
  if (curDrag) return 6;
  if (!curOver) return 0;
  if (curOver === cv) return mapCursor();
  return curOver.classList && curOver.classList.contains('cell') && curOver.dataset.it ? 5 : 0;   // 아이템이 있는 칸 (WM_MOUSEMOVE 0x10098d40)
}
window.cursorDrag = it => { curDrag = it || null; window.cursorDragging = !!it; if (it) { const t = $('itag'); if (t) t.style.display = 'none'; } const d = $('mdrag'); d.style.display = it ? 'block' : 'none'; if (!it) return; const g = d.getContext('2d'); g.clearRect(0, 0, 50, 35); const c = UI.cell(it, 0, 0, false, true); g.drawImage(c, 0, 0); };
setInterval(() => {
  if (window.tagCell && !window.tagCell.isConnected) { window.tagCell = null; $('itag').style.display = 'none'; }   // 칸이 다시 그려져 없어지면 이름 글도 지운다
  const k = cursorKind(), c = CURS[k], f = c.seq ? c.seq[curStep[k]++ % c.seq.length] : 0, name = c.img[f], id = INTIDX_BY_NAME[name], m = $('mcur');
  if (!curPos || id === undefined) { m.style.left = '-99px'; return; }
  const ix = INTIDX[id] || [name, 0, 0];
  if (m.dataset.id !== String(id)) { m.src = `assets/int/${id}.png`; m.dataset.id = id; }
  m.style.left = (curPos.x + c.off[0] + ix[1]) + 'px'; m.style.top = (curPos.y + c.off[1] + ix[2]) + 'px';
  if (curDrag) { const d = $('mdrag'); d.style.left = (curPos.x - 12) + 'px'; d.style.top = (curPos.y - 10) + 'px'; }   // 끄는 아이템은 마우스 − (12,10) 에 50×35 (0x10039880)
}, ANIM_MS);
// 맵의 클릭 영역 (.rmm 머리, tools/map_rects.js). 누르면 그 이벤트 번호를 서버에 알린다 (게시판 1, 우체통 2 등)
function rectAt(wx, wy) { return ((map && map.rects) || []).find(r => wx >= r[1] && wx < r[3] && wy >= r[2] && wy < r[4]) || null; }
let moveLocked = false;
const refuse = { trade: 0, recall: 0, revive: 0 };
// `줍기모드 (+0x75dd4, 처음 0): 이동모드에서 아이템 자리를 눌러 걸어가 닿으면 저절로 줍는다 (0x10005780)
let pickMode = 0, pendPick = null, myFxEnd = {};
// `hp (rm3944cl NewDmgShowSwitch, 처음 꺼짐): 내 체력 알림을 켜고 끈다. 알림은 "Damaged for %u%%. Hitpoints: %u" (대화 갈래 6),
//   %u 는 100 − 반올림(체력 ÷ 최대 × 100), 0~100 일 때만 (NewDmgShow 0x100024df, 체력 패킷 0x1001c19c)
let dmgShow = false, showWorld = true, showAlly = true;   // `gchat·`achat (NewDmgShowSwitch, 처음 켜짐)
function myHp(hp, max, fromStat) {
  if (stat) { if (!fromStat) stat.hp = hp; if (max) stat.maxHp = max; }
  const mx = max || (stat && stat.maxHp); if (!dmgShow || !mx) return;
  const x = hp / mx * 100, r = Math.floor(x), f = x - r, rr = f > 0.5 || (f === 0.5 && r % 2) ? r + 1 : r, pct = 100 - rr;   // fistp: 짝수 반올림
  if (pct >= 0 && pct <= 100) log(esc(`Damaged for ${pct}%. Hitpoints: ${hp}`), 'sys');
}
const canStand = g => { const w = map && map.walkC; if (!w || g.x <= 0 || g.y <= 0) return false; const v = typeof w === 'string' ? +w[g.y * map.w + g.x] : w[g.y * map.w + g.x]; return !!(v & (g.z ? 2 : 1)); };   // 0x10036a80 (walkC)
const fxOn = n => (myFxEnd[n] || 0) > performance.now();
// 아이템 위를 덮은 몸 (0x10035230: 아이템 자리 10점 위와 55점 위에서 가장 앞(y 가 큰)의 다른 캐릭터. 나는 이 목록에 없다).
// 10점 위의 것이 사람(깃발 2)이고, 그 둘 중 하나가 내 자리와 똑같은 곳에 서 있으면 줍지 않는다 (0x1001183e, 0x10005a7d).
// 물체(꽃·나무, 모습 200~211)는 고를 수 없다 (rm3944cl NewPlantsFix 0x10002859: 종류 0xc8~0xd3 이고 +0x22 가 0 이면 Main.dll 0x10035230 의 고르기에서 뺀다)
function bodyAt(wx, wy) { let best = null; for (const e of ents.values()) if (!e.obj && e.id !== myId && inBody(e, wx, wy) && (!best || e.py > best.py)) best = e; return best; }
function pickOk(g, me) {
  const [gx, gy] = cellPx(g.x, g.y, g.z), a = bodyAt(gx, gy - 10), b = bodyAt(gx, gy - 55);
  if (!a || a.mob || a.npc) return true;
  return !(me && ((a.px === me.px && a.py === me.py) || (b && b.px === me.px && b.py === me.py)));
}
function arrivePick(me) {
  const p = pendPick; pendPick = null;                                       // 닿으면 표시는 늘 끈다 (0x10005afc)
  if (!p || !pickMode || !clickMove || me.x !== p.x || me.y !== p.y || me.z !== p.z) return;
  const g = [...ground.values()].find(g => g.x === p.x && g.y === p.y && g.z === p.z);
  if (g && pickOk(g, me)) send({ t: 'pickup', id: g.id });
}
let clickMove = 0, shortKey = 0;   // `이동모드 (+0x75dc0: 1 이면 누를 때만 간다, 0 이면 누르고 있는 동안 간다), `단축키모드 (+0x75dd8: 켜면 1~8 로 빠른 창)   // 교환요청·리콜·부활 거부 (10005f10 의 1·2·0x400)   // 0x46f: 운영자가 맵 전체를 멈춤 (SetMoveMode)
function sendMove() {
  if (!lastPtr || moveLocked || ctrlHeld) return;   // CTRL 을 누르고 있으면 걷지 않는다 (0x10011a6c: 제자리 공격, 원작 도움말 1/1/24)
  { const t = performance.now(); if ([5, 12, 16, 18, 39].some(k => (myFxEnd[k] || 0) > t)) { log(esc(UI.M0(0xbe)), 'sys'); return; } }   // 효과 5·12·16·18·39 면 0/0/0xbe (0x10011a91~0x10011abe)
  const wx = lastPtr.x + camX, wy = lastPtr.y + camY;
  // 누른 곳에서 가장 가까운 자리를 고른다: 칸 모서리(z=0)와 칸 한가운데(z=1) 중 가까운 쪽
  const x0 = Math.round(wx / map.tw), y0 = Math.round(wy / map.th), x1 = Math.floor(wx / map.tw), y1 = Math.floor(wy / map.th);
  const d0 = Math.abs(wx - x0 * map.tw) / 2 + Math.abs(wy - y0 * map.th), d1 = Math.abs(wx - (x1 + .5) * map.tw) / 2 + Math.abs(wy - (y1 + .5) * map.th);
  const [x, y, z] = d0 < d1 ? [x0, y0, 0] : [x1, y1, 1];
  send({ t: 'move', x, y, z, run: wantRun() }); targetId = 0;
  send({ t: 'evc', name: wantRun() ? 'Run' : 'Walk' });   // 이벤트 조건 Walk / Run
  marker = { x, y, z, until: performance.now() + 600 };
}
// 기술을 화면의 한 곳에 쓴다: 오른쪽 단추(빠른 기술), 기술 창에서 끌어다 놓기 (원작 도움말 1/1/132~135)
function skillAt(useSk, cx, cy, m) {
  if (!useSk) return;
  { const t = performance.now(); if ((myFxEnd[39] || 0) > t) { log(esc(UI.M0(0xbe)), 'sys'); return; } if ((myFxEnd[58] || 0) > t) { log(esc(UI.M0(0x1b7)), 'sys'); return; } }   // 효과 39: 0/0/0xbe, 효과 58: 0/0/0x1b7 (WM_RBUTTONDOWN 0x10011e5c~)
  if (UI.skBlockMsg(useSk)) return;                                       // 흐린 기술 (0x10011f60)
  if (m === undefined) m = mobAt(sx(cx) + camX, sy(cy) + camY);
  const e = { clientX: cx, clientY: cy };
    if (useSk && UI.skN(useSk) === 35 && !m) {           // Warp: 누른 자리로 (ProcessUseSkill 0x43c47c)
      const wx = sx(e.clientX) + camX, wy = sy(e.clientY) + camY;
      const x0 = Math.round(wx / map.tw), y0 = Math.round(wy / map.th), x1 = Math.floor(wx / map.tw), y1 = Math.floor(wy / map.th);
      const d0 = Math.abs(wx - x0 * map.tw) / 2 + Math.abs(wy - y0 * map.th), d1 = Math.abs(wx - (x1 + .5) * map.tw) / 2 + Math.abs(wy - (y1 + .5) * map.th);
      const [x, y, z] = d0 < d1 ? [x0, y0, 0] : [x1, y1, 1];
      if (wpnOk(useSk)) send({ t: 'skill', sk: useSk, x, y, z });
    }
    else if (useSk && UI.isSelfSkill(useSk)) useSelfSkill(useSk);
    else if (!m && useSk && UI.isAreaSkill(useSk)) useSelfSkill(useSk);     // 범위 기술을 빈 곳에: 내 자리가 중심
    else if (m && useSk && wpnOk(useSk)) { targetId = m.id; send({ t: 'skill', sk: useSk, id: m.id, run: wantRun() }); }
}
window.skillDrop = (id, cx, cy) => skillAt(id, cx, cy);
let iAmDead = false, lastAtkAt = -1e9;
cv.addEventListener('pointerdown', e => { if (iAmDead) { send({ t: 'restart' }); return; } }, true);
cv.addEventListener('pointerdown', e => {
  if (!map) return;
  $('say').blur(); altHeld = e.altKey; ctrlHeld = e.ctrlKey; clearInterval(holdTimer);
  // SHIFT+왼쪽: 서 있으면 그쪽으로 몸만 돌린다 (WM_LBUTTONDOWN 0x10011178 → 0x1002abd0, 패킷 0xcc, 원작 도움말 1/1/9)
  if (e.button === 0 && e.shiftKey) {
    const wx = sx(e.clientX) + camX, wy = sy(e.clientY) + camY, me = ents.get(myId);
    if (me && me.moving) return;   // 걷는 중이면 아무 일 없다 (0x100112b3 → 0x10011956)
    send({ t: 'evc', name: 'Turn' });   // 이벤트 조건 turn: 돌기 패킷보다 먼저 0x384 (0x1001132a~0x10011353)
    send({ t: 'turn', x: Math.floor(wx / map.tw), y: Math.floor(wy / map.th), z: 1 }); return;
  }
  // 이름을 받는 메시지 상자(종류 8 그룹 초대·0x3e: +0xc28f8 = 1, 0x10087a60·0x100883a4)가 떠 있으면 사람을 눌러 이름을 넣는다 (0x1001139f~0x100113e7, 누른 일은 거기서 끝)
  if (e.button === 0) { const pc = bodyAt(sx(e.clientX) + camX, sy(e.clientY) + camY); if (pc && !pc.mob && !pc.npc && !pc.obj && UI.pickName(pc.name)) return; }
  const m = mobAt(sx(e.clientX) + camX, sy(e.clientY) + camY);
  // 오른쪽 단추: 고른 기술을 그 몬스터에게 쓴다. 왼쪽 단추: 일반 공격
  if (e.button === 2) {
    const gp = groundAt(sx(e.clientX) + camX, sy(e.clientY) + camY);
    if (gp) { const L = pileOf(gp), k = pileKey(gp), i = (pileTop.get(k) || 0) % L.length; pileTop.set(k, i + 1 >= L.length ? 0 : i + 1); return; }   // 쌓인 아이템 고르기 (원작 도움말 1/1/115~116)
    skillAt(qsk[e.shiftKey ? 1 : 0] || 0, e.clientX, e.clientY, m); return;
  }
  // 일반 공격: 누를 때마다 한 번 (WM_LBUTTONDOWN 0x10010f00). 앞 공격과 250ms 이상 떨어져야 보낸다 (0x1002ad00, 0xf9 비교)
  if (m) { targetId = m.id; const t = performance.now(); if (t - lastAtkAt > 0xf9) { lastAtkAt = t; send({ t: 'attack', id: m.id, run: wantRun(), stay: e.ctrlKey ? 1 : 0 }); } return; }
  const nc = mobAt(sx(e.clientX) + camX, sy(e.clientY) + camY, true);
  if (nc) { targetId = 0; send({ t: 'talk', id: nc.id, run: wantRun() }); return; }
  const gi = groundAt(sx(e.clientX) + camX, sy(e.clientY) + camY);
  if (gi) {                                                                    // 땅의 아이템 누르기 (WM_LBUTTONDOWN 0x100115c4~0x10011956)
    targetId = 0; pendPick = null;
    const me = ents.get(myId);
    if (fxOn(9)) { const [gx, gy] = cellPx(gi.x, gi.y, gi.z), a = bodyAt(gx, gy - 10); if (a && !a.mob && !a.npc && !canStand(gi)) { log(esc(UI.M0(0xd3)), 'sys'); return; } send({ t: 'pickup', id: gi.id }); return; }   // 효과 9 (싸이코키네시스): 떨어진 곳도 줍는다. 그 자리가 설 수 없는 칸이고 사람 몸이 덮고 있으면 0/0/0xd3 (0x10011637)
    if ((me && !me.moving && gi.x === me.x && gi.y === me.y && gi.z === me.z)) { if (pickOk(gi, me)) send({ t: 'pickup', id: gi.id }); return; }   // 효과 9 면 떨어진 곳도, 아니면 내 자리의 것만 바로 줍는다
    // 다른 자리면 그리로 걸어간다. 이동모드(+0x75dc0)면 표시(+0x75dc8)를 켜 두고, 닿았을 때 줍기모드면 줍는다 (0x100058d5)
    if (clickMove) pendPick = { x: gi.x, y: gi.y, z: gi.z };
    send({ t: 'move', x: gi.x, y: gi.y, z: gi.z, run: wantRun() }); send({ t: 'evc', name: wantRun() ? 'Run' : 'Walk' });
    marker = { x: gi.x, y: gi.y, z: gi.z, until: performance.now() + 600 };
    if (!clickMove) { lastPtr = { x: sx(e.clientX), y: sy(e.clientY) }; holdTimer = setInterval(sendMove, 300); }
    return;
  }
  const ra = rectAt(sx(e.clientX) + camX, sy(e.clientY) + camY);
  if (ra) { send({ t: 'inform', ev: ra[0] }); return; }
  pendPick = null; lastPtr = { x: sx(e.clientX), y: sy(e.clientY) }; sendMove(); if (clickMove) lastPtr = null; else holdTimer = setInterval(sendMove, 300);
});
cv.addEventListener('pointermove', e => { altHeld = e.altKey; ctrlHeld = e.ctrlKey; mouse = { x: sx(e.clientX), y: sy(e.clientY) }; if (lastPtr) lastPtr = mouse; });
addEventListener('keyup', e => { if (e.key === 'Alt') { altHeld = false; e.preventDefault(); } });
addEventListener('pointerup', () => { clearInterval(holdTimer); lastPtr = null; });
cv.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('keydown', e => {
  if (e.key === 'Alt') { altHeld = true; e.preventDefault(); }   // 브라우저 메뉴로 가지 않게
  if (e.key === 'F12' && e.shiftKey) { document.body.classList.toggle('keyhelp'); e.preventDefault(); return; }   // 원작에 없는 조작 안내·위치 글 켜기/끄기 (SHIFT+F12)
  const ae = document.activeElement; if (ae && ae !== $('say') && (ae.tagName === 'TEXTAREA' || (ae.tagName === 'INPUT' && !['nm', 'pw'].includes(ae.id)))) return;   // 우편·메시지 창 입력칸
  const typing = document.activeElement === $('say') || document.activeElement === $('nm') || document.activeElement === $('pw');
  if (e.key === 'Enter' && myId) {
    if (document.activeElement === $('say')) {
      const text = $('say').value.trim();
      // 귓속말 거부 (Main.dll 0x10076cbe~0x10076ec6): `ex·`EX·`ㄷㅌ·`거부. 이름이 없으면 모두 거부(+0xb8)를 바꾸고, 이름이 있으면 목록(+0xa78)에 있으면 빼고 없으면 넣는다
      const ex = /^`(?:ex|EX|ㄷㅌ|거부)(?:\s+(\S+))?$/.exec(text);
      if (ex) {
        const who = ex[1];
        if (!who) { ignoreAll = !ignoreAll; log(esc(UI.M0(ignoreAll ? 0xb2 : 0xb3)), 'sys'); }   // 0/0/0xb2·0xb3
        else if (who === myName()) log(esc(UI.M0(160)), 'sys');                                         // 0/0/160 자기 자신은 거부할 수 없다
        else if (ignored.has(who)) { ignored.delete(who); log(esc(UI.M0(0xa2).replace('%s', who)), 'sys'); }   // 0/0/0xa2
        else { ignored.add(who); log(esc(UI.M0(161).replace('%s', who)), 'sys'); }                          // 0/0/161
        $('say').value = ''; $('say').blur(); $('chatbar').style.display = 'none'; e.preventDefault(); return;
      }
      // 사용자 '`' 명령 (원작 클라이언트 FUN_10076480 앞부분): 좌표, 교환요청·리콜·부활 거부/허용 (선택 값 +0x75dcc·+0x75dd0·+0x75df4, 처음은 모두 허용)
      const uc = /^`(\S+)(?:\s+(\S+))?/.exec(text);
      if (uc) {
        const [, c0, a1 = ''] = uc, me = ents.get(myId);
        const done = () => { $('say').value = ''; $('say').blur(); $('chatbar').style.display = 'none'; e.preventDefault(); };
        if (['xy', 'XY', '좌표', '위치'].includes(c0) && me) { log(esc(UI.M0(0xa3).replace('%s', UI.msg(0, 6, map.id) || '').replace('%d', me.x).replace('%d', me.y)), 'sys'); done(); return; }   // 0/0/0xa3 (맵 이름은 6/1)
        if (['gudsh', '형노'].includes(c0) && me) { log(esc(UI.M0(0x59).replace('%d', map.id).replace('%d', me.x).replace('%d', me.y)), 'sys'); done(); return; }       // 0/0/0x59 (맵 번호)
        if (['사랑해', 'love'].includes(c0)) { send({ t: 'wd', a: 'love' }); done(); return; }   // Zeus 0x10083ba0: 배우자에게 0x86c
        if (c0 === 'hp') { dmgShow = !dmgShow; done(); return; }                                 // rm3944cl NewDmgShowSwitch: `hp
        if (c0 === 'gchat') { showWorld = !showWorld; done(); return; }
        if (c0 === 'achat') { showAlly = !showAlly; done(); return; }
        if (['줍기모드', 'pickupmode'].includes(c0) && !a1) { pickMode = pickMode ? 0 : 1; done(); return; }   // 10005ea0: 바꾸기 (인자가 없을 때만)
        if (['이동모드', 'movemode'].includes(c0)) { clickMove = clickMove ? 0 : 1; done(); return; }   // 10005e80: 바꾸기
        if (['단축키모드', 'shortkeymode'].includes(c0)) { if (['켜기', 'on'].includes(a1)) shortKey = 1; else if (['끄기', 'off'].includes(a1)) shortKey = 0; done(); return; }
        const key = { '교환요청': 'trade', asktrade: 'trade', '리콜': 'recall', recall: 'recall', '부활': 'revive', revive: 'revive' }[c0];
        if (key) {
          if (['거부', 'refused', 'off'].includes(a1)) refuse[key] = 1; else if (['허용', 'accepted', 'on'].includes(a1)) refuse[key] = 0;
          done(); return;
        }
      }
      if (/^`(대화|chatview|음악|music|효과음|sound)(\s|$)/i.test(text) && setupCommand(text)) { $('say').value = ''; $('say').blur(); $('chatbar').style.display = 'none'; e.preventDefault(); return; }
      const gm = /^@(.+)$/.exec(text);   // 그룹 대화: 글 앞에 '@' 또는 입력줄의 Group 단추 (원작 도움말 Message.ctf 1/1/41~42)
      const sm = /^!(.+)$/.exec(text);   // 외치기: '!' 또는 Shout 단추 (1/1/32~33)
      const am = /^#(.+)$/.exec(text);   // 군단 대화: '#' 또는 Army 단추 (Main.dll 0x100792f1)
      // rm3944cl NewChat 0x100026dc: 외치기 글이 다시 '!' 로 시작하면 온 서버 외치기(8), 군단 대화 글이 다시 '#' 로 시작하면 동맹 대화(9). 그 글자는 뺀다
      const st = sm ? sm[1] : text, at = am ? am[1] : text;
      if (gm || (chatMode === 'grp' && text)) send({ t: 'gchat', text: gm ? gm[1] : text });
      else if (sm || (chatMode === 'shout' && text)) { if (st[0] === '!' && st.length > 1) send({ t: 'wchat', text: st.slice(1) }); else send({ t: 'shout', text: st }); }
      else if (am || (chatMode === 'army' && text)) { if (at[0] === '#' && at.length > 1) send({ t: 'army', a: 'achat', text: at.slice(1) }); else send({ t: 'army', a: 'chat', text: at }); }
      else if (chatMode === 'whisper' && chatTo && text && text[0] !== '/') send({ t: 'whisper', to: chatTo, text });
      else if (text) { send({ t: 'chat', text }); send({ t: 'evc', name: 'Chat' }); }   // 이벤트 조건 Chat
      $('say').value = ''; $('say').blur(); $('chatbar').style.display = 'none';
    } else { $('chatbar').style.display = 'block'; $('say').focus(); }
    e.preventDefault();
  } else if (!typing && myId && /^F([1-9]|1[0-2])$/.test(e.key) && (send({ t: 'evc', name: 'Key', arg: 111 + Number(e.key.slice(1)) }), !/^F[1-8]$/.test(e.key))) {
    e.preventDefault();   // F9~F12: 이벤트 조건 Key 도 알린다 (원작 키 코드 112 = F1)
    // WM_KEYDOWN 0x10012790: F9 군단(+0xc20d8), F10 퀘스트(+0xc26f0), F11 도움말(+0xc1ed0), F12 끝내기(+0xc22e0, 단추가 켜져 있을 때)
    if (e.key === 'F9') ArmyUI.open(); else UI.menu({ F10: 'winQuest', F11: 'help', F12: 'quit' }[e.key]);
  } else if (!typing && myId && e.key === 'Escape') {
    // ESC: 열린 창을 모두 닫는다 (WM_KEYDOWN 0x10012910 → 0x1001e9a0, 창마다 닫기를 부른다)
    for (const w of document.querySelectorAll('.win')) if (w.style.display === 'block') { const c = w.querySelector('[data-close]'); if (c) c.click(); }   // 거래처럼 서버와 묶인 창은 닫기 단추가 있는 창만 (그 단추가 하는 일 그대로)
    UI.inv();
  } else if (!typing && myId && e.key === 'Tab') {
    e.preventDefault(); send({ t: 'pkmode', on: myPk ? 0 : 1 });   // [TAB] PK 모드 켜기·끄기 (원작 도움말 1/1/10~11)
  } else if (!typing && myId && /^F[1-8]$/.test(e.key)) {
    // 원작 도움말: [F1] 상태 창, [F2] 캐릭터 창, [F3] 아이템 창, [F4] 장비 창, [F5] 기술 창 (Message.ctf 1/1/52~65)
    e.preventDefault(); UI.menu(['gauge', 'winChr', 'winInv', 'winEq', 'skill', 'winHist', 'group', 'quick'][Number(e.key.slice(1)) - 1]);   // [F6] 대화 기록, [F7] 그룹 (1/1/70~75), [F8] 빠른 창 (+0xc24e8)
  } else if (!typing && myId && (e.ctrlKey || shortKey) && /^Digit[1-8]$/.test(e.code)) {   // 단축키모드면 CTRL 없이도 (0x10013295)
    e.preventDefault(); send({ t: 'quse', q: Number(e.code[5]) - 1 });   // 빠른 창 아이템 CTRL+1~8 (1/1/123)
  } else if (!typing && myId && (e.ctrlKey || shortKey) && /^Key[A-Z]$/.test(e.code) && SKILL_KEYS.includes(e.code[3].toLowerCase())) {   // 단축키모드면 CTRL 없이도 (0x10013413~)
    // 브라우저가 가로채는 조합(CTRL+W, CTRL+T 등)은 막을 수 없다
    e.preventDefault();
    const id = stat && stat.skills && stat.skills[SKILL_KEYS.indexOf(e.code[3].toLowerCase())];
    if (id) selectSkill(id);
  } else if (!typing && myId && !e.ctrlKey && !e.altKey && !e.metaKey && (e.key.length === 1 || e.key === 'Process')) {
    // 그냥 치는 글자는 대화 입력줄을 띄우고 그 글자부터 받는다 (0x10012ab7: 대화 칸 +0x7d120 에 넘김, 원작 도움말 1/1/29)
    $('chatbar').style.display = 'block'; $('say').focus();
  }
});
// ---------- 기술 고르기 ----------
// 원작 도움말(Message.ctf 1/1/126~143): [CTRL]+Q, W, E, R, T, A, S, D, F, Z, X, C, V 가 기술 창의 순서대로 기술을 고르고,
// 고른 기술은 빠른 메뉴에 놓이며 몬스터를 오른쪽 단추로 누르면 쓴다.
// 실제 코드(0x1001352e~0x10013640)는 G·B 도 받는다: Q W E R T A S D F G Z X C V B → 0~14
const SKILL_KEYS = ['q', 'w', 'e', 'r', 't', 'a', 's', 'd', 'f', 'g', 'z', 'x', 'c', 'v', 'b'];
let skillSel = 0;
// 빠른 창의 기술 두 칸 (원작 Main.dll 0x10090bc3: 창 (351,15) 의 50×35 칸 둘, 서버 +0x4020 / +0x4022).
// 보통 기술은 첫 칸, 특수 기술은 둘째 칸에 올라가고 (ProcessRegisterSkill 0x42b240),
// 몬스터를 오른쪽 단추로 누르면 첫 칸, [SHIFT] 를 누른 채면 둘째 칸 기술을 쓴다 (WM_RBUTTONDOWN 0x10011d70: GetKeyState(VK_SHIFT))
const qsk = [0, 0];
function selectSkill(id) {
  const special = stat && stat.special === id;
  skillSel = id; send({ t: 'regskill', kind: special ? 2 : 1, id }); drawSkills();
}
// 기술을 쓰기 전 무기 검사 (Main.dll 0x1001204a~0x10012139, 0x10012539~0x1001264d): 무기 갈래(+0xe8, 0x10032a70)가 맞지 않으면 0/0/글을 알림 줄에 찍고 쓰지 않는다.
//   모습 9 는 검사하지 않는다. 대상 기술(+0x2c ≠ 0)과 아닌 기술의 표가 다르다. rm3944cl NewWeapReqText 0x1000263f 가 3944 기술을 덧붙인다
//   [기술들, 맞는 갈래들, 글]
const WREQ_T = [[[0x2d, 0x2e, 0x2c, 0x31, 0x156], [4], 0x5a], [[0x19, 0x1a, 0x1b, 0x1d, 0x143, 0x145, 0x16a, 0x16d], [1], 0xc0],
  [[0x58, 0x59, 0x17e, 0x17f, 0x180, 0x181], [3], 0xc4], [[0x160], [2], 0xd2], [[0x15f, 0x161], [7], 0x320]];
const WREQ_S = [[[0x2a], [4], 0x5a], [[0x33, 0x36], [2, 6, 7], 0xd1], [[0x34, 0x35, 0x38], [2], 0xd2]];
function wpnOk(id) {
  const me = ents.get(myId); if (!me || me.chr === 9) return true;
  const r = (UI.skM(id) ? WREQ_T : WREQ_S).find(([ks]) => ks.includes(id));
  if (!r || r[1].includes(me.wc || 0)) return true;
  log(esc(UI.M0(r[2])), 'sys'); return false;
}
function useSelfSkill(id) { if (wpnOk(id)) send({ t: 'skill', sk: id }); }
function drawSkills() {
  const list = (stat && stat.skills) || [];
  if (skillSel && !list.includes(skillSel)) skillSel = 0;
  if (typeof UI !== 'undefined') UI.skills();
}
// 원작 `대화/`chatview: 종류별로 화면 대화 줄에 보일지 정한다 (Main.dll 0x1001be96). 대화 기록 창에는 늘 남는다.
// 순서는 원작 상태 글 0/0/477 그대로: 일반(G) 시스템(Sys) 외침(S) 귓속말(W) 그룹(Gr) 군단(A)
const CHATVIEW = ['say', 'sys', 'shout', 'whisper', 'grp', 'army'], chatView = { say: 1, sys: 1, shout: 1, whisper: 1, grp: 1, army: 1 };
function chatViewState() { let t = UI.M0(477); for (const k of CHATVIEW) t = t.replace('%s', UI.M0(chatView[k] ? 478 : 479)); return t; }
// 대화 명령 (Main.dll 0x10076486 의 일부). 켜기/on, 끄기/off, 상태/state 는 원작 글자 그대로 받는다
function setupCommand(text) {
  const w = text.slice(1).trim().split(/\s+/), cmd = w[0], arg = w[1] || '';
  const ON = arg === '켜기' || arg === 'on', OFF = arg === '끄기' || arg === 'off';
  if (cmd === '대화' || cmd === 'chatview') {
    if (ON || OFF) for (const k of CHATVIEW) chatView[k] = ON ? 1 : 0;
    else if (arg !== '상태' && arg !== 'state') { if (!/^[01]{6}$/.test(arg)) return true; CHATVIEW.forEach((k, i) => chatView[k] = arg[i] === '1' ? 1 : 0); }
    log(esc(chatViewState()), 'sys', true); return true;
  }
  if (cmd === '음악' || cmd === 'music') { if (ON || OFF) Sound.setMusic(ON); return true; }
  if (cmd === '효과음' || cmd === 'sound') { if (ON || OFF) Sound.setSfx(ON); return true; }
  return false;
}
const CHAT_TTL = 100 * 50;   // 100 장 × 50ms (언어 설정 2·3·8 이면 200 장)
function usedOnMe(m) {
  const a = ents.get(m.id); if (m.tid !== myId || !a || a.id === myId || a.mob || a.npc || !m.sk) return;
  log(esc(UI.msg(0, 2, 0x89).replace('%s', a.name).replace('%s', UI.skName(m.sk))), 'sys');
}
function log(html, cls, force) {
  if (typeof UI !== 'undefined' && UI.hist) UI.hist(html, cls);   // 대화 기록 창에도 남긴다
  if (!force && chatView[(cls || 'say').split(' ')[0]] === 0) return;
  const d = document.createElement('div'); if (cls) d.className = cls; d.innerHTML = html;
  $('log').appendChild(d); while ($('log').children.length > 20) $('log').firstChild.remove();
  setTimeout(() => d.remove(), CHAT_TTL);
}
const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

// ---------- 소지품 창 ----------
function drawInv() { if (typeof UI !== 'undefined') UI.inv(); }

// ---------- 서버 통신 ----------
function snapTo(e, x, y, z) { const [px, py] = cellPx(x, y, z); e.x = x; e.y = y; e.z = z; e.px = e.fx = e.tx = px; e.py = e.fy = e.ty = py; e.moving = false; }
// 이노큘레이터 아이콘 (패킷 0xf9 → 0x1003c9d0): 상태가 0 이 아니게 된 종류를 줄 끝에 더하고, 0 이 되면 뺀다
// 깜빡일 때 (상태 1: 장 & 7 ≥ 4, 상태 2: 장 % 20 ≥ 10) 원작은 CopyTo 깃발 0x800, 구조 +0x18 = 0x50, +0x1c~+0x2c = 0 으로 그린다 (0x1003cd99~0x1003cdbd).
//  ExStage 는 화면이 565 RGB 면 Dfx 깃발 2 (0x80 없음, 0x100098e8) 이고, Dfx_p6s 모드 0x800 (0x10010cae → 0x100108d0) 은 이때 +0x18 을 빨강 비율로 쓴다.
//  바탕 비율(+0x24~+0x2c)이 모두 0 이라 바탕과 섞지 않고 원본 색에 비율만 곱한다 (0x10011310). 그래서 빨강 × 80/100, 초록·파랑 0 이 된다.
const SI_IMG = [636, 637, 638, 639, 640, 641, 642, 643, 644, 645, 650, 651, 652];
const siDim = {};
function siDimSrc(n) {
  if (siDim[n] !== undefined) return siDim[n];
  siDim[n] = null; const im = new Image();
  im.onload = () => {
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height), p = d.data;
    for (let i = 0; i < p.length; i += 4) { const r5 = Math.min(31, Math.floor((p[i] >> 3) * 80 / 100)); p[i] = (r5 << 3) | (r5 >> 2); p[i + 1] = 0; p[i + 2] = 0; }
    g.putImageData(d, 0, 0); siDim[n] = c.toDataURL();
  };
  im.src = `assets/int/${n}.png`; return null;
}
let inocOrder = [], inocState = [], inocFrame = 0;
function drawInoc() {
  const bar = $('inocbar'); if (!bar) return;
  bar.innerHTML = inocOrder.map((t, i) => `<img src="assets/int/${SI_IMG[t]}.png" data-t="${t}" style="left:${38 * i}px">`).join('');
  inocOrder.forEach(t => siDimSrc(SI_IMG[t]));
  $('chat').classList.toggle('up', inocOrder.length > 0);
}
setInterval(() => {
  inocFrame++; const bar = $('inocbar'); if (!bar) return;
  for (const im of bar.children) {
    const t = +im.dataset.t, g = inocState[t], dim = g === 1 ? (inocFrame & 7) >= 4 : g === 2 ? inocFrame % 20 >= 10 : false;
    const want = dim && siDim[SI_IMG[t]] ? siDim[SI_IMG[t]] : `assets/int/${SI_IMG[t]}.png`;
    if (im.getAttribute('src') !== want) im.setAttribute('src', want);
  }
}, 50);
const handlers = {
  inoc(m) {
    inocState = m.s || [];
    inocState.forEach((g, t) => { const i = inocOrder.indexOf(t); if (g && i < 0) inocOrder.push(t); else if (!g && i >= 0) inocOrder.splice(i, 1); });
    drawInoc();
  },
  add(m) { addEnt(m.p); },
  // 쉬는 상태: 위치 정보 0xcd 상태 1 → 동작 0x31 (Main.dll 0x10021c75). 움직이거나 다른 동작을 하면 그것으로 바뀐다
  idle(m) { const e = ents.get(m.id); if (e && !e.deadAt) { e.idle = 1; e.act = ''; } },
  madd(m) { addEnt(m.m); },
  del(m) { ents.delete(m.id); },   // 원작은 누가 시야·맵을 떠나도 글을 띄우지 않는다
  step(m) {
    const p = ents.get(m.id); if (!p) return;
    const [tx, ty] = cellPx(m.x, m.y, m.z);
    if (Math.abs(tx - p.px) > 110 || Math.abs(ty - p.py) > 60) snapTo(p, m.x, m.y, m.z);   // 멀리서 들어온 소식은 바로 옮긴다
    p.fx = p.px; p.fy = p.py; p.tx = tx; p.ty = ty; p.t0 = performance.now(); p.dur = m.dur;
    p.x = m.x; p.y = m.y; p.z = m.z; p.dir = m.dir; p.run = m.run; p.last = m.last; p.moving = true; p.idle = 0;
  },
  atk(m) {
    const now = performance.now(), a = ents.get(m.id), d = ents.get(m.tid);
    if (m.sk) usedOnMe(m);
    if (a) a.idle = 0; if (d) d.idle = 0;
    if (a) { a.dir = m.dir; const g = m.sk && !a.mob ? UI.skAct(m.sk) : (m.k || m.act === 3 ? 'attack2' : 'attack'); /* 일반 공격 동작 2·3 은 서버가 실어 준다 (0x1002adc0) */ if (g) { a.act = g; a.actAt = now; a.moving = false; a.shownAt = now; } }   // 기술이면 시전 동작은 기술 칸 g (0 이면 그대로, 0x10023c85)
    if (!d) return;
    // 기술 결과 패킷 (Main.dll 0x10023bd0): 대상마다 시전자에서 그 대상으로 발사체가 난다. 범위 기술도 맞힌·빗나간 대상마다 (서버 SendRectUseSkill, 빗나감 = 0xfe)
    if (m.sk) addBullet(UI.skillBul(m.sk), a, d, m.miss);
    else if (m.bul) addBullet(m.bul, a, d);                     // 원거리 무기·몬스터 원거리 공격의 총알
    d.hp = m.hp; d.shownAt = now; if (!m.miss) d.hitAt = now;   // 맞으면 체력 막대 (0x10032920, 빗나감 −2 은 아님)
    if (!m.miss && !d.act && !d.moving) { d.act = 'hit'; d.actAt = now; }
    // 원작은 피해 숫자를 머리 위에 띄우지 않는다 (맞음 패킷 0xd3·0xfd 처리 0x10022350·0x10023bd0). 내 체력은 `hp 를 켜면 대화 줄에 (rm3944cl NewDmgShow)
    if (d.id === myId) myHp(m.hp);
  },
  hp(m) { const e = ents.get(m.id); if (e) { e.hp = m.hp; if (m.maxHp) e.maxHp = m.maxHp; } if (m.id === myId) myHp(m.hp, m.maxHp); },
  die(m) {
    const e = ents.get(m.id); if (!e) return;
    e.deadAt = performance.now(); e.hp = 0; e.act = ''; e.moving = false;
    // 원작은 창 없이 시스템 글 0/2/9 "Player %s killed you. Click to respawn." 또는 0/2/10 을 보이고, 화면을 누르면 다시 선다
    if (m.id === myId) { log(esc(m.by ? UI.msg(0, 2, 9).replace('%s', m.by) : UI.msg(0, 2, 10)), 'sys'); targetId = 0; iAmDead = true; }
  },
  respawn(m) { if (m.id === myId) iAmDead = false; const e = ents.get(m.id); if (e) { e.idle = 0; e.deadAt = 0; e.hp = m.hp; e.dir = 2; snapTo(e, m.x, m.y, m.z); } },
  pos(m) { const e = ents.get(m.id); if (e) { e.idle = 0; e.dir = m.dir; snapTo(e, m.x, m.y, m.z); } },
  gadd(m) { ground.set(m.g.id, m.g); },
  gdel(m) { ground.delete(m.id); },
  inv(m) { inv = m; drawInv(); },
  stat(m) {
    const was = stat && stat.hp; stat = m; if (was !== undefined && was !== m.hp) myHp(m.hp, m.maxHp, true);
    const me = myId && ents.get(myId); if (me) { me.hp = m.hp; me.maxHp = m.maxHp; me.level = m.level; }
    if (typeof UI !== 'undefined') UI.stat();
    drawSkills();
  },
  note(m) { log(esc(m.text), 'sys'); },
  leave() { location.reload(); },
  sys(m) { const t = UI.sysText(m.code, m.args); if (t) log(esc(t), 'sys'); },
  m0(m) { log(esc(UI.M0(m.code)), 'sys'); },   // 클라이언트 0/0 글 (예: 0xb7 가운데가 막힘, 0x1001eeb0)
  sysstr(m) { log(esc(m.text), 'sys'); },   // SendMessageStringPacket
  movemode(m) { moveLocked = !m.on; },
  quest(m) { UI.quest(m); },
  // 우편 (서버 패킷 0x1c3 우편함 열기, 0x1af~0x1b3 목록, 0x1b5~0x1b9 읽기, 0x1bb 지우기, 0x1bd 쓰기 시작, 0x1bf 아이템 받기, 0x1c1 우편 알림)
  army(m) { ArmyUI.handle(m); },
  wd(m) { WeddingUI.handle(m); },
  xmap(m) { xIdx = m.i | 0; },
  // 의사 (패킷 0x1d7, Main.dll 0x10026945): 0/0/0x1b6 을 예·아니요로 묻고, 예면 0x1d6 (0x1002c220)
  doctor() { UI.msgBox(UI.M0(0x1b6), ['yes', 'no'], y => { if (y) send({ t: 'cure' }); }); },
  warpkey() { WeddingUI.warpKey(); },
  pw(m) { WeddingUI.handlePw(m); },
  mailopen() { UI.post.open(); },
  growth(m) { UI.growth(m); },
  maillist(m) { UI.post.list(m); },
  mailread(m) { UI.post.read(m); },
  maildel(m) { UI.post.del(m); },
  mailwrite(m) { UI.post.write(m.to); },
  mailsent() { UI.post.sent(); },
  mailitem(m) { UI.post.item(m); },
  mailmsg(m) { const t = UI.boardText(m.code, m.args); if (t) log(esc(t), 'sys'); },
  // 이벤트 대본의 클라이언트 행동: CloseWindow n / OpenWindow n. n 1~5 는 F1~F5 창, 100 은 상점 창
  evui(m) {
    const [cmd, n] = m.act.split(/\s+/), WIN = { 1: 'gauge', 2: 'winChr', 3: 'winInv', 4: 'winEq', 5: 'skill' };
    if (cmd === 'CloseWindow') { if (+n === 100) UI.closeShop && UI.closeShop(); else UI.close && UI.close(WIN[n]); }
    else if (cmd === 'OpenWindow' && WIN[n]) UI.open && UI.open(WIN[n]);
  },
  // 선택지 (GetUserResponseByCode)
  // 이동 기술 입력 창 (서버 0xff / 0x101 / 0x107 → 0/0/185 Gate, 186 Recall, 197 Teleport)
  mvask(m) { const code = { 20: 185, 23: 186, 48: 197 }[m.kind]; UI.msgBox(UI.M0(code), ['ok', 'cancel'], (y, v) => { if (y && v) send({ t: 'mvskill', kind: m.kind, text: v }); }, true); },
  askrecall(m) { if (refuse.recall) { send({ t: 'recall', yes: 0 }); return; } UI.msgBox(UI.M0(187).replace('%s', m.name), ['yes', 'no'], y => send({ t: 'recall', yes: y ? 1 : 0 })); },   // 0/0/187
  gate(m) { if (m.on) addEnt({ id: m.id, obj: 1, gate: 1, name: m.name, chr: 0x2b, x: m.x, y: m.y, z: m.z, dir: 2 }); else ents.delete(m.id); },   // 차원의 문: 그림 0x2b (종류 0x65, Main.dll 0x10033880)
  askrevive(m) { if (refuse.revive) { send({ t: 'revive', yes: 0 }); log(esc(UI.M0(0x1e3).replace('%s', m.name)), 'sys'); return; } UI.msgBox(UI.M0(482).replace('%s', m.name), ['yes', 'no'], y => send({ t: 'revive', yes: y ? 1 : 0 })); },   // 0/0/482 (0x109/0x11)
  // 고른 보기는 내 말풍선과 대화 줄("%-14s : %s")에 내가 한 말처럼 찍힌다. 이벤트 0x2b·0x3e·0x45~0x4d (3944 는 0x4e 도) 는 찍지 않는다
  //   (Main.dll 0x10079f20 → 0x1001ef80, rm3944cl NewMapFix2 0x100023b2)
  ask(m) { UI.ask(m.options, k => { send({ t: 'evsel', ev: m.ev, k }); if (m.ev >= 0 && ![0x2b, 0x3e, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4a, 0x4b, 0x4c, 0x4d, 0x4e].includes(m.ev) && m.options[k - 1]) handlers.chat({ id: myId, name: myName(), text: m.options[k - 1] }); }); },
  // 다른 사람이 나에게 기술을 쓰면 2/0x89 "%s 님이 당신에게 %s 기술을 사용하였습니다." 를 알림(종류 6) 줄에 찍는다. 시전자가 사람(종류 플래그 0x20)일 때만이고,
  //   3944 몬스터 모습 150·151·152·154·155·156 (종류 −106·−105·−104·−102·−101·−100) 은 뺀다 (Main.dll 0x10023fd4~0x10024022, rm3944cl NewMopFix3 0x10002495)
  cast(m) {
    usedOnMe(m);
    // 시전자의 동작은 기술 칸 g (+0xc) 의 동작 번호다 (Main.dll 0x10023ce3 → SetAction 0x10032250). 몬스터는 기술 칸이 아니라 공격 동작
    const a = ents.get(m.id), g = !a || a.mob ? 'attack2' : UI.skAct(m.sk); if (a) a.idle = 0; if (a && g) { a.act = g; a.actAt = performance.now(); a.moving = false; a.shownAt = a.actAt; }   // g = 0 이면 동작을 바꾸지 않는다 (0x10023c85: g ≠ 0 일 때만)
    const no = m.bul !== undefined ? m.bul : UI.skillBul(m.sk);       // bul: 기술이 아닌 맞는 그림 (이노큘레이터 쓰기 0x55~0x5e)
    if (m.r !== undefined) {}                                                                         // 범위 기술: 중심에는 아무것도 그리지 않는다. 발사체는 대상마다 (atk)
    else if (m.tid) { const d = ents.get(m.tid); if (d) addBullet(no, a, d); }                       // 약화 등 대상 기술
    else if (a) addBullet(no, a, a);                                                                 // 자기 기술: 대상이 시전자 자신. 기다린 뒤 바로 맞음 (15점 위 < 20)
  },
  st(m) { const e = ents.get(m.id); if (e) { if (m.wc !== undefined) e.wc = m.wc; if (m.wi !== undefined) e.wi = m.wi; setSt(e, m.fx); } },
  fx(m) { UI.fx(m.fx); myFxEnd = {}; for (const [n, s] of m.fx || []) myFxEnd[n] = performance.now() + s * 1000; },
  look(m) { const e = ents.get(m.id); if (e) { e.hair = m.hair; e.cloth = m.cloth; if (m.chr !== undefined) e.chr = m.chr; } },
  // 물체 (CObjectServer): 꽃·나무 따위. 맞히거나 고를 수 없다
  oadd(m) { addEnt(m.o); },
  odel(m) { ents.delete(m.id); },
  // 원작의 웹 창 (패킷 0x3ef)
  web(m) { UI.web(m); },
  // PK 모드 (패킷 0x3f7): 켜는 중이면 0/0/208, 켜지면 71, 꺼지면 72
  pkmode(m) { const was = myPk; myPk = m.on ? 2 : m.arming ? 1 : 0; if (myPk !== was) log(esc(UI.M0(myPk === 2 ? 71 : myPk === 1 ? 208 : 72)), 'sys'); },
  pk(m) { const e = ents.get(m.id); if (e) { e.pk = m.s; e.pen = m.pen; } },
  ftier(m) { const e = ents.get(m.id); if (e) e.ft = m.v; },
  wave(m) { Sound.play(m.id); },
  board(m) { BoardUI.handle(m); },
  qskill(m) { qsk[m.slot] = m.id || 0; if (typeof UI !== 'undefined') UI.skills(); },   // SendSetUserSkill(3, 칸, 기술)
  whisperfail(m) { log(esc(UI.M0(159).replace('%s', m.name)), 'sys'); },   // 0/0/159 "%s refuses to hear your whisper."                                       // 서버가 내는 소리 (AllPlayWave 0x473380: snd<번호>)
  // 교도관 (0x1d9 / 0x1db): 감옥 밖이면 0/0/214, 안이면 남은 분이 있으면 215 아니면 216
  jail(m) {
    const t = m.inJail ? (m.min ? UI.M0(215).replace('%u', m.min) : UI.M0(216)) : UI.M0(214);
    UI.msgBox(t, ['yes', 'no'], y => { if (y) send({ t: 'jail', leave: m.inJail ? 1 : 0 }); });
  },
  shop(m) { UI.shop(m); },
  shopclose() { UI.closeShop(); },
  exch(m) { UI.exch(m); },
  exchclose() { UI.closeExch(); },
  exchlist(m) { UI.exchList(m); },
  exchitem(m) { UI.exchItem(m); },
  exchask() { UI.exchAsk(); },
  bank(m) { UI.bank(m); },
  bankclose() { UI.closeBank(); },
  exp() {},                                                      // 원작 클라이언트는 얻은 경험치를 글로 알리지 않는다
  lvl(m) {
    const e = ents.get(m.id); if (!e) return;
    e.level = m.level; e.hp = m.hp; e.maxHp = m.maxHp;
    addBullet(27, null, e);                                      // 레벨 업 (패킷 0xd9, 서버 SendLevelUp 0x41b4b0 이 효과 0x1b 를 보낸다): 그 캐릭터 15점 위에 효과 27 (0x10023200)
  },
  chat(m) {
    // 거부한 사람의 귓속말은 보이지 않고, 서버에 알려 보낸 사람에게 0/0/159 가 간다 (원작 서버 ProcessWhisperFailed 0x474030)
    if (m.kind === 'whisper' && m.name !== myName() && (ignoreAll || ignored.has(m.name))) { send({ t: 'whisperfail', from: m.name }); return; }
    // rm3944 판 온 서버 외치기(8)·동맹 대화(9): 받은 글의 0x0c·0x0d 표시로 갈래를 정하고 색을 바꾼다. `gchat·`achat 가 꺼져 있으면 대화 줄에 넣지 않는다
    //   (rm3944cl NewChat5 0x10002805, NewChat2 0x10002735, NewChat4 0x100027d8). 8 은 외치기(2), 9 는 군단 대화(5)로 받는다
    const ex = m.kind === 'world' ? 8 : m.kind === 'ally' ? 9 : 0;
    const p = m.kind !== 'whisper' && ents.get(m.id);
    if (p) { p.say = m.text; p.sayLines = null; p.sayColor = ex === 8 ? '#5cd3e9' : ex === 9 ? '#f906ff' : m.kind === 'shout' ? '#ffff00' : m.group ? '#00ff00' : m.kind === 'army' ? '#f09900' : '#fff'; p.sayUntil = performance.now() + SAY_MS * (p.mob ? 2 : 1); }   // 말풍선 색 0x10030240
    if ((ex === 8 && !showWorld) || (ex === 9 && !showAlly)) return;
    // 대화 줄은 "%-14s : %s" (0x100c4d74, 0x1002478b). 이름은 14 바이트(한글 2 바이트)까지 빈칸으로 채운다
    const nb = [...String(m.name)].reduce((n, ch) => n + (ch.charCodeAt(0) > 0x7f ? 2 : 1), 0);
    const line = `${esc(m.name)}${'&nbsp;'.repeat(Math.max(0, 14 - nb))} : ${esc(m.text)}`;
    const cls = m.group ? 'grp' : ex === 8 ? 'shout world' : ex === 9 ? 'army ally' : m.kind || undefined;
    log(line, cls);
  },
  group(m) { UI.group(m, myName()); },
  trade(m) { UI.trade(m); },
  tradeask(m) { if (refuse.trade) { send({ t: 'tradeans', from: m.from, ok: 0 }); return; } UI.msgBox(UI.M0(207).replace('%s', m.from), ['yes', 'no'], y => send({ t: 'tradeans', from: m.from, ok: y ? 1 : 0 })); },   // 0/0/207
  ginvite(m) { UI.groupInvite(m.leader, y => send({ t: 'gjoin', leader: m.leader, ok: y ? 1 : 0 })); },
};
// 대화 입력줄 단추 (Main.dll 0x10075960): Shout, To(귓속말), Group, Army. 이 게임은 Group 만 한다
let chatMode = '', chatTo = '';
setTimeout(() => { const s = $('say'); if (s) s.addEventListener('blur', () => { $('chatbar').style.display = 'none'; }); });
addEventListener('DOMContentLoaded', () => {});
document.addEventListener('mousedown', e => {
  const b = e.target.closest && e.target.closest('#chatbar .cb'); if (!b) return; e.preventDefault();
  if (b.dataset.mode === 'whisper' && chatMode !== 'whisper') {   // To: 받는 사람 이름을 묻는다 (1/1/35~36)
    UI.msgBox(UI.M0(26), ['ok', 'cancel'], (y, v) => { if (y && v) { chatTo = v; chatMode = 'whisper'; } else chatMode = ''; for (const c of document.querySelectorAll('#chatbar .cb')) c.classList.toggle('on', c.dataset.mode === chatMode); $('chatbar').style.display = 'block'; $('say').focus(); }, true);
    return;
  }
  chatMode = chatMode === b.dataset.mode ? '' : b.dataset.mode; for (const c of document.querySelectorAll('#chatbar .cb')) c.classList.toggle('on', c.dataset.mode === chatMode);
});
const myName = () => { const me = ents.get(myId); return me ? me.name : ''; };
// 로그인 → 캐릭터 세 칸 → 고르기 (원작 로그인 서버 svIP.exe, 글은 Message 0/1).
// 화면은 원작 그림 그대로 (Main.dll 0x100153xx 칸 만들기): 칸마다 단추 하나(if-co-* 움직임) + 이름 글 하나뿐, 얼굴 그림은 따로 없다.
//   단추 (49,31)-(269,418) · (291,31)-(511,418) · (532,31)-(752,418), 이름 글 (49,370)-(267,416) · (291,370)-(511,416) · (532,370)-(752,416)
//   이름 글꼴 높이 13 · 굵기 700, 색 0xc8c8 (노랑 c8c800) (0x1001891a~0x10018996)
const FACE = [113, 114, 115, 116, 118, 117, 121, 119, 120];
const FA = [25, 17, 26, 19, 24, 18, 20, 22, 21];          // 직업 → if-fa-pi·az·sa·de·pa·ca·ha·lu·la
const CO = [12, 4, 13, 7, 11, 6, 8, 10, 9];              // 직업 → if-co-* (220×1935 = 220×387 다섯 장: 0 = 회색 멈춤, 1~4 = 고른 움직임)
const SLOT_X = [49, 291, 532];
// 만들기 화면 얼굴 단추 자리 (pi·az·sa·de·pa 위 줄, ca·ha·lu·la 오른쪽 줄)
const CF_POS = [[16, 16], [145, 16], [274, 16], [404, 16], [535, 16], [663, 16], [663, 146], [663, 276], [663, 406]];
let slotList = [], mkSlot = -1, selSlot = -1, mkChr = 0;
function scr(id) { for (const s of ['scrTitle', 'scrSelect', 'scrCreate']) $(s).style.display = s === id ? 'block' : 'none'; }
function drawSlots() {
  $('slots').innerHTML = slotList.map((c, i) => c ? `<div class="slot" data-i="${i}" style="left:${SLOT_X[i]}px">` +
    `<div class="body" data-anim="${i === selSlot ? 1 : 0}" style="background-image:url(assets/int/${CO[c.chr]}.png)"></div>` +
    `<div class="nm" style="width:${i ? 220 : 218}px">${esc(c.name)}<br>Level : ${c.level}</div></div>` : '').join('');   // 원작 "%s\nLevel : %d" (0x10018a62)
  $('slots').querySelectorAll('.slot').forEach(d => {
    d.onclick = () => { selSlot = Number(d.dataset.i); drawSlots(); };
    d.ondblclick = () => { selSlot = Number(d.dataset.i); startGame(); };
  });
}
// 고른 캐릭터의 움직임: if-co 의 1~4 장을 돈다. CxDXCAniSurface(그림, (0,387)~(220,774), 세로, 4장, 5번 그릴 때마다 한 장) (Main.dll 0x10015xxx·0x10018d20,
//   ExStage GetAniRect 0x1000fe90). 화면은 50ms 마다 한 번 그리므로 한 장은 250ms
setInterval(() => {
  const f = 1 + Math.floor(Date.now() / 250) % 4;
  document.querySelectorAll('#ls .body[data-anim="1"]').forEach(e => { e.style.backgroundPosition = `0 ${-387 * f}px`; });
}, 50);
// 머리·옷 색 (원작 0x10098f10 색 칸, 0x1001e940 미리보기, 0x10014dd3 만들기 검사): 처음은 고르지 않음(−1), 둘 다 골라야 만들 수 있다 (0/0/0x56)
//   미리보기는 if-h0-*·if-c0-* 겹 그림의 점마다 파랑 5비트를 번호로 고른 색표 줄에서 색을 고른다 (효과 0xb). 겹 그림의 자리는 index.json 의 x·y
const HAIR = [211, 204, 212, 206, 210, 205, 207, 209, 208], CLOTH = [202, 195, 203, 197, 201, 196, 198, 200, 199];   // 직업 → if-h0-*·if-c0-*
let mkHair = -1, mkCloth = -1, INTIDX = null;
const INTIDX_BY_NAME = {};
fetch('assets/int/index.json').then(r => r.json()).then(j => { INTIDX = j; for (const [k, v] of Object.entries(j)) INTIDX_BY_NAME[v[0]] = +k; }).catch(() => {});
const imgCache = new Map();
function intImg(n) { let i = imgCache.get(n); if (!i) { i = new Image(); i.src = `assets/int/${n}.png`; imgCache.set(n, i); } return i; }
function tint(img, row, w, h) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'); g.drawImage(img, 0, 0);
  const a = g.getImageData(0, 0, w, h), d = a.data;
  for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; const q = row[d[i + 2] >> 3]; d[i] = q[0]; d[i + 1] = q[1]; d[i + 2] = q[2]; }
  g.putImageData(a, 0, 0); return cv;
}
function drawPicker(id, sel) {
  const cv = $(id), g = cv.getContext('2d'), sw = intImg(214), mk = intImg(213);
  if (!DYE || !sw.complete || !mk.complete || !sw.naturalWidth) { setTimeout(() => drawPicker(id, sel), 100); return; }
  g.clearRect(0, 0, cv.width, cv.height);
  for (let k = 0; k < 30; k++) g.drawImage(tint(sw, DYE[k], 7, 13), 1 + k * 7, 1);
  if (sel >= 0) g.drawImage(mk, sel * 7, 0);
}
function drawOverlay(id, imgNo, sel) {
  const el = $(id); if (sel < 0 || !DYE || !INTIDX) { el.style.backgroundImage = 'none'; return; }
  const img = intImg(imgNo), info = INTIDX[imgNo];
  if (!img.complete || !img.naturalWidth) { img.onload = () => drawOverlay(id, imgNo, sel); return; }
  const strip = document.createElement('canvas'); strip.width = 220; strip.height = 1935;
  strip.getContext('2d').drawImage(tint(img, DYE[sel], info[3], info[4]), info[1], info[2]);
  el.style.backgroundImage = `url(${strip.toDataURL()})`;
}
function drawColors() {
  drawPicker('pkHair', mkHair); drawPicker('pkCloth', mkCloth);
  drawOverlay('ccHair', HAIR[mkChr], mkHair); drawOverlay('ccCloth', CLOTH[mkChr], mkCloth);
}
for (const [id, set] of [['pkHair', v => { mkHair = v; }], ['pkCloth', v => { mkCloth = v; }]])
  $(id).onclick = e => { const x = e.offsetX - 1, k = Math.floor(x / 7); if (k >= 0 && k < 30) { set(k); drawColors(); } };   // 0x10099060: 칸 = x ÷ 7
function pickClass(c) {
  mkChr = c;
  $('classes').querySelectorAll('.cf').forEach((e, i) => e.classList.toggle('on', i === c));
  $('ccBody').style.backgroundImage = `url(assets/int/${CO[c]}.png)`; $('ccBody').dataset.anim = 1;
  $('ccDesc').textContent = (UI.msg && UI.msg(0, 0, 52 + c)) || '';
  for (const k of ['ccHair', 'ccCloth']) $(k).dataset.anim = 1;
  drawColors();
}
function showChars(list) {
  slotList = list; scr('scrSelect'); $('msg').textContent = (UI.msg && UI.msg(0, 1, 4)) || '';
  if (selSlot < 0 || !list[selSlot]) selSlot = list.findIndex(Boolean);
  drawSlots();
}
function startGame() { if (selSlot < 0 || !slotList[selSlot]) return; $('msg').textContent = '접속 중...'; send({ t: 'select', slot: selSlot }); }
function connect(id, pw, create) {
  if (ws && ws.readyState <= 1) { ws.onclose = null; ws.close(); }
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
  ws.onopen = () => send({ t: 'login', id, pw, create: create ? 1 : 0 });
  let ready = null;
  ws.onmessage = async ev => {
    const m = JSON.parse(ev.data);
    if (m.t === 'welcome') { if (typeof UI !== 'undefined') { UI.closeShop(); UI.closeBank(); UI.closeExch(); }
      // 처음 접속할 때와 다른 맵으로 넘어갈 때 모두 온다
      const first = !myId; myId = 0;
      ready = loadAssets(m.map); Sound.playMap(m.map); await ready;
      safeStr = m.safe || ''; ents.clear(); chunks.clear(); targetId = 0; marker = null; ground.clear();
      for (const g of m.ground || []) ground.set(g.id, g);
      for (const p of m.players) addEnt(p);
      for (const q of m.mobs) addEnt(q);
      for (const q of m.npcs || []) addEnt(q);
      for (const q of m.objs || []) addEnt(q);
      for (const g of m.gates || []) handlers.gate({ ...g, on: 1 });
      iAmDead = false;
      myId = m.id; $('login').style.display = 'none'; document.body.classList.add('ingame'); UI.show(first); Sound.title(false);   // 게임에 들어가면 접속 화면 소리를 멈춘다 (0x1002bbb0)
      // 원작은 맵에 들어올 때 대화 줄에 글을 쓰지 않는다
      return;
    }
    if (m.t === 'error') { $('msg').textContent = m.text; ws.onclose = null; ws.close(); return; }
    if (m.t === 'chars') { $('msg').textContent = ''; showChars(m.list); return; }
    if (m.t === 'chpwok') { $('msg').textContent = '비밀번호를 바꿨습니다.'; return; }
    if (m.t === 'lerr') { let t = (UI.msg && UI.msg(0, 1, m.code)) || '오류'; for (const a of m.args || []) t = t.replace(/%[ud]/, a); $('msg').textContent = t; return; }
    if (ready) await ready;
    if (handlers[m.t] && (myId || m.t === 'stat' || m.t === 'inv')) handlers[m.t](m);
  };
  ws.onclose = () => {
    if (myId) log(esc(UI.M0(1)), 'sys');   // 0/0/1 "서버와의 연결이 끊겼습니다.\n프로그램을 종료합니다."
    else $('msg').textContent = '서버에 연결할 수 없습니다.';
  };
}
// 접속 화면 소리: 되풀이 snd136, 단추마다 snd77. 소리를 내는 단추는 원작 대화상자 단추 처리 목록 (Main.dll 메시지 표 0x100acxxx):
//  첫 화면 1~6, 고르기 11~15, 캐릭터 칸 16~18 (한 번 누름만), 직업 21~29, 만들기 OK 31·CANCEL 32, 로그인·새 ID·캐릭터 지우기 창의 OK·CANCEL.
//  프롤로그·크레딧 넘기기(41~52)와 색 고르기 칸은 소리가 없다
Sound.title(true);
$('login').addEventListener('click', e => { if (e.detail < 2 && e.target.closest('.tb, .dbu, .sb, .slot, .cf, .okb, .cab')) Sound.click(); }, true);
$('winMsg').addEventListener('click', e => { if ($('login').style.display !== 'none' && e.target.closest('.mbtn')) Sound.click(); }, true);
// 직업 고르기: 얼굴은 원작 만들기 화면의 if-fa-* 단추 (두 칸: 보통·고름)
$('classes').innerHTML = FA.map((_, i) => `<div class="cf" style="left:${CF_POS[i][0]}px;top:${CF_POS[i][1]}px;background-image:url(assets/int/${FA[i]}.png)"></div>`).join('');
$('classes').querySelectorAll('.cf').forEach((e, i) => e.onclick = () => pickClass(i));
const showDlg = id => { for (const d of ['dlgLogin', 'dlgNew']) $(d).style.display = d === id ? 'block' : 'none'; if (id) $(id === 'dlgLogin' ? 'nm' : 'nid').focus(); };
const doLogin = () => { const id = $('nm').value.trim(); if (!id) return; $('msg').textContent = '접속 중...'; connect(id, $('pw').value, false); };
const doNew = () => {
  const id = $('nid').value.trim(); if (!id) return;
  if ($('npw').value !== $('npw2').value) { $('msg').textContent = (UI.msg && UI.msg(0, 1, 10)) || ''; return; }
  $('msg').textContent = '접속 중...'; connect(id, $('npw').value, true);
};
$('tbLogin').onclick = () => showDlg('dlgLogin');
$('tbNew').onclick = () => showDlg('dlgNew');
$('tbHelp').onclick = () => UI.help(0);                       // 로그인 도움말 (Message 1/0)
// 프롤로그: 누를 때마다 다음 장면 (상태 1~6 → scene1~6 과 글 0/0/6·0xc6~0xca, 7 이면 닫음. Main.dll 0x1001f07e)
let prolog = 0;
function prologStep() {
  prolog++;
  if (prolog > 6) { prolog = 0; $('prPic').style.display = $('prTxt').style.display = 'none'; return; }
  const TXT = [6, 0xc6, 0xc7, 0xc8, 0xc9, 0xca];
  $('prPic').style.background = `url(assets/int/${445 + prolog}.png)`; $('prPic').style.display = 'block';
  $('prTxt').textContent = (UI.msg && UI.msg(0, 0, TXT[prolog - 1])) || ''; $('prTxt').style.display = 'block';
}
$('tbProlog').onclick = () => { showDlg(null); if (!prolog) prologStep(); };
$('prPic').onclick = $('prTxt').onclick = prologStep;
// 크레딧: 그릴 때마다 두 셈 (+0x796e1 0~42, +0x796e2 0~95) 을 하나씩 올린다. 21~24 면 CR-01-BU, 27~41 이면 CR-02-BU,
//   둘째 셈이 31~39·62~94 면 CR-04-BU. 누르면 닫힌다 (0x10012979). 화면은 20ms 마다 그린다 (주 루프 0x10004b77: 1ms 클럭 × 0x14)
let credit = null; const CREDIT_MS = 20;
$('tbCredit').onclick = () => {
  showDlg(null); prolog = 0; $('prPic').style.display = $('prTxt').style.display = 'none';
  let c1 = 0, c2 = 0; $('crScr').style.display = 'block';
  credit = setInterval(() => {
    const a = $('crA');
    if (c1 > 20 && c1 < 25) { a.style.background = 'url(assets/int/616.png)'; a.style.display = 'block'; }
    else if (c1 > 26 && c1 < 42) { a.style.background = 'url(assets/int/617.png)'; a.style.display = 'block'; } else a.style.display = 'none';
    c1 = c1 === 42 ? 0 : c1 + 1;
    $('crB').style.display = (c2 > 30 && c2 < 40) || (c2 > 61 && c2 < 95) ? 'block' : 'none';
    c2 = c2 === 95 ? 0 : c2 + 1;
  }, CREDIT_MS);
};
$('crScr').onclick = () => { clearInterval(credit); credit = null; $('crScr').style.display = 'none'; };
$('tbExit').onclick = () => { showDlg(null); $('msg').textContent = ''; };
$('lgOk').onclick = doLogin; $('lgCa').onclick = () => showDlg(null);
$('nwOk').onclick = doNew; $('nwCa').onclick = () => showDlg(null);
for (const id of ['nm', 'pw']) $(id).addEventListener('keydown', e => { if (e.key === 'Enter') doLogin(); if (e.key === 'Escape') showDlg(null); });
for (const id of ['nid', 'npw', 'npw2']) $(id).addEventListener('keydown', e => { if (e.key === 'Enter') doNew(); if (e.key === 'Escape') showDlg(null); });
$('sbStart').onclick = startGame;
$('sbAdd').onclick = () => { mkSlot = slotList.findIndex(c => !c); if (mkSlot < 0) { $('msg').textContent = (UI.msg && UI.msg(0, 1, 3)) || ''; return; } $('cn').value = ''; mkHair = mkCloth = -1; scr('scrCreate'); pickClass(mkChr); $('cn').focus(); };
$('sbDel').onclick = () => {
  const c = slotList[selSlot]; if (!c) return;
  // 원작은 가입 때 넣은 생년월일을 받는다 (Message 0/0/51). 우리 계정에는 생년월일이 없어 비밀번호를 받는다 (0/0/10)
  const slot = selSlot; UI.msgBox(UI.M0(10) + '\n' + c.name, ['ok', 'cancel'], (y, pw) => { if (y && pw) send({ t: 'delchar', slot, pw }); }, true); $('msgin').type = 'password';
};
// 정보 고치기: 원작은 회원 정보 웹 쪽을 열었다. 우리 쪽은 비밀번호 바꾸기 (지금 비밀번호 → 새 비밀번호 두 번)
$('sbInfo').onclick = () => {
  const pwBox = (t, cb) => { UI.msgBox(t, ['ok', 'cancel'], (y, v) => { if (y && v) cb(v); }, true); $('msgin').type = 'password'; };
  pwBox('지금 비밀번호', old => pwBox('새 비밀번호', pw => pwBox('새 비밀번호 한 번 더', pw2 => {
    if (pw !== pw2) { $('msg').textContent = (UI.msg && UI.msg(0, 1, 10)) || ''; return; }
    send({ t: 'chpw', old, pw });
  })));
};
$('sbOut').onclick = () => { if (ws) { ws.onclose = null; ws.close(); } scr('scrTitle'); showDlg(null); $('msg').textContent = ''; };
$('mkok').onclick = () => {
  if (mkHair < 0 || mkCloth < 0) { $('msg').textContent = (UI.msg && UI.msg(0, 0, 0x56)) || ''; return; }   // 0/0/0x56 머리 색깔과 옷 색깔을 정해주십시오
  const chr = mkChr, beginner = (document.querySelector('input[name=beginner]:checked') || {}).value === '1'; send({ t: 'newchar', slot: mkSlot, name: $('cn').value.trim(), chr, beginner, hair: mkHair, cloth: mkCloth });
};
$('mkno').onclick = () => scr('scrSelect');
$('cn').addEventListener('keydown', e => { if (e.key === 'Enter') $('mkok').onclick(); });
// 800×600 접속 화면을 창에 맞춰 키운다
const fitLogin = () => { const k = Math.min(innerWidth / 800, innerHeight / 600); $('ls').style.transform = `scale(${k})`; };
addEventListener('resize', fitLogin); fitLogin();
requestAnimationFrame(frame);
