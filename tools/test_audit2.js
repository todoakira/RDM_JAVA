// 브라우저 시험 2: 서버를 PORT=3918 로 띄운 뒤  ONLY=1,2,... node tools/test_audit2.js
// 1) 몬스터 범위 기술 종류 73 (비하드의 215): 지금 체력의 60% 를 깎는다 (UseSkillRange 0x481ac2 → DecreaseHP 넷째 인자 60)
// 2) 같은 맵으로 맵 바꾸기는 다시 들어오지 않는다: 들어온 시간이 그대로라 바로 나가기가 되고, 2초 동안 준비 안 됨 (SendChangeMapPacket 0x43f362)
// 3) 접속 끊기: 죽은 채로 끊으면 병원에서 살아 있고, 맵 0x29 에서 끊으면 맵 0x15 기본 자리 (소멸자 0x40b270)
// 4) 불러오기 답도 출입 레벨을 본다 (ProcessResponseRecall → SendChangeMapPacket 셋째 인자 1)
// 5) 아지트 관리소장(모습 0x56)은 그 아지트 주인 군단원의 회복 기술로 고쳐진다 (UseSkill 0x45f46d → UseSkillMopCure)
// 6) 이벤트 0x12 칸에서는 사지 못한다 (ProcessUserBuyItem 0x4295cf) — 운영 상점으로 시험
// 7) 맵 PK 설정 2(결투장)면 싸움터 칸과 아닌 칸 사이에도 건네기가 된다 (GiveItemTo 0x4632c4)
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
let seq = 0;
const hook = async p => p.evaluate(() => { window.__log = []; const lg = (k, m) => window.__log.push([k, performance.now() | 0, JSON.stringify(m).slice(0, 200)]);
  for (const k of ['sys', 'atk', 'leave', 'hp', 'cast', 'askrecall', 'inv', 'shop', 'stat']) { const o = handlers[k]; handlers[k] = m => { lg(k, m); if (k !== 'leave') return o && o(m); }; } });
