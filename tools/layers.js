'use strict';
// 캐릭터 그림을 겹 그대로 내보낸다 (원작처럼 겹마다 섞는 방식·염색·무기 그림을 그릴 때 고르도록).
//   node tools/layers.js <Redmoon 클라이언트 폴더> [번호,...]
// 결과: assets/chr/<no>L.json { imgs:[[쪽,x,y,w,h,dx,dy]...], ents:[[[속성 rt, 섞기 z, [그림 번호...]]...]...], anims:{동작:{방향:[항목...]}} }
//       assets/chr/<no>_L<쪽>.png
// 원작 (ExStage CxFXPaint::Draw_CZV 0x10016b00): 겹은 속성 rt 를 갖고, 그릴 때 받은 (속성 → 그림 순번) 표와 (속성 → 효과) 표에서
//   rt 와 겹치는 첫 줄을 쓴다. 효과가 0xff 면 겹 자신의 섞기(z)를 쓴다. 그림이 여럿인 겹(무기, 속성 0x80)은 순번으로 고른다.
const fs = require('fs'), path = require('path');
const { findFile, parseLst, parseRmd, RleFile, encodePng } = require('./formats');
const src = process.argv[2];
const dataDir = src && findFile(src, 'DATAs'), rleDir = src && findFile(src, 'RLEs');
if (!dataDir || !rleDir) { console.error('사용법: node tools/layers.js <클라이언트 폴더> [번호,...]'); process.exit(1); }
const OUT = path.join(__dirname, '..', 'assets', 'chr');
const pad = n => String(n).padStart(5, '0');
const sub = (root, ...p) => { let d = root; for (const n of p) d = findFile(d, n) || path.join(d, n); return d; };
const PAGE = 2048;
const rleCache = new Map();
function rle(dir, name) {
  const f = findFile(dir, name); if (!f) return null;
  let r = rleCache.get(f); if (r) return r;
  r = new RleFile(f); rleCache.set(f, r); if (rleCache.size > 24) rleCache.delete(rleCache.keys().next().value);
  return r;
}
function one(no) {
  const df = findFile(sub(dataDir, 'Chr'), `Chr${pad(no)}.rmd`); if (!df) return false;
  let def; try { def = parseRmd(fs.readFileSync(df)); } catch (e) { return false; }
  const lstName = no <= 9 ? 'c' + String(no).padStart(2, '0') : 'etc';
  const lf = findFile(sub(rleDir, 'Chr'), lstName + '.lst'); if (!lf) return false;
  const lst = parseLst(fs.readFileSync(lf)), dir = findFile(sub(rleDir, 'Chr'), lstName);
  const imgs = [], idOf = new Map(), pages = [];
  let page = null, x = 0, y = 0, rowH = 0;
  const flush = () => { if (page) { fs.writeFileSync(path.join(OUT, `${no}_L${pages.length}.png`), encodePng(PAGE, Math.max(1, page.h), page.buf.subarray(0, Math.max(1, page.h) * PAGE * 4))); pages.push(page.h); page = null; } };
  const put = id => {
    if (idOf.has(id)) return idOf.get(id);
    const le = lst.get(id); let im = null;
    if (le) { const f = rle(dir, `${lstName}${pad(le.file)}.rle`); try { im = f && f.decode(le.index); } catch (e) { im = null; } }
    if (!im || im.w > PAGE || im.h > PAGE) { idOf.set(id, -1); return -1; }
    if (x + im.w + 1 > PAGE) { x = 0; y += rowH + 1; rowH = 0; }
    if (!page || y + im.h > PAGE) { flush(); page = { buf: Buffer.alloc(PAGE * PAGE * 4), h: 0 }; x = 0; y = 0; rowH = 0; }
    for (let yy = 0; yy < im.h; yy++) im.rgba.copy(page.buf, ((y + yy) * PAGE + x) * 4, yy * im.w * 4, (yy + 1) * im.w * 4);
    imgs.push([pages.length, x, y, im.w, im.h, im.ox, im.oy]);
    x += im.w + 1; rowH = Math.max(rowH, im.h); page.h = Math.max(page.h, y + im.h);
    idOf.set(id, imgs.length - 1); return imgs.length - 1;
  };
  const ents = def.ents.map(ls => ls.map(L => [L.rt, L.z, L.dx, L.dy, L.ids.map(put)]));
  flush();
  const anims = {};
  def.seqs.forEach((seq, i) => { if (seq.length) (anims[Math.floor(i / 10)] ||= {})[i % 10] = seq; });
  fs.writeFileSync(path.join(OUT, `${no}L.json`), JSON.stringify({ pages: pages.length, imgs, ents, anims }));
  return { pages: pages.length, imgs: imgs.length };
}
const list = process.argv[3] ? process.argv[3].split(',').map(Number)
  : fs.readdirSync(OUT).map(f => /^(\d+)\.json$/.exec(f)).filter(Boolean).map(m => +m[1]).sort((a, b) => a - b);
let n = 0;
for (const no of list) { const r = one(no); if (r) { n++; if (process.argv[3]) console.log(no, r); } }
console.log(`겹 그림 ${n}개`);
