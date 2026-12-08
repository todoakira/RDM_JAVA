// 브라우저 시험: 서버를 PORT=3918 로 띄운 뒤  node tools/test_door.js
// 사막2 (맵 71) 바뀌는 문을 실제로 걸어 들어가 본다: 닫힌 문 → 그대로, 연 문 → 맵 76 (66,3), 다른 곳 문 → 그대로
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:3918/'); await p.waitForTimeout(800);
  const id = 'd' + Date.now() % 100000;
  await p.click('#tbNew'); await p.fill('#nid', id); await p.fill('#npw', 'test1234'); await p.fill('#npw2', 'test1234'); await p.click('#nwOk');
  await p.waitForFunction(() => document.getElementById('scrSelect').style.display === 'block'); await p.waitForTimeout(500);
  const cname = '문' + Date.now() % 100000; await p.click('#sbAdd'); await p.fill('#cn', cname);
  await p.evaluate(() => { const c = document.getElementById('pkHair'), d = document.getElementById('pkCloth'); [c, d].forEach(e => { const r = e.getBoundingClientRect(); e.dispatchEvent(new MouseEvent('click', { clientX: r.x + 5, clientY: r.y + 5, bubbles: true })); e.dispatchEvent(new MouseEvent('mousedown', { clientX: r.x + 5, clientY: r.y + 5, bubbles: true })); }); });
  await p.click('#mkok'); await p.waitForTimeout(1500);
  await p.evaluate(() => document.querySelector('#slots .slot').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  await p.waitForFunction(() => document.getElementById('menubar').style.display === 'block'); await p.waitForTimeout(1000);
  const where = () => p.evaluate(() => { const me = ents.get(myId); return me ? { map: map.id, x: me.x, y: me.y, xIdx, hp: me.hp, dead: iAmDead } : null; });
  const go = async (mx, my, x0, y0) => {           // 맵 mx 의 (x0,y0) 에서 시작
    if ((await where()).dead) { await p.evaluate(() => send({ t: 'restart' })); await p.waitForTimeout(3000); }
    await p.evaluate(a => send({ t: 'chat', text: `/맵 71 ${a[0]} ${a[1]}` }), [x0, y0]);
    try { await p.waitForFunction(a => map && map.id === 71 && ents.get(myId) && ents.get(myId).x === a[0] && ents.get(myId).y === a[1], [x0, y0], { timeout: 8000 }); } catch (e) { console.log('시작 자리 못 감', JSON.stringify(await where())); }
    await p.waitForTimeout(1500); await p.evaluate(() => send({ t: 'cure' })); await p.waitForTimeout(300);   // 체력 가득 (0x1d6)
  };
  const clickCell = async (cx, cy) => {               // 그 칸 한가운데를 실제 마우스로 누른다
    const pt = await p.evaluate(a => { const [wx, wy] = cellPx(a[0], a[1], 1); const k = window.stageK(); const st = document.getElementById('stage').getBoundingClientRect(); return { x: st.x + (wx - camX) * k, y: st.y + (wy - camY) * k }; }, [cx, cy]);
    await p.mouse.move(pt.x, pt.y); await p.mouse.down(); await p.waitForTimeout(80); await p.mouse.up();
  };
  const walkTo = async (cx, cy, ms = 9000) => { if (process.env.SENDMOVE) await p.evaluate(a => send({ t: 'move', x: a[0], y: a[1], z: 1, run: false }), [cx, cy]); else await clickCell(cx, cy); const t = Date.now(); let w; while (Date.now() - t < ms) { await p.waitForTimeout(300); w = await where(); if (process.env.TRACE) console.log('  ', JSON.stringify(w)); if (!w || w.map !== 71 || (w.x === cx && w.y === cy)) break; } await p.waitForTimeout(1500); return await where(); };
  await p.evaluate(() => send({ t: 'chat', text: '/레벨 1000' })); await p.waitForTimeout(500);
  await p.evaluate(() => send({ t: 'chat', text: '/맵 12' })); await p.waitForFunction(() => map && map.id === 12 && ents.get(myId)); await p.waitForTimeout(800);   // 초보존 안내 자리(0x12)에서는 점수를 못 쓴다
  for (let k = 0; k < 40; k++) { await p.evaluate(() => { for (let i = 0; i < 15; i++) send({ t: 'bonus', stat: 'pow' }); }); await p.waitForTimeout(1050); }   // 서버는 1초에 20 개까지만 받는다
  console.log('보너스 뒤', JSON.stringify(await where()), await p.evaluate(() => JSON.stringify(window.myStat || null)));
  const res = [];
  // 1) 곳 2 의 문 (73,90) 이 닫혀 있을 때
  await go(71, 0, 65, 92); await p.evaluate(() => send({ t: 'chat', text: '/문 0' })); await p.waitForTimeout(500);
  let w = await walkTo(73, 90); res.push(['닫힌 곳 2 의 문 (73,90)', JSON.stringify(w)]);
  // 2) 곳 1 을 열고 곳 2 의 문으로
  await go(71, 0, 65, 92); await p.evaluate(() => send({ t: 'chat', text: '/문 1' })); await p.waitForTimeout(500);
  w = await walkTo(73, 90); res.push(['곳 1 이 열렸을 때 곳 2 의 문', JSON.stringify(w)]);
  // 3) 곳 2 를 열고 곳 2 의 문으로
  await go(71, 0, 65, 92); await p.evaluate(() => send({ t: 'chat', text: '/문 2' })); await p.waitForTimeout(500);
  await p.screenshot({ path: '/home/claude/door_open.png' });
  w = await walkTo(73, 90); res.push(['곳 2 가 열렸을 때 곳 2 의 문', JSON.stringify(w)]);
  await p.screenshot({ path: '/home/claude/door_after.png' });
  res.push(['곳 2 가 열렸을 때 대화창 마지막 줄', await p.evaluate(() => UI.histLines ? UI.histLines().slice(-3).join(' / ') : '?')]);
  // 4) 맵 76 에 필요한 이야기 퀘스트(비트 256)를 끝낸 캐릭터로 다시 들어가 같은 문을 지나간다
  await p.evaluate(() => send({ t: 'chat', text: '/맵 12' })); await p.waitForTimeout(1500); await p.close(); await new Promise(r => setTimeout(r, 1500));
  const fs = require('fs'), file = '/home/claude/rdm_java/save/' + encodeURIComponent(cname) + '.json';
  const sv = JSON.parse(fs.readFileSync(file, 'utf8')); sv.story = (sv.story || 0) | 256; fs.writeFileSync(file, JSON.stringify(sv));
  const p2 = await b.newPage({ viewport: { width: 1280, height: 720 } }); p2.on('pageerror', e => errs.push(e.message));
  await p2.goto('http://localhost:3918/'); await p2.waitForTimeout(800);
  await p2.click('#tbLogin'); await p2.fill('#nm', id); await p2.fill('#pw', 'test1234'); await p2.click('#lgOk');
  await p2.waitForFunction(() => document.getElementById('scrSelect').style.display === 'block'); await p2.waitForTimeout(800);
  await p2.evaluate(() => document.querySelector('#slots .slot').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  await p2.waitForFunction(() => document.getElementById('menubar').style.display === 'block'); await p2.waitForTimeout(1500);
  const where2 = () => p2.evaluate(() => { const me = ents.get(myId); return me ? { map: map.id, x: me.x, y: me.y, xIdx, hp: me.hp, dead: iAmDead } : null; });
  const click2 = async (cx, cy) => { const pt = await p2.evaluate(a => { const [wx, wy] = cellPx(a[0], a[1], 1); const k = window.stageK(); const st = document.getElementById('stage').getBoundingClientRect(); return { x: st.x + (wx - camX) * k, y: st.y + (wy - camY) * k }; }, [cx, cy]); await p2.mouse.move(pt.x, pt.y); await p2.mouse.down(); await p2.waitForTimeout(80); await p2.mouse.up(); };
  await p2.evaluate(() => send({ t: 'chat', text: '/맵 71 65 92' })); await p2.waitForFunction(() => map && map.id === 71 && ents.get(myId)); await p2.evaluate(() => send({ t: 'cure' })); await p2.waitForTimeout(2500);
  await p2.evaluate(() => send({ t: 'cure' })); await p2.evaluate(() => send({ t: 'chat', text: '/문 2' })); await p2.waitForTimeout(500);
  await click2(73, 90);
  { const t = Date.now(); while (Date.now() - t < 12000) { await p2.waitForTimeout(300); await p2.evaluate(() => send({ t: 'cure' })); const w = await where2(); if (w && w.map !== 71) break; } }
  await p2.waitForTimeout(2500); res.push(['이야기 퀘스트를 끝낸 뒤 곳 2 의 문', JSON.stringify(await where2())]);
  await p2.screenshot({ path: '/home/claude/door_in.png' });
  // 5) 같은 캐릭터로 닫힌 문 (곳 1 이 열림)
  await p2.evaluate(() => send({ t: 'chat', text: '/맵 71 65 92' })); await p2.waitForFunction(() => map && map.id === 71 && ents.get(myId)); await p2.evaluate(() => send({ t: 'cure' })); await p2.waitForTimeout(2500);
  await p2.evaluate(() => send({ t: 'cure' })); await p2.evaluate(() => send({ t: 'chat', text: '/문 1' })); await p2.waitForTimeout(500);
  await click2(73, 90);
  { const t = Date.now(); while (Date.now() - t < 12000) { await p2.waitForTimeout(300); await p2.evaluate(() => send({ t: 'cure' })); const w = await where2(); if (w && (w.map !== 71 || (w.x === 73 && w.y === 90))) break; } }
  await p2.waitForTimeout(2000); res.push(['같은 캐릭터, 곳 1 이 열렸을 때 곳 2 의 문', JSON.stringify(await where2())]);
  for (const r of res) console.log(r.join(' → ')); console.log('errors', errs); await b.close();
})();