async function enterGame(p) {
  await p.evaluate(() => document.querySelector('#slots .slot').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  await p.waitForFunction(() => document.getElementById('menubar').style.display === 'block'); await p.waitForTimeout(1000); await hook(p);
}
async function newChar(b, tag, chr = 0) {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:3918/'); await p.waitForTimeout(800);
  const id = tag + (Date.now() % 100000) + (seq++);
  await p.click('#tbNew'); await p.fill('#nid', id); await p.fill('#npw', 'test1234'); await p.fill('#npw2', 'test1234'); await p.click('#nwOk');
  await p.waitForFunction(() => document.getElementById('scrSelect').style.display === 'block'); await p.waitForTimeout(500);
  await p.click('#sbAdd'); await p.fill('#cn', tag + (Date.now() % 10000) + seq);
  await p.evaluate(() => { const c = document.getElementById('pkHair'), d = document.getElementById('pkCloth'); [c, d].forEach(e => { const r = e.getBoundingClientRect(); e.dispatchEvent(new MouseEvent('click', { clientX: r.x + 5, clientY: r.y + 5, bubbles: true })); e.dispatchEvent(new MouseEvent('mousedown', { clientX: r.x + 5, clientY: r.y + 5, bubbles: true })); }); });
  await p.evaluate(c => { mkChr = c; }, chr);
  await p.click('#mkok'); await p.waitForTimeout(1500);
  await enterGame(p);
  return { p, errs, acct: id };
}
async function login(b, acct) {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:3918/'); await p.waitForTimeout(800);
  await p.click('#tbLogin'); await p.waitForTimeout(300);
  await p.fill('#nm', acct); await p.fill('#pw', 'test1234'); await p.click('#lgOk');
  await p.waitForFunction(() => document.getElementById('scrSelect').style.display === 'block'); await p.waitForTimeout(800);
  await enterGame(p); return { p, errs };
}
const chat = (p, t) => p.evaluate(x => send({ t: 'chat', text: x }), t);
const me = p => p.evaluate(() => { const e = ents.get(myId); return { id: myId, x: e.x, y: e.y, hp: stat.hp, maxHp: stat.maxHp, mp: stat.mp, map: typeof mapId !== 'undefined' ? mapId : null, dead: iAmDead }; });
const bonus = async (p, stat, n) => { for (let i = 0; i < n; i++) { await p.evaluate(s => send({ t: 'bonus', stat: s }), stat); await p.waitForTimeout(70); } };
const on = n => !process.env.ONLY || process.env.ONLY.split(',').includes(String(n));
if (require.main !== module) { module.exports = { newChar, login, chat, me, bonus }; return; }
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const allErr = [];
  if (on(1)) {
    const A = await newChar(b, 'k'); allErr.push(A.errs); const p = A.p;
    await chat(p, '/맵 22'); await chat(p, '/레벨 600'); await p.waitForTimeout(1500); await bonus(p, 'pow', 200);   await p.waitForTimeout(500);   // 초보존 0x12 칸에서는 점수를 못 쓴다
    await chat(p, '/맵 179 9 86'); await p.waitForTimeout(2000);
    await p.evaluate(() => { window.__log = []; window.__hp = []; const o = handlers.stat; handlers.stat = m => { window.__hp.push([performance.now() | 0, m.hp]); return o(m); }; });
    const t0 = Date.now(); let n73 = 0;
    while (Date.now() - t0 < 200000 && n73 < 2) {
      await p.evaluate(() => send({ t: 'cure' })); await p.waitForTimeout(1500);
      if (await p.evaluate(() => iAmDead)) { await p.evaluate(() => send({ t: 'restart' })); await p.waitForTimeout(2500); await chat(p, '/맵 179 9 86'); await p.waitForTimeout(2000); }
      n73 = await p.evaluate(() => window.__log.filter(x => x[0] === 'atk' && JSON.parse(x[2]).sk === 215 && JSON.parse(x[2]).tid === myId).length);
    }
    const r = await p.evaluate(() => {
      const out = [];
      for (const x of window.__log) { if (x[0] !== 'atk') continue; const m = JSON.parse(x[2]); if (m.sk !== 215 || m.tid !== myId) continue;
        out.push({ before: m.hp + m.dmg, after: m.hp, dmg: m.dmg }); }   // 맞기 전 체력 = 남은 체력 + 피해
      return out;
    });
    console.log('   비하드', JSON.stringify(await p.evaluate(() => [...ents.values()].filter(e => e.mob && e.name === '비하드').map(e => [e.id, e.x, e.y, e.hp]))), '나', JSON.stringify(await me(p)),
      '기술 소식', JSON.stringify(await p.evaluate(() => window.__log.filter(x => (x[0] === 'cast' || x[0] === 'atk') && JSON.parse(x[2]).sk).map(x => JSON.parse(x[2]).sk).slice(0, 20))));
    const ok = r.length && r.every(o => o.dmg === Math.floor(o.before / 100) * 60);
    console.log('1) 기술 215(종류 73) 맞은 것', JSON.stringify(r), ok ? '→ 모두 지금 체력의 60%' : '→ 다름');
    await p.close();
  }
  if (on(2)) {
    const A = await newChar(b, 's'); allErr.push(A.errs); const p = A.p;
    await chat(p, '/맵 22 8 14'); await p.waitForTimeout(6000);
    await p.evaluate(() => { window.__log = []; }); await chat(p, '/맵 22 12 16'); await p.waitForTimeout(300);
    const pos = await me(p);
    await p.evaluate(() => UI.menu('quit')); await p.waitForTimeout(600);
    const l = await p.evaluate(() => window.__log.filter(x => x[0] === 'sys' || x[0] === 'leave').map(x => x[2]));
    console.log('2) 같은 맵 옮긴 자리', pos.x, pos.y, '바로 나가기 →', l.join(' ') || '없음');
    await p.close();
  }
  if (on(3)) {
    // 죽은 채로 끊기: 맵 71 에서 독으로 죽는다 (새 캐릭터는 기력이 0 이라 체력이 차지 않는다)
    const A = await newChar(b, 'd'); allErr.push(A.errs);
    await chat(A.p, '/맵 71 100 100'); await A.p.waitForTimeout(1500); await chat(A.p, '/효과 27 200');
    const t0 = Date.now(); while (Date.now() - t0 < 70000 && !(await A.p.evaluate(() => iAmDead))) await A.p.waitForTimeout(1000);
    const dead = await A.p.evaluate(() => iAmDead);
    await A.p.close(); await new Promise(r => setTimeout(r, 1500));
    const B = await login(b, A.acct); allErr.push(B.errs);
    const s1 = await B.p.evaluate(() => ({ map: map && map.id, hp: stat.hp, maxHp: stat.maxHp, dead: iAmDead, pos: (() => { const e = ents.get(myId); return [e.x, e.y]; })() }));
    console.log('3) 맵 71 에서 죽음', dead, '→ 다시 들어옴', JSON.stringify(s1));
    await chat(B.p, '/맵 41'); await B.p.waitForTimeout(2000);
    const at41 = await B.p.evaluate(() => map && map.id);
    await B.p.close(); await new Promise(r => setTimeout(r, 1500));
    const C = await login(b, A.acct); allErr.push(C.errs);
    const s2 = await C.p.evaluate(() => ({ map: map && map.id, pos: (() => { const e = ents.get(myId); return [e.x, e.y]; })() }));
    console.log('   맵', at41, '에서 끊음 → 다시 들어옴', JSON.stringify(s2));
    await C.p.close();
  }
  if (on(4)) {
    const A = await newChar(b, 'r', 1); const T = await newChar(b, 't'); allErr.push(A.errs, T.errs);
    const p = A.p, q = T.p;
    await chat(p, '/맵 22'); await chat(p, '/레벨 200'); await chat(p, '/명성 200'); await p.waitForTimeout(1500);
    const spiNeed = 750; let spi = await p.evaluate(() => stat.spi);
    while (spi < spiNeed) { await bonus(p, 'spi', 10); spi = await p.evaluate(() => stat.spi); }
    console.log('   시전자 직업·레벨·명성·정신력·기술', JSON.stringify(await p.evaluate(() => [stat.chr, stat.level, stat.fame, stat.spi, stat.skills])));
    await chat(p, '/맵 35'); await chat(q, '/맵 22'); await p.waitForTimeout(6500);
    const qname = await q.evaluate(() => ents.get(myId).name);
    const ask = async () => {
      await q.evaluate(() => { window.__log = []; }); await p.evaluate(() => { window.__log = []; });
      await p.evaluate(() => send({ t: 'cure' })); await p.waitForTimeout(500);   // 마력을 채운다
      await p.evaluate(n => send({ t: 'mvskill', kind: 23, text: n }), qname); await p.waitForTimeout(1200);
      const asked = await q.evaluate(() => window.__log.some(x => x[0] === 'askrecall'));
      if (asked) { await q.evaluate(() => send({ t: 'recall', yes: 1 })); await q.waitForTimeout(2000); }
      return [asked, await q.evaluate(() => map && map.id), await q.evaluate(() => window.__log.filter(x => x[0] === 'sys').map(x => x[2]).join(' '))];
    };
    console.log('4) 레벨 1 을 맵 35([MapLevel] 100~500) 로 불러오기 → 물음·맵·글', JSON.stringify(await ask()));
    await chat(q, '/레벨 150'); await q.waitForTimeout(6000);
    console.log('   레벨 150 이 되어 다시 → 물음·맵·글', JSON.stringify(await ask()));
    await p.close(); await q.close();
  }
  if (on(5)) {
    const A = await newChar(b, 'g'); allErr.push(A.errs); const p = A.p;
    await chat(p, '/맵 22'); await chat(p, '/레벨 1000'); await p.waitForTimeout(1500); await bonus(p, 'dex', 600); await bonus(p, 'pow', 100); await p.waitForTimeout(300); await chat(p, '/아지트 21'); await chat(p, '/맵 110'); await p.waitForTimeout(2500);
    await chat(p, '/권한 32'); await chat(p, '/맵 110 13 18'); await p.waitForTimeout(2500);
    await chat(p, '`몹 나오기'); await p.waitForTimeout(2500);   // 아지트 맵은 몬스터가 꺼진 채 시작한다 (DefaultMopRegenOff) → 운영자 SetMopRegen
    const mob = await p.evaluate(() => { for (const e of ents.values()) if (e.mob && e.name === '관리소장') return { id: e.id, x: e.x, y: e.y, hp: e.hp, maxHp: e.maxHp }; return null; });
    if (!mob) console.log('   보이는 몬스터', JSON.stringify(await p.evaluate(() => [...ents.values()].filter(e => e.mob).map(e => [e.name, e.x, e.y]).slice(0, 10))), JSON.stringify(await me(p)));
    if (!mob) console.log('5) 관리소장을 못 봄');
    else {
      await chat(p, `/맵 110 ${mob.x + 2} ${mob.y}`); await p.waitForTimeout(2500);
      // 조금 때려서 체력을 줄인다
      await p.evaluate(() => { window.__log = []; });
      for (let k = 0; k < 30; k++) { await p.evaluate(id => send({ t: 'attack', id, run: 0 }), mob.id); await p.waitForTimeout(400); if (k % 5 === 4) await p.evaluate(() => send({ t: 'cure' })); }
      await p.waitForTimeout(500);
      console.log('   때린 소식', JSON.stringify(await p.evaluate(id => window.__log.filter(x => x[0] === 'atk' && JSON.parse(x[2]).tid === id).slice(0, 3).map(x => x[2]), mob.id)), JSON.stringify(await me(p)));
      const h0 = await p.evaluate(id => ents.get(id).hp, mob.id), mp0 = await p.evaluate(() => stat.mp);
      await p.evaluate(id => send({ t: 'skill', sk: 3, id }), mob.id); await p.waitForTimeout(1500);
      const h1 = await p.evaluate(id => ents.get(id).hp, mob.id), mp1 = await p.evaluate(() => stat.mp);
      console.log('5) 주인 군단원이 관리소장 회복: 체력', h0, '→', h1, '/', mob.maxHp, '마력', mp0, '→', mp1);
      const B = await newChar(b, 'h'); allErr.push(B.errs); const q = B.p;
      await chat(q, '/레벨 60'); await chat(q, `/맵 110 ${mob.x + 2} ${mob.y + 1}`); await q.waitForTimeout(3000);
      for (let k = 0; k < 10; k++) { await q.evaluate(id => send({ t: 'attack', id, run: 0 }), mob.id); await q.waitForTimeout(400); }
      await q.waitForTimeout(500);
      const g0 = await q.evaluate(id => ents.get(id).hp, mob.id);
      await q.evaluate(id => send({ t: 'skill', sk: 3, id }), mob.id); await q.waitForTimeout(1500);
      const g1 = await q.evaluate(id => ents.get(id).hp, mob.id);
      console.log('   주인이 아닌 사람의 회복: 체력', g0, '→', g1);
      await q.close();
    }
    await p.close();
  }
  if (on(6)) {
    const A = await newChar(b, 'o'); allErr.push(A.errs); const p = A.p;
    await chat(p, '/권한 2048'); await chat(p, '/돈 100000'); await p.waitForTimeout(300);
    const buyAt = async where => {
      await chat(p, where); await p.waitForTimeout(2500);
      await p.evaluate(() => { window.__log = []; }); await chat(p, '`상점 운영 회복제'); await p.waitForTimeout(800);
      const cnt = () => p.evaluate(() => inv.items.filter(e => e.k === 4 && e.i === 1).reduce((a, e) => a + (e.n || 1), 0));   // 운영 상점은 값이 0 이라 돈은 그대로
      const c0 = await cnt();
      await p.evaluate(() => send({ t: 'buy', idx: 0, n: 1 })); await p.waitForTimeout(800);
      return [c0, await cnt()];
    };
    console.log('6) 맵 68 의 0x12 칸(6,45)에서 사기: 물약 4/1 개수', JSON.stringify(await buyAt('/맵 68 6 45')));
    console.log('   맵 22 에서 사기: 물약 4/1 개수', JSON.stringify(await buyAt('/맵 22 8 14')));
    await p.close();
  }
  if (on(7)) {
    const A = await newChar(b, 'x'), B = await newChar(b, 'y'); allErr.push(A.errs, B.errs); const p = A.p, q = B.p;
    await chat(p, '/권한 8'); await chat(p, '/돈 1000');
    await chat(p, '/맵 69 6 9'); await chat(q, '/맵 69 3 19'); await p.waitForTimeout(2500);
    const qn = await q.evaluate(() => ents.get(myId).name);
    const give = async () => { const m0 = await q.evaluate(() => inv.money); await p.evaluate(() => { window.__log = []; }); await p.evaluate(n => send({ t: 'give', name: n, what: 'money', n: 10 }), qn); await p.waitForTimeout(800);
      return [m0, await q.evaluate(() => inv.money), await p.evaluate(() => window.__log.filter(x => x[0] === 'sys').map(x => x[2]).join(' '))]; };
    console.log('7) 싸움터 칸 → 보통 칸 건네기 (맵 설정 없음):', JSON.stringify(await give()));
    await chat(p, '`공격 결투장'); await p.waitForTimeout(500);
    console.log('   맵 PK 설정 2 뒤:', JSON.stringify(await give()));
    await chat(p, '`공격 하게'); await p.waitForTimeout(300);
    await p.close(); await q.close();
  }
  if (on(8)) {
    // 8) 정당방위는 맵 서버 주기(10초)마다 10초씩 준다. 남은 시간이 주기 이하면 끝이므로 5분 정당방위는 290~300초 사이에 맵 주기에 맞춰 끝난다 (CLegalDefenseManager::OnTimer 0x4092e0)
    const A = await newChar(b, 'la'), B = await newChar(b, 'lb'); allErr.push(A.errs, B.errs); const p = A.p, q = B.p;
    // 맵 2 는 몬스터가 많아 금방 죽는다 → 체력을 올리고(초보존 밖에서 점수) 계속 고친다
    await chat(p, '/맵 22'); await chat(q, '/맵 22'); await chat(p, '/레벨 200'); await chat(q, '/레벨 200'); await p.waitForTimeout(1500);
    for (let i = 0; i < 150; i++) { await p.evaluate(() => send({ t: 'bonus', stat: 'pow' })); await q.evaluate(() => send({ t: 'bonus', stat: 'pow' })); await p.waitForTimeout(70); }
    await chat(p, '/맵 2 4 138'); await chat(q, '/맵 2 5 138'); await p.waitForTimeout(500);
    const keep = setInterval(() => { p.evaluate(() => send({ t: 'cure' })).catch(() => {}); q.evaluate(() => send({ t: 'cure' })).catch(() => {}); }, 1500);
    await p.waitForTimeout(2500);
    const qid = await q.evaluate(() => myId);
    await q.evaluate(() => { window.__log = []; });
    await p.evaluate(id => send({ t: 'attack', id, run: 0 }), qid); await p.waitForTimeout(800);
    const t0 = await q.evaluate(() => { const x = window.__log.find(x => x[0] === 'sys' && JSON.parse(x[2]).code === 0xcc); return x ? x[1] : null; });
    console.log('8) 정당방위 생김(0xcc)', t0 !== null);
    let t1 = null; const w0 = Date.now();
    while (t1 === null && Date.now() - w0 < 330000) { await q.waitForTimeout(2000); t1 = await q.evaluate(() => { const x = window.__log.find(x => x[0] === 'sys' && JSON.parse(x[2]).code === 0xcd); return x ? x[1] : null; }); }
    clearInterval(keep);
    console.log('   끝남(0xcd) 까지', t1 !== null && t0 !== null ? ((t1 - t0) / 1000).toFixed(1) + '초' : '없음', '/ 둘 다 살아 있음', !(await p.evaluate(() => iAmDead)) && !(await q.evaluate(() => iAmDead)));
    await p.close(); await q.close();
  }
  if (on(9)) {
    // 9) 우주선 맵(0x58~0x5c)에서 그룹이 없어지면, 매 30분의 처음 5분이고 시그너스에 가 본 적이 없으면 발사장(0x57)으로 (SendGroupMemberInfo 0x440680)
    const A = await newChar(b, 'sa'), B = await newChar(b, 'sb'); allErr.push(A.errs, B.errs); const p = A.p, q = B.p;
    await chat(p, '/맵 22'); await chat(q, '/맵 22'); await p.waitForTimeout(2000);
    await p.evaluate(() => send({ t: 'gcreate' })); await p.waitForTimeout(500);
    const qn = await q.evaluate(() => ents.get(myId).name), pn = await p.evaluate(() => ents.get(myId).name);
    await p.evaluate(n => send({ t: 'ginvite', name: n }), qn); await q.waitForTimeout(800);
    await q.evaluate(n => send({ t: 'gjoin', leader: n, ok: 1 }), pn); await q.waitForTimeout(800);
    await chat(p, '/맵 88'); await chat(q, '/맵 88'); await p.waitForTimeout(2500);
    const min = new Date().getMinutes();
    await p.evaluate(() => send({ t: 'gleave' })); await p.waitForTimeout(2500);   // 그룹장이 나가면 해산
    console.log('9) 지금', min, '분 (30 으로 나눈 나머지', min % 30, ') 해산 뒤 맵 →', await p.evaluate(() => map && map.id), await q.evaluate(() => map && map.id));
    await p.close(); await q.close();
  }
  console.log('errors', JSON.stringify(allErr)); await b.close();
})();
