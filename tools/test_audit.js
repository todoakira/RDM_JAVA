// 브라우저 시험: 서버를 PORT=3918 로 띄운 뒤  node tools/test_audit.js
// 1) 나가기 (ProcessAskLeaveMap 0x7c): 들어온 지 5초 안이면 0x8f, 그 뒤면 받아 준다
// 2) 모습 0x3e 몬스터(폭파병)의 일반 공격은 노린 사람 둘레 4 칸 사람을 모두 친다 (AttackRange 0x47f920)
// 3) 초보존(맵 68 이벤트 0x12·0x13) 에서 레벨 3 이상은 경험치를 얻지 못한다 (DoExperimentUp 0x438ede)
// 4) 60초 넘게 아무 패킷이 없으면 둘레에 쉬는 상태(동작 0x31)로 보인다 (OnTimer 0x43e001)
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
let seq = 0;
async function newChar(b, tag) {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:3918/'); await p.waitForTimeout(800);
  const id = tag + (Date.now() % 100000) + (seq++);
  await p.click('#tbNew'); await p.fill('#nid', id); await p.fill('#npw', 'test1234'); await p.fill('#npw2', 'test1234'); await p.click('#nwOk');
  await p.waitForFunction(() => document.getElementById('scrSelect').style.display === 'block'); await p.waitForTimeout(500);
  await p.click('#sbAdd'); await p.fill('#cn', tag + (Date.now() % 10000) + seq);
  await p.evaluate(() => { const c = document.getElementById('pkHair'), d = document.getElementById('pkCloth'); [c, d].forEach(e => { const r = e.getBoundingClientRect(); e.dispatchEvent(new MouseEvent('click', { clientX: r.x + 5, clientY: r.y + 5, bubbles: true })); e.dispatchEvent(new MouseEvent('mousedown', { clientX: r.x + 5, clientY: r.y + 5, bubbles: true })); }); });
  await p.click('#mkok'); await p.waitForTimeout(1500);
  await p.evaluate(() => document.querySelector('#slots .slot').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  await p.waitForFunction(() => document.getElementById('menubar').style.display === 'block'); await p.waitForTimeout(1000);
  await p.evaluate(() => { window.__log = []; const lg = (k, m) => window.__log.push([k, performance.now() | 0, JSON.stringify(m).slice(0, 160)]);
    for (const k of ['sys', 'atk', 'leave', 'idle', 'exp']) { const o = handlers[k]; handlers[k] = m => { lg(k, m); if (k !== 'leave') return o && o(m); }; } });
  return { p, errs };
}
const chat = (p, t) => p.evaluate(x => send({ t: 'chat', text: x }), t);
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const A = await newChar(b, 'a'), B = await newChar(b, 'b'); const p = A.p, q = B.p;
  const on = n => !process.env.ONLY || process.env.ONLY.split(',').includes(String(n));
  if (on(1)) {
  // 1) 나가기
  await chat(p, '/맵 22'); await p.waitForTimeout(1000);
  await p.evaluate(() => UI.menu('quit')); await p.waitForTimeout(800);
  const l1 = await p.evaluate(() => window.__log.filter(x => x[0] === 'sys' || x[0] === 'leave').map(x => x[2]));
  await p.waitForTimeout(5000); await p.evaluate(() => { window.__log = []; UI.menu('quit'); }); await p.waitForTimeout(800);
  const l2 = await p.evaluate(() => window.__log.filter(x => x[0] === 'sys' || x[0] === 'leave').map(x => x[2]));
  console.log('1) 들어온 직후 나가기:', l1.join(' '), '| 6초 뒤:', l2.join(' '));
  }
  if (on(2)) {
  // 2) 폭파병: 둘을 같은 자리 옆에 세운다
  await chat(p, '/레벨 200'); await chat(q, '/레벨 200'); await p.waitForTimeout(500);
  await chat(p, '/맵 71'); await chat(q, '/맵 71'); await p.waitForTimeout(2500);
  let mob = null;
  for (let tries = 0; tries < 30 && !mob; tries++) {
    mob = await p.evaluate(() => { for (const e of ents.values()) if (e.mob && e.name === '폭파병' && !e.deadAt) return { id: e.id, x: e.x, y: e.y }; return null; });
    if (!mob) { const x = 20 + Math.floor(Math.random() * 160), y = 20 + Math.floor(Math.random() * 160); await chat(p, `/맵 71 ${x} ${y}`); await p.waitForTimeout(1200); }
  }
  if (!mob) console.log('2) 폭파병을 못 봄');
  else {
    await chat(p, `/맵 71 ${mob.x + 1} ${mob.y}`); await chat(q, `/맵 71 ${mob.x + 1} ${mob.y + 1}`); await p.waitForTimeout(1500);
    await p.evaluate(() => { window.__log = []; }); await q.evaluate(() => { window.__log = []; });
    await p.waitForTimeout(15000);
    const ha = await p.evaluate(id => window.__log.filter(x => x[0] === 'atk' && JSON.parse(x[2]).id === id), mob.id);
    const pa = await p.evaluate(() => [myId, (() => { const e = ents.get(myId); return [e.x, e.y]; })()]), qa = await q.evaluate(() => [myId, (() => { const e = ents.get(myId); return [e.x, e.y]; })()]);
    const tids = ha.map(x => JSON.parse(x[2]).tid);
    console.log('2) 폭파병', mob, '나', pa, '동료', qa, '그 몬스터 공격 소식', ha.length, '개, 맞은 쪽:', JSON.stringify(tids));
    // 같은 공격에서 둘 다 맞았는지: 같은 시각(30ms 안)에 두 대상
    const times = ha.map(x => x[1]); let both = 0;
    for (let i = 0; i + 1 < ha.length; i++) if (times[i + 1] - times[i] < 30 && tids[i] !== tids[i + 1] && tids[i] && tids[i + 1]) both++;
    console.log('   한 번에 둘 다 맞은 횟수', both);
  }
  }
  if (on(3)) {
  // 3) 초보존 경험치: 레벨 2 는 얻고, 레벨 3 은 0 (몬스터를 하나 잡을 때까지 친다)
  const hunt = async lv => {
    await chat(p, '/레벨 ' + lv); await chat(p, '/맵 68 22 40'); await p.waitForTimeout(2000);
    if (await p.evaluate(() => iAmDead)) { await p.evaluate(() => send({ t: 'restart' })); await p.waitForTimeout(2500); await chat(p, '/맵 68 22 40'); await p.waitForTimeout(2000); }
    await p.evaluate(() => { window.__log = []; send({ t: 'cure' }); });
    let killed = false, tgt = 0;
    for (let k = 0; k < 120 && !killed; k++) {
      const st = await p.evaluate(t => { const me = ents.get(myId), e = t && ents.get(t); if (e && e.deadAt) return { killed: true }; let best = null; for (const x of ents.values()) if (x.mob && !x.deadAt && (!best || Math.hypot(x.x - me.x, x.y - me.y) < Math.hypot(best.x - me.x, best.y - me.y))) best = x; return { id: best && best.id }; }, tgt);
      if (st.killed) { killed = true; break; }
      if (st.id && st.id !== tgt) tgt = st.id;
      if (tgt) await p.evaluate(id => send({ t: 'attack', id, run: 0 }), tgt);
      await p.waitForTimeout(400);
    }
    await p.waitForTimeout(500);
    return p.evaluate(k => [stat.level, stat.exp, k, window.__log.filter(x => x[0] === 'exp').map(x => x[2]).join(' ')], killed);
  };
  const r2 = await hunt(2); console.log('3) 레벨 2 → 레벨·경험치·잡음·exp 소식', JSON.stringify(r2));
  const r3 = await hunt(3); console.log('   레벨 3 → 레벨·경험치·잡음·exp 소식', JSON.stringify(r3));
  }
  if (on(4)) {
  // 4) 쉬기: q 는 가만히, p 가 본다
  for (const x of [p, q]) if (await x.evaluate(() => iAmDead)) { await x.evaluate(() => send({ t: 'restart' })); await x.waitForTimeout(2500); }
  await chat(q, '/맵 22 9 12'); await chat(p, '/맵 22 10 12'); await p.waitForTimeout(2000);
  const pid = await p.evaluate(() => myId);
  const qid = await q.evaluate(() => myId);
  console.log('4) 62초 기다림...');
  const t0 = Date.now(); while (Date.now() - t0 < 62000) { await p.evaluate(() => 0); await p.waitForTimeout(5000); }
  const idle = await p.evaluate(id => { const e = ents.get(id); return e && e.idle; }, qid);
  const pIdle = await q.evaluate(id => { const e = ents.get(id); return e && e.idle; }, pid);
  await p.screenshot({ path: '/home/claude/idle.png' });
  console.log('   p 가 본 q 의 쉬는 상태', idle, '/ p 도 패킷이 없었으니 q 가 본 p', pIdle);
  await chat(q, '/맵 22 9 13'); await p.waitForTimeout(1500);
  console.log('   q 가 움직인 뒤', await p.evaluate(id => ents.get(id).idle, qid));
  }
  console.log('errors', A.errs, B.errs); await b.close();
})();
