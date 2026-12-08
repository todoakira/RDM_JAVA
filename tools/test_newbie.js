// 브라우저 시험: 서버를 PORT=3918 로 띄운 뒤  node tools/test_newbie.js
// 초보존(맵 68)에서 몬스터 떼 사이에 서 있어도 체력이 최대의 1/5 아래로 내려가지 않는지 (DecreaseHP 0x43928d, 이벤트 종류 0x12·0x13)
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
async function newChar(b) {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:3918/'); await p.waitForTimeout(800);
  const id = 'n' + Date.now() % 100000;
  await p.click('#tbNew'); await p.fill('#nid', id); await p.fill('#npw', 'test1234'); await p.fill('#npw2', 'test1234'); await p.click('#nwOk');
  await p.waitForFunction(() => document.getElementById('scrSelect').style.display === 'block'); await p.waitForTimeout(500);
  await p.click('#sbAdd'); await p.fill('#cn', '초' + Date.now() % 100000);
  await p.evaluate(() => { const c = document.getElementById('pkHair'), d = document.getElementById('pkCloth'); [c, d].forEach(e => { const r = e.getBoundingClientRect(); e.dispatchEvent(new MouseEvent('click', { clientX: r.x + 5, clientY: r.y + 5, bubbles: true })); e.dispatchEvent(new MouseEvent('mousedown', { clientX: r.x + 5, clientY: r.y + 5, bubbles: true })); }); });
  await p.click('#mkok'); await p.waitForTimeout(1500);
  await p.evaluate(() => document.querySelector('#slots .slot').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  await p.waitForFunction(() => document.getElementById('menubar').style.display === 'block'); await p.waitForTimeout(1000);
  return { p, errs };
}
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const { p, errs } = await newChar(b);
  await p.addInitScript(() => {});
  await p.evaluate(() => { window.__hits = 0; const o = handlers.atk; handlers.atk = m => { if (m.tid === myId && m.dmg > 0) window.__hits++; return o(m); }; });
  await p.evaluate(() => send({ t: 'chat', text: '/맵 68 22 40' })); await p.waitForTimeout(2000);
  let lo = 1e9; const t = Date.now();
  while (Date.now() - t < 30000) { const s = await p.evaluate(() => [stat.hp, stat.maxHp, iAmDead]); lo = Math.min(lo, s[0]); if (s[2]) { console.log('죽음'); break; } await p.waitForTimeout(250); }
  const s = await p.evaluate(() => [stat.hp, stat.maxHp, iAmDead, window.__hits]);
  console.log('30초 뒤 체력', s[0], '/', s[1], '가장 낮았던 체력', lo, '죽음', s[2], '맞은 횟수', s[3]);
  await p.screenshot({ path: '/home/claude/newbie.png' });
  // 같은 맵이라도 종류 0x12·0x13 이 아닌 칸(18,52 는 0x11)에서는 바닥 없이 깎여 죽을 수 있어야 한다
  await p.evaluate(() => send({ t: 'cure' })); await p.waitForTimeout(500);
  await p.evaluate(() => send({ t: 'chat', text: '/맵 68 18 52' })); await p.waitForTimeout(1500);
  const pos = await p.evaluate(() => { const e = ents.get(myId); return [e.x, e.y]; }); const h0 = await p.evaluate(() => [stat.hp, window.__hits]); let lo2 = 1e9, died = false; const t2 = Date.now();
  while (Date.now() - t2 < 60000) { const s = await p.evaluate(() => [stat.hp, iAmDead]); lo2 = Math.min(lo2, s[0]); if (s[1]) { died = true; break; } await p.waitForTimeout(250); }
  console.log('바깥 칸', pos, '옮긴 뒤 체력', h0[0], '가장 낮았던 체력', lo2, '죽음', died, '맞은 횟수', (await p.evaluate(() => window.__hits)) - h0[1]);
  // 독(효과 27, OnTimer 0x43e8e1 → DecreaseHPPoison): 초보존 칸(68 의 25,31, 몬스터도 쫓아온다)에서는 1/5 에서 멈춘다
  if (await p.evaluate(() => iAmDead)) { await p.waitForTimeout(1000); await p.evaluate(() => send({ t: 'restart' })); await p.waitForTimeout(2500); }
  const poison = async (q, mp, lim, cure) => {
    await q.evaluate(a => send({ t: 'chat', text: '/맵 ' + a }), mp); await q.waitForTimeout(1500);
    if (cure) { await q.evaluate(() => send({ t: 'cure' })); await q.waitForTimeout(800); }
    const h0 = await q.evaluate(() => [stat.hp, stat.maxHp, stat.sp, (() => { const e = ents.get(myId); return [e.x, e.y]; })()]);
    await q.evaluate(() => send({ t: 'chat', text: '/효과 27 200' })); await q.waitForTimeout(500);
    if (!(await q.evaluate(() => 27 in myFxEnd))) console.log('효과 27 이 안 걸림');
    let lo = 1e9, died = false; const t3 = Date.now();
    while (Date.now() - t3 < lim) { const s = await q.evaluate(() => [stat.hp, iAmDead]); lo = Math.min(lo, s[0]); if (s[1]) { died = true; break; } await q.waitForTimeout(500); }
    console.log('독 맵', mp, h0[3], '시작 체력', h0[0], '/', h0[1], '기력', h0[2], '가장 낮았던 체력', lo, '죽음', died, (Date.now() - t3) / 1000 + '초');
  };
  await poison(p, '68 25 31', 60000, true);
  // 몬스터 없는 맵 22: 새 캐릭터(기력이 덜 차 있어 자연 회복이 기력에만 간다, OnTimer 0x43e3b7)는 1초에 1씩 깎여 죽는다.
  //   기력이 가득이면 10초마다 체력이 차올라 독과 맞선다 — 원작 순서 그대로
  const c2 = await newChar(b); await poison(c2.p, '22', 70000, false); errs.push(...c2.errs);
  console.log('errors', errs); await b.close();
})();
