// 브라우저 시험: 서버를 PORT=3918 로 띄운 뒤  node tools/test_doctor.js
// 병원(맵 9) 의사를 마우스로 눌러: 치료 질문 창(0/0/0x1b6)이 뜨고, 아니요면 아무 일 없고, 예면 체력이 가득 차는지
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => { const W = window.WebSocket; window.WebSocket = function (u) { const w = new W(u); const snd = w.send.bind(w); window.__out = []; w.send = d => { try { const m = JSON.parse(d); if (['cure', 'npc', 'talk'].includes(m.t)) window.__out.push(m.t); } catch (e) {} return snd(d); }; return w; }; window.WebSocket.prototype = W.prototype; Object.assign(window.WebSocket, W); });
  await p.goto('http://localhost:3918/'); await p.waitForTimeout(800);
  const id = 'c' + Date.now() % 100000;
  await p.click('#tbNew'); await p.fill('#nid', id); await p.fill('#npw', 'test1234'); await p.fill('#npw2', 'test1234'); await p.click('#nwOk');
  await p.waitForFunction(() => document.getElementById('scrSelect').style.display === 'block'); await p.waitForTimeout(500);
  await p.click('#sbAdd'); await p.fill('#cn', '의' + Date.now() % 100000);
  await p.evaluate(() => { const c = document.getElementById('pkHair'), d = document.getElementById('pkCloth'); [c, d].forEach(e => { const r = e.getBoundingClientRect(); e.dispatchEvent(new MouseEvent('click', { clientX: r.x + 5, clientY: r.y + 5, bubbles: true })); e.dispatchEvent(new MouseEvent('mousedown', { clientX: r.x + 5, clientY: r.y + 5, bubbles: true })); }); });
  await p.click('#mkok'); await p.waitForTimeout(1500);
  await p.evaluate(() => document.querySelector('#slots .slot').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  await p.waitForFunction(() => document.getElementById('menubar').style.display === 'block'); await p.waitForTimeout(1000);
  // 체력을 깎으려고 초보존 몬스터에게 잠깐 맞는다
  await p.evaluate(() => send({ t: 'chat', text: '/맵 68 22 40' })); await p.waitForTimeout(2500);
  const hp = () => p.evaluate(() => [stat.hp, stat.maxHp]);
  let h = await hp(); for (let i = 0; i < 30 && h[0] > h[1] * 0.6; i++) { await p.waitForTimeout(300); h = await hp(); }
  console.log('맞은 뒤 체력', JSON.stringify(h));
  await p.evaluate(() => send({ t: 'chat', text: '/맵 9 9 12' })); await p.waitForFunction(() => map && map.id === 9 && ents.get(myId)); await p.waitForTimeout(2500);
  const clickNpc = async () => { const pt = await p.evaluate(() => { const n = [...ents.values()].find(e => e.npc && e.name === '의사'); const k = window.stageK(); const st = document.getElementById('stage').getBoundingClientRect(); return { x: st.x + (n.px - camX) * k, y: st.y + (n.py - 30 - camY) * k }; }); await p.mouse.click(pt.x, pt.y); };
  const box = () => p.evaluate(() => { const m = document.getElementById('winMsg'); return m.style.display === 'block' ? m.textContent.trim().slice(0, 40) : ''; });
  await clickNpc(); await p.waitForTimeout(2500);
  console.log('의사를 누름 → 창', JSON.stringify(await box()), '체력', JSON.stringify(await hp()));
  await p.click('#winMsg .mbtn >> nth=1'); await p.waitForTimeout(800);   // 아니요
  console.log('아니요 → 보낸 것', await p.evaluate(() => window.__out.splice(0).join(',')), '체력', JSON.stringify(await hp()));
  await clickNpc(); await p.waitForTimeout(2500);
  console.log('다시 누름 → 창', JSON.stringify(await box()));
  await p.click('#winMsg .mbtn >> nth=0'); await p.waitForTimeout(1000);  // 예
  console.log('예 → 보낸 것', await p.evaluate(() => window.__out.splice(0).join(',')), '체력', JSON.stringify(await hp()));
  console.log('errors', errs); await b.close();
})();
