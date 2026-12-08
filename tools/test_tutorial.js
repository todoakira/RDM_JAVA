// 브라우저 시험: 서버를 PORT=3918 로 띄운 뒤  node tools/test_tutorial.js
// 새 캐릭터로 초보존(맵 68) 안내 이벤트 0·1 을 실제 입력(마우스·키보드·창 단추)으로 끝까지 진행해 본다
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); const errs = []; p.on('pageerror', e => errs.push(e.message));
  // 받은 NPC 대사를 센다 (말한 이의 이름별)
  await p.addInitScript(() => { const W = window.WebSocket; window.__said = {}; window.WebSocket = function (u) { const w = new W(u); w.addEventListener('message', ev => { try { const m = JSON.parse(ev.data); if (m.t === 'chat' && m.name) window.__said[m.name] = (window.__said[m.name] || 0) + 1; } catch (e) {} }); const snd = w.send.bind(w); window.__out = []; w.send = d => { try { const m = JSON.parse(d); if (m.t === 'evc') window.__out.push(m.name + (m.arg ? ' ' + m.arg : '')); } catch (e) {} return snd(d); }; return w; }; window.WebSocket.prototype = W.prototype; Object.assign(window.WebSocket, W); });
  await p.goto('http://localhost:3918/'); await p.waitForTimeout(800);
  const id = 't' + Date.now() % 100000;
  await p.click('#tbNew'); await p.fill('#nid', id); await p.fill('#npw', 'test1234'); await p.fill('#npw2', 'test1234'); await p.click('#nwOk');
  await p.waitForFunction(() => document.getElementById('scrSelect').style.display === 'block'); await p.waitForTimeout(500);
  await p.click('#sbAdd'); await p.fill('#cn', '안' + Date.now() % 100000);
  await p.evaluate(() => { const c = document.getElementById('pkHair'), d = document.getElementById('pkCloth'); [c, d].forEach(e => { const r = e.getBoundingClientRect(); e.dispatchEvent(new MouseEvent('click', { clientX: r.x + 5, clientY: r.y + 5, bubbles: true })); e.dispatchEvent(new MouseEvent('mousedown', { clientX: r.x + 5, clientY: r.y + 5, bubbles: true })); }); });
  await p.click('#mkok'); await p.waitForTimeout(1500);
  await p.evaluate(() => document.querySelector('#slots .slot').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  await p.waitForFunction(() => document.getElementById('menubar').style.display === 'block'); await p.waitForTimeout(1000);
  const T0 = Date.now(); const log = (...a) => console.log(((Date.now() - T0) / 1000).toFixed(0).padStart(4) + 's', ...a);
  const lines = () => p.evaluate(() => UI.histLines());
  const count = who => p.evaluate(w => Object.entries(window.__said).filter(([k]) => k.includes(w)).reduce((a, [, v]) => a + v, 0), who);
  const waitN = async (who, n, ms = 12000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await count(who) >= n) return true; await p.waitForTimeout(400); } log('!! 기다림 끝남', who, n, '지금', await count(who)); return false; };
  const where = () => p.evaluate(() => { const me = ents.get(myId); return me ? [map.id, me.x, me.y] : null; });
  const screenOf = (cx, cy) => p.evaluate(a => { const [wx, wy] = cellPx(a[0], a[1], 1); const k = window.stageK(); const st = document.getElementById('stage').getBoundingClientRect(); return { x: st.x + (wx - camX) * k, y: st.y + (wy - camY) * k }; }, [cx, cy]);
  const click = async (cx, cy, mod) => { const pt = await screenOf(cx, cy); if (mod) await p.keyboard.down(mod); await p.mouse.move(pt.x, pt.y); await p.mouse.down(); await p.waitForTimeout(60); await p.mouse.up(); if (mod) await p.keyboard.up(mod); };
  const ok = [];
  const step = async (name, who, n, act) => { if (act) await act(); const r = await waitN(who, n); ok.push([name, r]); log(r ? '통과' : '실패', name, JSON.stringify(await where()), '보낸 조건', await p.evaluate(() => window.__out.splice(0).join(','))); };
  log('시작', JSON.stringify(await where()));
  // 이벤트 0 (루나레나): AppearAt → 8초마다 0~8
  { const r = await waitN('루나레나', 9, 100000); ok.push(['루나레나 0~8 (AppearAt·Timeout 8 ×8)', r]); log(r ? '통과' : '실패', '루나레나 0~8'); }
  const [, x0, y0] = await where();
  await step('Walk (그냥 눌러 걷기)', '루나레나', 10, () => click(x0 + 2, y0));
  await p.waitForTimeout(1500);
  { const [, x, y] = await where(); await step('Run (ALT 누르고 눌러 달리기)', '루나레나', 11, () => click(x - 2, y, 'Alt')); }
  await step('Timeout 8', '루나레나', 12, null);
  await p.waitForTimeout(800);
  { const [, x, y] = await where(); await step('Turn (SHIFT 누르고 눌러 돌기)', '루나레나', 13, () => click(x + 1, y + 2, 'Shift')); }
  await step('Chat (말하기)', '루나레나', 14, async () => { await p.mouse.click(640, 200); await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.type('안녕'); await p.keyboard.press('Enter'); });
  { const r = await waitN('한지화', 1, 25000); ok.push(['Timeout 8 ×2 → Move 68 6 9 → AppearAt', r]); log(r ? '통과' : '실패', 'Move 68 6 9 → 이벤트 1 시작', JSON.stringify(await where())); }
  // 이벤트 1 (한지화)
  const key = async k => { await p.keyboard.press(k); };
  await step('F1', '한지화', 2, () => key('F1'));
  { const r = await waitN('한지화', 4, 20000); ok.push(['Timeout×2', r]); log(r ? '통과' : '실패', 'Timeout×2'); }
  await step('F2', '한지화', 5, () => key('F2'));
  { const r = await waitN('한지화', 8, 28000); ok.push(['Timeout×3', r]); log(r ? '통과' : '실패', 'Timeout×3'); }
  await step('보너스 점수 0 (힘 단추 두 번)', '한지화', 9, async () => { await p.evaluate(() => { const g = document.getElementById('gauge'); if (g.style.display === 'none') g.style.display = 'block'; }); for (let i = 0; i < 2; i++) { await p.click('.stb[data-s="str"]'); await p.waitForTimeout(400); } });
  await step('F3', '한지화', 10, () => key('F3'));
  await step('Timeout', '한지화', 11, null);
  await step('F4', '한지화', 12, () => key('F4'));
  await step('F5', '한지화', 13, () => key('F5'));
  { const r = await waitN('한지화', 15, 20000); ok.push(['Timeout×2', r]); log(r ? '통과' : '실패', 'Timeout×2 (2)'); }
  await step('F6', '한지화', 16, () => key('F6'));
  await step('Timeout + BreakGroup', '한지화', 17, null);
  await step('F7', '한지화', 18, () => key('F7'));
  await step('그룹 만들기 (Group 단추 → 예)', '한지화', 19, async () => { await p.evaluate(() => [...document.getElementById('menubar').children].find(b => b.dataset.act === 'group').click()); await p.waitForTimeout(600); await p.click('#winMsg .mbtn >> nth=0'); });
  const grp1 = await p.evaluate(() => document.getElementById('winGroup').style.display);
  await step('Timeout', '한지화', 20, null);
  await step('F8', '한지화', 21, () => key('F8'));
  { const r = await waitN('한지화', 23, 20000); ok.push(['Timeout×2', r]); log(r ? '통과' : '실패', 'Timeout×2 (3)'); }
  await step('F9', '한지화', 24, () => key('F9'));
  { const r = await waitN('한지화', 27, 28000); ok.push(['Timeout×3', r]); log(r ? '통과' : '실패', 'Timeout×3 (2)'); }
  await p.waitForTimeout(10000);
  log('끝 자리 (이벤트 1 마지막: Move 68 27 9)', JSON.stringify(await where()), '그룹 창', grp1);
  await p.screenshot({ path: '/home/claude/tut_end.png' });
  console.log('결과', ok.filter(o => o[1]).length + '/' + ok.length, ok.filter(o => !o[1]).map(o => o[0]).join(', ') || '모두 통과'); console.log('errors', errs);
  await b.close();
})();
