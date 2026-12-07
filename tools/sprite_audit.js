// 그림 점검: 모든 겹 그림의 빠진 겹·튀는 장면, 직업별 무기 동작, 기술 시전 동작·탄, 몬스터 동작을 확인한다.  node tools/sprite_audit.js
// 빠진 겹 = 원작 자료의 그림 번호 -1(빈 칸) 또는 네모가 그림 밖인 겹 (둘 다 원작도 그리지 않는다)
process.chdir(require('path').join(__dirname, '..'));
const fs = require('fs');
const { spriteOf } = require('../server/sprites');
const skills = require('../data/skills.json'), mops = require('../data/mops.json');
const L = no => { try { return JSON.parse(fs.readFileSync(`assets/chr/${no}L.json`)); } catch (e) { return null; } };
const bulOk = no => fs.existsSync(`assets/bul/${no}.json`);
const ACT_SET = { 0: [0, 1, 2, 3, 4, 5, 6], 1: [7, 8, 9, 10, 11, 12, 13], 2: [14, 15, 16, 16, 18, 19, 20], 3: [21, 22, 23, 23, 25, 26, 27], 4: [28, 29, 30, 31, 32, 33, 34], 5: [35, 36, 37, 38, 39, 40, 41], 6: [0, 1, 44, 44, 4, 5, 6], 7: [0xac, 0xaa, 0xa7, 0xa7, 0xa9, 0xa8, 0xab] };
const issues = [];
// 1) 모든 그림 묶음: 동작에 쓰는 항목의 겹 그림이 빠졌는지, 장면 크기가 튀는지
const sizeOf = (d, ent) => { let x1 = 1e9, y1 = 1e9, x2 = -1e9, y2 = -1e9; for (const [rt, z, dx, dy, ids] of d.ents[ent] || []) for (const id of ids) { const r = d.imgs[id]; if (!r) continue; x1 = Math.min(x1, dx + r[5]); y1 = Math.min(y1, dy + r[6]); x2 = Math.max(x2, dx + r[5] + r[3]); y2 = Math.max(y2, dy + r[6] + r[4]); } return x2 > x1 ? [x2 - x1, y2 - y1] : null; };
const chrs = fs.readdirSync('assets/chr').map(f => /^(\d+)L\.json$/.exec(f)).filter(Boolean).map(m => +m[1]).sort((a, b) => a - b);
const summary = {};
for (const no of chrs) {
  const d = L(no); let miss = 0, empty = 0, big = 0; const hs = [];
  for (const a in d.anims) for (const dir in d.anims[a]) for (const ent of d.anims[a][dir]) {
    const ls = d.ents[ent]; if (!ls || !ls.length) { empty++; continue; }
    for (const [rt, z, dx, dy, ids] of ls) if (ids.some(i => i < 0)) miss++;
    const s = sizeOf(d, ent); if (s) hs.push(s[1]);
  }
  hs.sort((a, b) => a - b); const med = hs[hs.length >> 1] || 0;
  for (const a in d.anims) for (const dir in d.anims[a]) for (const ent of d.anims[a][dir]) { const s = sizeOf(d, ent); if (s && med && s[1] > med * 3 && s[1] > 250) big++; }
  summary[no] = { acts: Object.keys(d.anims).length, miss, empty, big, med };
  if (miss || big) issues.push(`chr ${no}: 빠진 겹 ${miss}, 큰 장면 ${big} (가운데 높이 ${med})`);
}
// 2) 주인공 직업 0~8: 무기 갈래마다 기본 동작
for (let c = 0; c <= 8; c++) {
  const d = L(c); if (!d) { issues.push(`직업 ${c} 그림 없음`); continue; }
  for (const w in ACT_SET) { const miss = ACT_SET[w].filter((n, i) => i !== 5 && !d.anims[n]); if (miss.length) issues.push(`직업 ${c} 무기 갈래 ${w}: 동작 ${miss.join(',')} 없음 (무기 없는 동작으로 대신)`); }
  if (!d.anims[57]) issues.push(`직업 ${c}: 죽는 동작 57 없음`);
}
// 3) 기술: 시전 동작(g)·탄(e)
for (const [k, s] of Object.entries(skills)) {
  if (s.a === 2) { const no = spriteOf(s.j), d = L(no); if (!d) { issues.push(`몬스터 기술 ${k}: 모습 ${s.j} 그림 없음`); continue; } if (s.g && !d.anims[s.g]) issues.push(`몬스터 기술 ${k} (모습 ${s.j}, chr ${no}): 동작 ${s.g} 없음`); }
  else { const d = L(s.j); if (s.g && d && !d.anims[s.g]) issues.push(`기술 ${k} (직업 ${s.j}): 동작 ${s.g} 없음`); }
  if (s.e && !bulOk(s.e)) issues.push(`기술 ${k}: 탄 ${s.e} 그림 없음`);
}
// 4) 몬스터: 모든 종류의 서기·걷기·공격·죽기, 그리고 MopInfo 의 탄 번호
const imgs = new Map(); for (const [k, v] of Object.entries(mops)) { if (!imgs.has(v.img)) imgs.set(v.img, []); imgs.get(v.img).push(k); }
for (const [img, kinds] of imgs) {
  const no = spriteOf(img), d = L(no); if (!d) { issues.push(`몬스터 모습 ${img} (종류 ${kinds.slice(0, 3).join(',')}…): 그림 없음`); continue; }
  const need = { 서기: 6, 걷기: 0, 공격: 2, 죽기: 57 }; const miss = Object.entries(need).filter(([n, a]) => !d.anims[a]).map(([n]) => n);
  if (miss.length) issues.push(`몬스터 모습 ${img} (chr ${no}): ${miss.join('·')} 동작 없음`);
  for (const k of kinds) { const v = mops[k]; for (const b of [v.bullet, v.bullet2]) if (b && !bulOk(b)) issues.push(`몬스터 종류 ${k}: 탄 ${b} 그림 없음`); }
}
console.log('그림 묶음', chrs.length, '몬스터 모습', imgs.size, '기술', Object.keys(skills).length);
console.log(issues.length ? issues.join('\n') : '문제 없음');
