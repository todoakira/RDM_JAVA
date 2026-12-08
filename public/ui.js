'use strict';
// 화면 구성: 원작 인터페이스 그림(assets/int)을 쓴다. 칸·단추·값 칸의 자리는 그림에서 잰 좌표다.
// 창 자리는 원작 값이다: 레지스트리 기본값(GetProfileInt "l"/"t", docs/ui_audit.md)과 창을 만들 때의 CRect (Main.dll 0x10007470~0x10010520).
const UI = (() => {
  // 아래 메뉴 줄의 단추: [그림 번호, 왼쪽 좌표, 너비, 하는 일]. 원작 Main.dll 0x1000c3d5~0x1000dbeb 의 단추 자리 (위 572, 높이 20)
  // im-hm(Status) im-gc(Character) im-it(Item) im-eq(Equipment) im-sk(Skill) im-hi(History) im-gr(Group) im-qi(Quick) ia-ia(Army) im-qe(Quest) im-he(Help) im-qu(Quit)
  const MENU = [[41, 44, 51, 'gauge'], [37, 96, 74, 'winChr'], [42, 171, 44, 'winInv'], [34, 216, 82, 'winEq'], [47, 299, 46, 'skill'], [40, 346, 59, 'winHist'], [38, 406, 52, 'group'], [44, 459, 51, 'quick'], [271, 511, 51, 'army'], [355, 563, 52, 'winQuest'], [39, 670, 46, 'help'], [45, 717, 41, 'quit']];
  const FACE = [113, 114, 115, 116, 118, 117, 121, 119, 120];      // 직업 번호 → 얼굴 그림
  // 장비 창의 칸 자리. 원작 클라이언트가 장비 창을 만들 때 칸을 등록하는 순서와 좌표 그대로다 (Main.dll 0x1007a6c9~0x1007a936).
  // 순서가 곧 장비 칸 번호: 0 모자, 1 목걸이, 2 상의, 3 하의, 4 신발, 5 방패, 6 장갑, 7 무기, 8 허리띠, 9~11 반지, 12·13
  const EQ_POS = [[105, 11], [105, 65], [105, 114], [105, 178], [105, 262], [150, 166], [190, 166], [55, 165], [14, 165], [56, 36], [35, 76], [14, 116], [14, 211], [34, 252]];
  const el = id => document.getElementById(id);
  let invTop = 0, invSel = -1, bank = null, shop = null, shopMode = 'buy', shopTop = 0, shopSel = -1;

  for (const [img, x, w, act] of MENU) {
    const b = document.createElement('div'); b.className = 'mb'; b.dataset.act = act;
    b.style.cssText = `left:${x}px;width:${w}px;background-image:url(assets/int/${img}.png)`;
    b.onclick = () => menu(act); el('menubar').appendChild(b);
  }
  function menu(act) {
    if (act.startsWith('win')) toggle(act);
    else if (act === 'gauge') { el('gauge').style.display = el('gauge').style.display === 'none' ? 'block' : 'none'; marks(); }
    else if (act === 'skill') { toggle('winSk'); }
    else if (act === 'group') groupMenu();
    else if (act === 'quit') send({ t: 'leave' });   // 서버가 받아 주면(0x7d) 나간다. 우주선·경기 중·들어온 지 5초 안이면 막는 글 (ProcessAskLeaveMap 0x40f230)
    else if (act === 'quick') toggle('winQuick');
    else if (act === 'army') ArmyUI.open(); else if (act === 'help') openHelp(1);
  }
  function marks() { for (const b of el('menubar').children) { const a = b.dataset.act; b.classList.toggle('on', (a.startsWith('win') || a === 'gauge') && el(a).style.display === 'block' || a === 'skill' && el('winSk').style.display === 'block' || a === 'group' && el('winGroup').style.display === 'block' || a === 'quick' && el('winQuick').style.display === 'block'); } }
  function toggle(id) { const w = el(id); w.style.display = w.style.display === 'block' ? 'none' : 'block'; marks(); if (id === 'winQuest') drawQuest(); if (id === 'winHist') drawHist(); if (id === 'winQuick') drawQuick(); if (id === 'winInv') drawInvWin(); if (id === 'winEq') drawEq(); if (id === 'winChr') drawChr(); if (id === 'winSk') drawSk(); }
  function show(first) { el('menubar').style.display = 'block'; if (first) { el('gauge').style.display = 'block'; el('winInv').style.display = 'block'; } marks(); }
  document.addEventListener('click', e => { const c = e.target.dataset && e.target.dataset.close; if (c) { if (c === 'winShop') { if (exch) closeExch(true); else closeShop(true); } else if (c === 'winBank') closeBank(true); else { el(c).style.display = 'none'; marks(); } } });

  // 아이템 그림 한 칸
  // 아이템 칸 (Main.dll 0x10098290 만들기, 0x100984c1 넣기). 개수는 칸 왼쪽 위 35×15 글 칸에 노랑(0xffff) "%u" 로, 1 이어도 쓴다.
  //   목록 종류 2(장비)는 글 칸이 없고, 5(상점)는 쓰지 않으며, 목록의 다섯째 값이 0 인 곳(교환소 0xc, 성장 0xf·0x11·0x15·0x16)도 없다 → noCount
  function cell(it, x, y, sel, noCount) {
    const c = document.createElement('canvas'); c.width = 35; c.height = 35; c.className = 'cell' + (sel ? ' sel' : ''); c.style.left = x + 'px'; c.style.top = y + 'px';
    if (it) {
      c.dataset.it = '1';
      c.addEventListener('mouseenter', () => itemTag(c, it)); c.addEventListener('mouseleave', () => itemTag(null));
      const g = c.getContext('2d'), s = icoSet(it.k), f = s && icoFrame(s, it.icon, false);
      if (f) g.drawImage(s.img, f[1], f[2], f[3], f[4], Math.round((35 - f[3]) / 2), Math.round((35 - f[4]) / 2), f[3], f[4]);
      if (!noCount && it.n !== undefined) { g.font = `12px ${FONT}`; g.textBaseline = 'top'; g.fillStyle = '#ff0'; g.fillText(String(it.n), 0, 1); }
    }
    return c;
  }
  // 칸 위에 마우스가 있으면 이름 글을 칸 위에 띄운다 (칸 그리기 0x10098c2b~0x10098ce9, 글 만들기 0x100985aa·0x1002eaf0).
  //   색: IIS +8 이 -1 #c36969, 0 흰색, 1 #cdcdeb, 2 #9b9bd7, 3 #6969c3, 4 #3737af (COLORREF 0x6969c3 …), 분류 6 의 0x45~0x49·0xc3~0xc7 흰색, 100~194 #f09c00.
  //   글 넓이 = 바이트 수 × 7 + 10 (최소 30), 자리는 (칸 + 15 − 바이트 수 × 7 / 2, 칸 − 26 − 5). 성장 아이템은 이름을 14 위로 올리고 그 아래에 성장 글 0x1db.
  //   끄는 동안(커서 종류 6)은 띄우지 않는다
  const GRADE_COL = { '-1': '#c36969', 0: '#fff', 1: '#cdcdeb', 2: '#9b9bd7', 3: '#6969c3', 4: '#3737af' };
  const bytesOf = t => [...String(t)].reduce((n, ch) => n + (ch.charCodeAt(0) > 0x7f ? 2 : 1), 0);
  function itemTag(c, it) {
    const box = el('itag'); if (!box) return;
    window.tagCell = c;
    if (!c || !it || window.cursorDragging) { box.style.display = 'none'; return; }
    const r = c.getBoundingClientRect(), gr = it.k === 6 && it.i >= 100 && it.i <= 0xc2;
    let col = GRADE_COL[it.b8 | 0] || '#fff';
    if (it.k === 6 && ((it.i >= 0x45 && it.i <= 0x49) || (it.i >= 0xc3 && it.i <= 0xc7))) col = '#fff'; else if (gr) col = '#f09c00';
    const lines = [[it.name, col, gr ? -40 : -26]];
    if (gr) { const g = it.g || []; lines.push([fmtC(M0(0x1db), g[0] | 0, g[1] | 0, g[2] | 0, g[3] | 0, g[4] | 0), '#f09c00', -26]); }
    box.innerHTML = '';
    for (const [t, cc, dy] of lines) {
      const d = document.createElement('div'), n = bytesOf(t);
      const p = window.toStage(r.left, r.top);   // 판 좌표 (#stage)
      d.textContent = t; d.style.cssText = `position:fixed;left:${p.x + 15 - Math.floor(n * 7 / 2)}px;top:${p.y + dy - 5}px;color:${cc}`;
      box.appendChild(d);
    }
    box.style.display = 'block';
  }
  const arrow = (box, x, y, fn) => { const a = document.createElement('div'); a.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:20px;height:20px;cursor:pointer`; a.onclick = fn; box.appendChild(a); };

  // 소지품 창: 네 칸 × 세 줄, 오른쪽에 설명
  function drawInvWin() {
    if (el('winInv').style.display !== 'block' || !inv) return;
    const box = el('invcells'); box.innerHTML = '';
    const rows = Math.max(3, Math.ceil(inv.items.length / 4)); invTop = Math.max(0, Math.min(invTop, rows - 3));
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
      const slot = (invTop + r) * 4 + c, it = inv.items[slot], e = cell(it, 18 + c * 40, 18 + r * 40, slot === invSel);
      if (it) { e.onclick = () => { invSel = slot; drawInvWin(); if (shop && shopMode === 'sell') { shopSel = slot; drawShop(); } }; e.ondblclick = ev => { if (shop) send({ t: 'sell', slot, n: 1 }); else send({ t: 'use', slot }); };
        e.oncontextmenu = ev => { ev.preventDefault(); if (!bank && !shop) send({ t: 'qput', slot }); };
        e.onpointerdown = ev => { if (ev.button === 0 && !shop) dragStart(ev, slot, it); }; }   // 오른쪽 클릭: 빠른 창으로 (1/1/119~122)
      box.appendChild(e);
    }
    arrow(box, 175, 12, () => { invTop--; drawInvWin(); }); arrow(box, 175, 118, () => { invTop++; drawInvWin(); });
    // 고른 물건 (0x10085430): +0x7bc 이름(글자 12, 0xffff), +0x9f4 요건(0x4d, 글자 9 돋움체, 0x9cf0), +0x8d8 능력치(0x4c, 0xffff00)
    const it = inv.items[invSel];
    el('invT0').textContent = it ? it.name : ''; el('invT1').textContent = it ? invReqText(it) : ''; el('invT2').textContent = it ? statText(it, true) : '';
  }
  // 거래 창 (Main.dll 0x100963b0): 칸 판 둘 — 내 것 (23,83)~(98,198), 상대 (162,107)~(237,222). 칸은 35×35, 40 간격 2×3 (0x100967a0~0x10096a00).
  //   cell() 이 +1 을 더하므로 1 을 뺀 값
  const TR_GRID = (x, y) => [0, 1, 2, 3, 4, 5].map(k => [x + (k % 2) * 40 - 1, y + Math.floor(k / 2) * 40 - 1]);
  const TR_MINE = TR_GRID(23, 83), TR_THEIRS = TR_GRID(162, 107);
  let trade = null;
  function setTrade(m) {
    if (m.close) { trade = null; el('winTrade').style.display = 'none'; marks(); return; }
    trade = m; el('winTrade').style.display = 'block'; drawTrade();
  }
  function drawTrade() {
    if (!trade) return;
    // 돈·시그 글 칸 넷은 "%10u" (0x10096e7b·0x10096fdb), 왼쪽 맞춤
    const u10 = v => String((v || 0) >>> 0).padStart(10);
    el('trmymoney').textContent = u10(trade.mine.money); el('trthmoney').textContent = u10(trade.theirs.money);
    el('trmytau').textContent = u10(trade.mine.tau); el('trthtau').textContent = u10(trade.theirs.tau);
    el('trok').classList.toggle('done', !!trade.mine.ok);
    const box = el('trcells'); box.innerHTML = '';
    trade.mine.items.forEach((it, k) => { const c = cell(it, TR_MINE[k][0] + 1, TR_MINE[k][1] + 1, false); box.appendChild(c); });
    trade.theirs.items.forEach((it, k) => { const c = cell(it, TR_THEIRS[k][0] + 1, TR_THEIRS[k][1] + 1, false); if (it && trade.theirs.ok) c.classList.add('okd'); box.appendChild(c); });
  }
  setTimeout(() => {
    el('trok').onclick = () => send({ t: 'tradeok' });
    el('trcancel').onclick = () => send({ t: 'tradecancel' });
  });
  // 거래 창에 올리기 (0x1406): 캐릭터 창 돈(4) → 내 돈 칸(0xf, (19,43)-(117,59)), 시그(0x13) → 내 시그 칸(0x15, (19,60)-(117,76)) 은 0/0/0xcd,
  //   아이템 창·빠른 창(1·3) → 내 아이템 판(0x10, (23,83)-(98,198)) 은 0/0/0xce. 최대값은 가진 수, 0 이거나 넘으면 0/0/0x2a (메시지 창 종류 0x38·0x39)
  function tradeDrop(under, d) {
    if (!trade || !el('winTrade').contains(under)) return false;
    const r = el('winTrade').getBoundingClientRect(), x = (tradeDrop.x - r.left) / window.stageK(), y = (tradeDrop.y - r.top) / window.stageK(), inR = (a, b, c, e) => x >= a && x < c && y >= b && y < e;
    if (d.slot === 'money' && inR(19, 43, 117, 59)) askAmt(0xcd, inv.money >>> 0, n => send({ t: 'tradeadd', where: 'money', n }));
    else if (d.slot === 'tau' && inR(19, 60, 117, 76)) askAmt(0xcd, (inv.tau || 0) >>> 0, n => send({ t: 'tradeadd', where: 'tau', n }));
    else if ((typeof d.slot === 'number' || d.q !== undefined) && inR(23, 83, 98, 198)) askAmt(0xce, d.it.n || 1, n => send(d.q !== undefined ? { t: 'tradeadd', where: 'quick', slot: d.q, n } : { t: 'tradeadd', where: 'inv', slot: d.slot, n }));
    return true;
  }
  // 빠른 창 (Quick, iw-qi-ba 479×64, 원작 위치 136,4, Main.dll 0x100909d0): 아이템 칸 여덟 (19+41k, 15) 35×35, 기술 칸 둘 (351,15)·(409,15) 50×35
  function drawQuick() {
    const box = el('qkcells'); if (!box || !inv) return; box.innerHTML = '';
    for (let k = 0; k < 8; k++) {
      const it = (inv.quick || [])[k], e = cell(it, 19 + k * 41, 15, false);
      if (it) { e.ondblclick = () => send({ t: 'quse', q: k }); e.oncontextmenu = ev => { ev.preventDefault(); send({ t: 'qget', q: k }); };
        e.onpointerdown = ev => { if (ev.button === 0 && trade) dragStart(ev, 'q' + k, it, k); }; }   // 빠른 창(종류 3) 에서 거래 창으로 끌기
      box.appendChild(e);
    }
  }
  function drawEq() {
    if (el('winEq').style.display !== 'block' || !inv) return;
    const box = el('eqcells'); box.innerHTML = '';
    // 장비 창 (0x1007a600): 목록 종류 2, 열넷 칸 자리 EQ_POS 는 원작과 같다. 닫기 iw-cl-bu (211,0).
    //   두 번 누르기 (0x1402 종류 2) 와 아이템 창으로 끌기 (0x1406 2 → 1·3) 로 벗고, 아이템 창에서 끌어 오면 입는다
    (inv.equip || []).forEach((it, slot) => { if (!it || !EQ_POS[slot]) return; const e = cell(it, EQ_POS[slot][0], EQ_POS[slot][1], false, true); e.ondblclick = () => send({ t: 'unequip', slot });
      e.onpointerdown = ev => { if (ev.button === 0) dragStart(ev, 'e' + slot, it); }; box.appendChild(e); });
  }
  function drawChr() {
    if (!stat) return;
    // 상태 막대 (n-iw-hm-ba, Main.dll 0x10095960): 값은 % 로 (0x10095f80 등). 막대 너비 HP·MP 154, SP·DP 111, 경험치 276
    const bar = (id, v, max, w) => { el(id).style.width = Math.round(w * Math.min(100, max ? Math.floor(Math.max(0, v) * 100 / max) : 0) / 100) + 'px'; };
    bar('gh', stat.hp, stat.maxHp, 154); bar('gm', stat.mp, stat.maxMp, 154); bar('gs', stat.sp, 2000, 111); bar('gd', stat.dp || 0, stat.maxDp || 0, 111); bar('ge', stat.exp, stat.need, 276);
    if (el('winChr').style.display !== 'block') return;
    el('cface').style.background = `url(assets/int/${FACE[stat.chr] || 114}.png)`;
    el('cname').textContent = stat.name; el('clevel').textContent = `Level : ${stat.level}`;   // +0xc8 이름, +0x1e4 "Level : %d" (0x10074e00)
    el('cexp').textContent = String(stat.exp); el('cnext').textContent = String(stat.need);     // %13u (0x10074ce0)
    ['str', 'spi', 'dex', 'pow'].forEach((k, q) => { el('cst' + q).textContent = String(stat[k]); });   // %5u
    el('cbonus').textContent = String(stat.bonus); el('cfame').textContent = String(stat.fame || 0);
    el('cweightbar').style.width = Math.round(119 * (stat.weightMax ? Math.min(100, Math.floor(stat.weight * 100 / stat.weightMax)) : 0) / 100) + 'px';
    el('cmoney').textContent = inv ? String(inv.money) : '';
    el('ctau').textContent = inv ? String(inv.tau || 0) : '';   // 물방울 칸: Tau (시그너스 돈)
    for (const b of document.querySelectorAll('.stb')) { b.classList.toggle('can', stat.bonus > 0); }
  }
  for (const b of document.querySelectorAll('.stb')) b.onclick = () => { if (stat && stat.bonus > 0) send({ t: 'bonus', stat: b.dataset.s }); };
  // 오른쪽 단추: 보너스가 10 이상이면 0x106 을 열 번 보낸다 (Zeus 클라이언트 CxDXCButtonAddon::OnRButtonUp 이 +0x208 을 세우고,
  //   스탯 단추 처리 0x10081200 이 그것을 보면 열 번 보낸다. 10 미만이면 아무 일 없음)
  for (const b of document.querySelectorAll('.stb')) b.oncontextmenu = ev => { ev.preventDefault(); if (stat && stat.bonus >= 10) for (let i = 0; i < 10; i++) send({ t: 'bonus', stat: b.dataset.s }); };
  setInterval(drawChr, 250);

  // 상점 창: 여섯 칸 × 네 줄. Buy = 상점이 파는 물건, Sell = 내 소지품 중 상점이 사 주는 물건
  //  특수 상점(35)은 내구도(b8)까지 같아야 사 준다 (CShopManager::FindItem). 파는 값은 서버가 보내는 값 >> 2 (ProcessGetShopBuyList 0x42a37e)
  function shopList() {
    if (shopMode === 'buy') return shop.items.filter(q => q.sells).map(q => ({ ...q, n: q.n < 0 ? 1 : q.n, stock: q.n }));
    return inv.items.map((it, slot) => { const q = shop.items.find(s => s.k === it.k && s.i === it.i && s.buys && (s.b8 === undefined || s.b8 === it.b8)); return q ? { ...it, slot, price: Math.floor(q.price / shop.div) } : null; }).filter(Boolean);
  }
  function drawShop() {
    if (!shop) return;
    const box = el('shopcells'); box.innerHTML = ''; const list = shopList();
    const rows = Math.max(4, Math.ceil(list.length / 6)); shopTop = Math.max(0, Math.min(shopTop, rows - 4));
    el('sbAct').style.backgroundImage = `url(assets/int/${shopMode === 'buy' ? 158 : 157}.png)`;
    let cur = null;
    for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) {
      const it = list[(shopTop + r) * 6 + c]; if (!it) continue;
      const key = shopMode === 'buy' ? it.idx : it.slot, e = cell(it, 23 + c * 40, 40 + r * 40, key === shopSel, true);
      if (key === shopSel) cur = it;
      e.onclick = () => { shopSel = key; drawShop(); };
      // 두 번 누르면 1개 확인 (0x28 사기 / 0x29 팔기, 예·아니오 0x31), 오른쪽 단추는 개수 묻기 (0x26 / 0x27, 입력 0x32) (0x10092850, 0x100929f0)
      e.ondblclick = () => { shopSel = key; drawShop(); msgBox(fmtC(M0(shopMode === 'buy' ? 0x28 : 0x29), it.name, it.price), ['yes', 'no'], y => { if (y) deal(key, 1); }); };
      e.oncontextmenu = ev => { ev.preventDefault(); shopSel = key; drawShop(); shopAsk(key); };
      box.appendChild(e);
    }
    arrow(box, 270, 38, () => { shopTop--; drawShop(); }); arrow(box, 270, 176, () => { shopTop++; drawShop(); });
    // 고른 물건 (0x10092ca0): +0x6d0 이름(+8), +0x7ec 취급 가격(0x4e), +0x908 남은 수량(0x4f, 제한 없음 0x50) / 소지 수량(0x51),
    //   +0xa24 설명(+0xc), +0xb40 요건(0x53), +0xc5c 능력치. 고르지 않으면 비운다
    shText(cur ? [cur.name, fmtC(M0(0x4e), cur.price), shopMode === 'buy' ? M0(0x4f) + (cur.stock < 0 ? M0(0x50) : String(cur.stock)) : fmtC(M0(0x51), cur.n), cur.desc || '', reqText(cur), statText(cur)] : []);
  }
  const deal = (key, n) => send(shopMode === 'buy' ? { t: 'buy', idx: key, n } : { t: 'sell', slot: key, n });
  const shText = a => { for (let k = 0; k < 6; k++) el('shT' + k).textContent = a[k] || ''; };
  // 고른 물건의 개수 묻기 (상점 0x26 / 0x27, 입력 0x32)
  function shopAsk(key) {
    const it = shopList().find(q => (shopMode === 'buy' ? q.idx : q.slot) === key); if (!it) return;
    msgBox(fmtC(M0(shopMode === 'buy' ? 0x26 : 0x27), it.name), ['ok', 'cancel'], (y, v) => { if (!y) return; const n = Math.floor(Number(v)); if (n >= 1) deal(key, n); else msgBox(M0(0x2a), ['ok']); }, true);
  }
  // 창의 단추 (WM_COMMAND 2 → 0x10092470 사기, 3 → 0x10092590 팔기; 교환소 2 → 0x1007bef0): 고른 물건의 개수를 묻는다. 고른 것이 없으면 아무 일도 없다
  el('sbAct').onclick = () => { if (exch) { const it = exch.items.find(q => q.id === exSel); if (it) exchBuyAsk(it, true); return; } if (shopSel >= 0) shopAsk(shopSel); };

  // 거래소: 상점과 같은 창(여섯 칸 × 네 줄)을 쓴다. Buy = 올라온 물건, Sell = 내 소지품에서 골라 올리기
  //  목록은 서버가 최근 것부터 스물네 건씩 준다 (0x3b9). 끝까지 내려 더 내리면 마지막 건보다 앞선 것을 더 받는다 (FUN_1007c012, 1200 건까지)
  let exch = null, exMode = 'buy', exTop = 0, exSel = -1, exAsked = 0;
  function exchReload() { exch.items = []; exAsked = 0; send({ t: 'exchlist', from: 0 }); drawExch(); }
  function exchMore() {
    const last = exch.items[exch.items.length - 1]; if (!last || exch.items.length >= 1200 || exAsked === last.id) return;
    exAsked = last.id; send({ t: 'exchlist', from: last.id });
  }
  // 두 번 누르면 1개 확인 (0x28, 예·아니오 0x31: 0x1402 → 0x1007c200), 오른쪽 단추는 개수 묻기 (0x26, 입력 0x32: 0x1403 → 0x1007bef0). 1 ~ 남은 수가 아니면 0x2a
  function exchBuyAsk(it, many) {
    if (!many) { msgBox(fmtC(M0(0x28), it.name, it.price), ['yes', 'no'], y => { if (y) send({ t: 'exchbuy', id: it.id, n: 1 }); }); return; }
    msgBox(fmtC(M0(0x26), it.name), ['ok', 'cancel'], (y, v) => {
      if (!y) return; const n = Math.floor(Number(v));
      if (n >= 1 && n <= it.n) send({ t: 'exchbuy', id: it.id, n }); else msgBox(M0(0x2a), ['ok']);
    }, true);
  }
  function drawExch() {
    if (!exch) return;
    const box = el('shopcells'); box.innerHTML = '';
    const list = exMode === 'buy' ? exch.items.map(q => ({ ...q, key: q.id })) : inv.items.map((it, slot) => ({ ...it, key: slot }));
    const rows = Math.max(4, Math.ceil(list.length / 6)); exTop = Math.max(0, Math.min(exTop, rows - 4));
    el('sbAct').style.backgroundImage = 'url(assets/int/158.png)';
    let cur = null;
    for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) {
      const it = list[(exTop + r) * 6 + c]; if (!it) continue;
      const e = cell(it, 23 + c * 40, 40 + r * 40, it.key === exSel, true); if (it.key === exSel) cur = it;
      e.onclick = () => { exSel = it.key; drawExch(); };
      e.ondblclick = () => { exSel = it.key; drawExch(); if (exMode === 'buy') exchBuyAsk(it, false); };
      e.oncontextmenu = ev => { ev.preventDefault(); exSel = it.key; drawExch(); if (exMode === 'buy') exchBuyAsk(it, true); };
      box.appendChild(e);
    }
    arrow(box, 270, 38, () => { exTop--; drawExch(); });
    arrow(box, 270, 176, () => { if (exMode === 'buy' && exTop >= rows - 4) exchMore(); exTop++; drawExch(); });
    // 고른 물건 (0x1007c610): +0x4c8 이름, +0x5e4 가격(0xa9), +0x700 수량(0xaa + "%u"), +0x81c 판 사람·살 수 있는 사람(0xab, 비면 0xac), +0x938 요건(0x53), +0xa54 능력치
    shText(cur && exMode === 'buy' ? [cur.name, fmtC(M0(0xa9), cur.price), M0(0xaa) + cur.n, fmtC(M0(0xab), cur.seller, cur.buyer || M0(0xac)), reqText(cur), statText(cur)] : []);
  }
  // 첫 메뉴: 그림의 줄을 누른다 (줄 높이는 그림에서 잰 값 18·17·18 …). 고른 뒤에 큰 창을 연다
  function topMenu(img, h, rows, pick) {
    const w = el('winTop'); w.style.background = `url(assets/int/${img}.png)`; w.style.height = h + 'px'; w.innerHTML = '';
    rows.forEach(([y0, y1, k]) => { const r = document.createElement('div'); r.style.cssText = `position:absolute;left:4px;width:58px;top:${y0}px;height:${y1 - y0}px;cursor:pointer`; r.onclick = () => { w.style.display = 'none'; pick(k); }; w.appendChild(r); });
    w.style.display = 'block';
  }
  function showExch() { el('winShop').style.display = 'block'; if (el('winInv').style.display !== 'block') toggle('winInv'); drawExch(); }
  function openExch(m) {
    closeShop(true); exch = { ...m, items: [] }; exSel = -1; exTop = 0; el('winShop').style.display = 'none';
    topMenu(305, 76, [[3, 21, 'buy'], [21, 38, 'sell'], [38, 56, 'repay'], [56, 73, 'cancel']], k => {
      if (k === 'cancel') { closeExch(true); return; }
      if (k === 'repay') { send({ t: 'exchrepay' }); return; }      // 정산은 창을 열지 않는다 (0x1007ee30)
      if (k === 'sell') { openXs(); return; }
      exMode = 'buy'; exSel = -1; exTop = 0; exchReload(); showExch();
    });
  }
  // 교환소에 올리기 (iw-bu-ba 창 0xbccd4, FUN_1007d5b0): 위 글줄은 도움말 (0xad, 마우스가 칸 위면 0xae·0xaf·0xb0), 아이템 칸, 살 사람, 낱개 가격, OK·Cancel
  //  Sell 을 누르면 이 창이 바로 열린다 (0x1007ee00 → 0x1007dc00). 소지품에서 아이템을 끌어 칸에 놓으면 몇 개 팔지 묻는다 (0/0/39, 입력 창 0x30, 1 ~ 가진 수가 아니면 0/0/42)
  //  OK (FUN_1007dda0): 아이템이 없으면 0xa6, 가격이 비면 0xa7, 살 사람이 자기면 0xbf, 가격이 1 ~ 40억이 아니면 0xa8. 살 사람이 비면 누구나 살 수 있다 (0x61)
  let xsItem = null;
  const xsHelp = k => { el('xsname').innerHTML = esc(M0(k)).replace(/\\n|\n/g, '<br>'); };
  function openXs() {
    xsItem = null; el('xsicon').innerHTML = ''; xsHelp(0xad);
    el('xsbuyer').value = ''; el('xsprice').value = ''; el('winXs').style.display = 'block'; el('xsbuyer').focus();
    if (el('winInv').style.display !== 'block') toggle('winInv');
  }
  function closeXs() { el('winXs').style.display = 'none'; xsItem = null; el('xsicon').innerHTML = ''; }
  function xsPut(slot, it) {
    if (typeof slot !== 'number' || !it) return;
    msgBox(M0(0x27).replace('%s', it.name || ''), ['ok', 'cancel'], (y, v) => {
      if (!y) return; const n = Math.floor(Number(v));
      if (!(n >= 1 && n <= (it.n || 1))) { msgBox(M0(0x2a), ['ok']); return; }
      xsItem = { key: slot, it, n }; el('xsicon').innerHTML = ''; el('xsicon').appendChild(cell({ ...it, n }, 0, 0));
    }, true); el('msgin').value = String(it.n || 1); el('msgin').select();
  }
  window.xsDrop = (under, d) => { if (el('winXs').style.display !== 'block' || !el('winXs').contains(under)) return false; xsPut(d.slot, d.it); return true; };
  el('xsicon').onmouseenter = () => xsHelp(0xae); el('xsbuyer').onmouseenter = () => xsHelp(0xaf); el('xsprice').onmouseenter = () => xsHelp(0xb0);
  for (const k of ['xsicon', 'xsbuyer', 'xsprice']) el(k).onmouseleave = () => xsHelp(0xad);
  el('xscancel').onclick = closeXs;
  el('xsok').onclick = () => {
    const err = k => msgBox(M0(k), ['ok']);
    if (!xsItem) return err(0xa6);
    const ps = el('xsprice').value.trim(); if (!ps) return err(0xa7);
    const buyer = el('xsbuyer').value.trim().slice(0, 16); if (buyer && buyer === myName()) return err(0xbf);
    const price = Math.floor(Number(ps)); if (!(price > 0 && price <= 4000000000)) return err(0xa8);
    send({ t: 'exchsell', slot: xsItem.key, n: xsItem.n, price, buyer }); closeXs();
  };
  function exchList(m) {
    if (!exch || m.id !== exch.id) return;
    const have = new Set(exch.items.map(q => q.id)); for (const q of m.items) if (!have.has(q.id) && exch.items.length < 1200) exch.items.push(q);
    drawExch();
  }
  function exchItem(m) {   // 0x3bb: 그 건의 새 수량
    if (!exch || m.id !== exch.id) return; const k = exch.items.findIndex(q => q.id === m.item.id); if (k >= 0) exch.items[k] = m.item; drawExch();
  }
  function exchAsk() { msgBox(M0(0xb1), ['ok', 'cancel'], y => { if (y) send({ t: 'exchcancel' }); }); }   // 0x3bd → 0x3be
  function closeExch(tell) { if (exch && tell) send({ t: 'exchclose' }); exch = null; el('winShop').style.display = 'none'; el('winTop').style.display = 'none'; el('winXs').style.display = 'none'; }
  function openShop(m) {
    shop = m; shopSel = -1; shopTop = 0;
    topMenu(156, 58, [[3, 20, 'buy'], [20, 37, 'sell'], [37, 55, 'cancel']], k => {
      if (k === 'cancel') { closeShop(true); return; }
      shopMode = k; el('winShop').style.display = 'block'; if (el('winInv').style.display !== 'block') toggle('winInv'); drawShop();
    });
  }
  function closeShop(tell) { if (shop && tell) send({ t: 'shopclose' }); shop = null; el('winShop').style.display = 'none'; el('winTop').style.display = 'none'; }

  // 은행 창: 다섯 칸 × 네 줄(스무 칸)과 맡긴 돈
  function drawBank() {
    if (!bank) return;
    const box = el('bankcells'); box.innerHTML = ''; el('bankmoney').textContent = '     ' + String(bank.money >>> 0).padStart(10);
    // 칸 두 번 누르기(0x1402 종류 9) 또는 아이템 창으로 끌기(0x1406 9 → 1·3): 0/0/0x46 "몇 개를 찾으시겠습니까 ?" (메시지 창 종류 0x16)
    bank.items.forEach((it, slot) => { if (!it) return; const e = cell(it, (slot % 5) * 40, Math.floor(slot / 5) * 40); e.ondblclick = () => bankGetAsk(slot);
      e.onpointerdown = ev => { if (ev.button === 0) dragStart(ev, 'b' + slot, it); }; box.appendChild(e); });
  }
  // 수·금액 묻기: 원작 메시지 창(입력칸) 으로. 처음 값은 최대값
  // 끌어 화면에 놓기 (원작 Main.dll): 아이템 창에서 누른 채 끌어 놓으면 창이 놓은 자리의 창에 메시지 0x1710 을 보낸다 (0x100988ce).
  //  게임 화면이 받으면 (0x10019fd0) 그 자리에 사람이 있으면 건네기, 없으면 그 칸에 버리기. 언제나 수를 묻는다:
  //  버리기 0/0/17 아이템·19 돈·436 시그, 건네기 18·20·437. 0 이하이거나 가진 것보다 많으면 0/0/42 (0x10088667, 0x1008877f)
  let drag = null;
  function dragStart(ev, slot, it, q) {
    const sx = ev.clientX, sy = ev.clientY;
    const move = e => {
      if (!drag && Math.hypot(e.clientX - sx, e.clientY - sy) < 6) return;
      if (!drag) { drag = { slot, it, q }; window.cursorDrag && window.cursorDrag(it); }   // 끄는 동안 커서 종류 6 과 아이템 그림 (0x100987b6)
    };
    const up = e => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up);
      if (!drag) return; const d = drag; drag = null; window.cursorDrag && window.cursorDrag(null);
      const under = document.elementFromPoint(e.clientX, e.clientY);
      tradeDrop.x = e.clientX; tradeDrop.y = e.clientY;
      if (under && tradeDrop(under, d)) return;
      if (typeof d.slot === 'string' && d.slot[0] === 'q') return;
      if (typeof d.slot === 'string' && d.slot[0] === 'e') { if (under && el('winInv').contains(under)) send({ t: 'unequip', slot: Number(d.slot.slice(1)) }); return; }
      if (under && typeof d.slot === 'number' && el('winEq').style.display === 'block' && el('winEq').contains(under)) { send({ t: 'equipdrag', slot: d.slot }); return; }
      if (under && bankOut(under, d)) return;
      if (under && bankDrop(under, d)) return;
      if (under && window.safeDrop && window.safeDrop(under, d)) return;
      if (under && window.xsDrop && window.xsDrop(under, d)) return;
      if (under && window.wkDrop && window.wkDrop(under, d)) return;
      if (under && el('winPost2').contains(under) && post.drop(d)) return;
      if (under && growth && el('grslot').contains(under) && typeof d.slot === 'number') { growth.slot = d.slot; growth.it = d.it; drawGrowth(); send({ t: 'growthput', slot: d.slot }); return; }   // 성장 창 칸에 놓기 → 0x4be
      if (!under || under.id !== 'cv' || !window.dropTarget) return;
      const at = window.dropTarget(e.clientX, e.clientY); if (!at) return;
      const max = d.slot === 'money' ? inv.money : d.slot === 'tau' ? (inv.tau || 0) : (d.it.n || 1);
      const q = at.name ? { item: 18, money: 20, tau: 437 } : { item: 17, money: 19, tau: 436 };
      const key = d.slot === 'money' || d.slot === 'tau' ? d.slot : 'item';
      msgBox(M0(q[key]), ['ok', 'cancel'], (y, v) => {
        if (!y) return; const n = Math.floor(Number(v));
        if (!(n >= 1) || n > max) { msgBox(M0(42), ['ok']); return; }
        send(at.name ? { t: 'give', name: at.name, what: d.slot, n } : { t: 'drop', what: d.slot, n, x: at.x, y: at.y, z: at.z });
      }, true);
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  }
  // 돈·Tau 도 끌어 놓을 수 있다 (원작 창 종류 4 돈, 0x13 시그)
  for (const [id, what] of [['cmoney', 'money'], ['ctau', 'tau']]) { const e = el(id); if (e) { e.style.pointerEvents = 'auto'; e.style.cursor = 'grab'; e.onpointerdown = ev => { if (ev.button === 0 && inv && !shop && !exch && (what === 'money' ? inv.money : inv.tau) > 0) dragStart(ev, what, { k: 5, i: what === 'money' ? 0 : 2, n: 1, icon: 0, name: '' }); }; } }
  function ask(msg, max, cb) { msgBox(msg, ['ok', 'cancel'], (y, v) => { const n = Math.floor(Number(v)); if (y && n >= 1) cb(Math.min(n, max)); }, true); el('msgin').value = String(max); el('msgin').select(); }
  // 창고 수 묻기: 입력칸은 비어서 열리고 (0x100879ba~), OK 에서 0 이거나 최대보다 크면 0/0/0x2a (0x100885a0 종류 0x14~0x17)
  function askAmt(code, max, cb) { msgBox(M0(code), ['ok', 'cancel'], (y, v) => { if (!y) return; const n = parseInt(v, 10) >>> 0; if (!n || n > max) { msgBox(M0(0x2a), ['ok']); return; } cb(n); }, true); }
  function bankGetAsk(slot) { const it = bank && bank.items[slot]; if (it) askAmt(0x46, it.n || 1, n => send({ t: 'bankget', slot, n })); }
  function bankMoneyGetAsk() { if (bank) askAmt(0x45, bank.money >>> 0, n => send({ t: 'bankmoney', n, put: 0 })); }
  // 돈 칸 두 번 누르기(0x1402 종류 8) 또는 캐릭터 창 돈 칸으로 끌기(0x1406 8 → 4): 0/0/0x45 (종류 0x14)
  el('bankmcell').ondblclick = bankMoneyGetAsk;
  el('bankmcell').onpointerdown = ev => { if (ev.button === 0 && bank) dragStart(ev, 'bmoney', { k: 5, i: 0, n: 1, icon: 0, name: '' }); };
  // 창고로 놓기 (0x1406): 캐릭터 창 돈(4) → 돈 칸(8) 0/0/0x43 (종류 0x15), 아이템 창(1·3) → 아이템 칸(9) 0/0/0x44 (종류 0x17)
  function bankDrop(under, d) {
    if (!bank || !el('winBank').contains(under)) return false;
    if (d.slot === 'money' && el('bankmcell').contains(under)) { askAmt(0x43, inv.money >>> 0, n => send({ t: 'bankmoney', n, put: 1 })); return true; }
    if (typeof d.slot === 'number' && el('bankcells').contains(under)) { const slot = d.slot; askAmt(0x44, d.it.n || 1, n => send({ t: 'bankput', slot, n })); return true; }
    return true;
  }
  function bankOut(under, d) {
    if (!bank) return false;
    if (d.slot === 'bmoney') { if (el('cmoney') && el('cmoney').contains(under)) bankMoneyGetAsk(); return true; }
    if (typeof d.slot === 'string' && d.slot[0] === 'b') { if (el('winInv').contains(under)) bankGetAsk(Number(d.slot.slice(1))); return true; }
    return false;
  }
  function openBank(m) { bank = { ...m, name: m.name || (bank && bank.name) }; el('winBank').style.display = 'block'; if (el('winInv').style.display !== 'block') toggle('winInv'); drawBank(); }
  function closeBank(tell) { if (bank && tell) send({ t: 'bankclose' }); bank = null; el('winBank').style.display = 'none'; }

  // ---------- 성장 창 ----------
  // 열면 (0x4bd) 글 0/0/0x1d9, 아이템을 칸에 놓으면 서버가 필요 경험치를 알리고 (0x4bf) 글 0/0/0x1d1 에 넣는다.
  // OK: 내 경험치가 모자라면 0/0/0x1dc (서버에 보내지 않음, 0x1002e450), 아니면 0x4c0. 취소·닫기 0x4c2.
  // 결과 (0x4c1): 2 → 0x1d3, 1 → 0x1d4, 0 → 0x1d5 를 보이고 창을 닫는다
  let growth = null;
  function drawGrowth() {
    const s = el('grslot'); s.innerHTML = '';
    if (growth && growth.it) { const c = cell(growth.it, 0, 0, false, true); c.style.left = '0'; c.style.top = '0'; s.appendChild(c); }
    el('grtext').textContent = growth && growth.need !== undefined ? M0(0x1d1).replace(/%[a-z]*u|%[a-z]*d/, growth.need.toLocaleString()) : M0(0x1d9);
  }
  function growthMsg(m) {
    if (m.a === 'open') { growth = { slot: -1 }; el('winGrowth').style.display = 'block'; if (el('winInv').style.display !== 'block') toggle('winInv'); drawGrowth(); return; }
    if (m.a === 'need') { if (growth) { growth.need = m.need; growth.slot = m.slot; drawGrowth(); } return; }
    if (m.a === 'result') { msgBox(M0(m.res === 2 ? 0x1d3 : m.res === 1 ? 0x1d4 : 0x1d5), ['ok']); }
    growth = null; el('winGrowth').style.display = 'none';
  }
  el('grok').onclick = () => {
    if (!growth || growth.slot < 0 || growth.need === undefined) return;
    if (stat && stat.exp < growth.need) { msgBox(M0(0x1dc), ['ok']); return; }
    send({ t: 'growthtry', slot: growth.slot });
  };
  el('grno').onclick = () => { if (growth) send({ t: 'growthcancel' }); growth = null; el('winGrowth').style.display = 'none'; };
  for (const b of [el('grok'), el('grno')]) { b.onmousedown = () => { b.style.backgroundPosition = '0 -20px'; }; b.onmouseup = b.onmouseleave = () => { b.style.backgroundPosition = '0 0'; }; }

  // ---------- 기술 창 (F5) ----------
  // 그림 iw-sk-ba(80). 위 줄 일반 기술, 아래 줄 특수 기술, 한 줄에 3칸, 양 끝 화살표로 넘긴다. 아래쪽은 설명 칸.
  // 원작 Create 0x10094710: 닫기 iw-cl-bu (208,0)-(232,22). 칸 묶음 0x100992a0 두 개 (37,28)-(192,62)·(37,81)-(192,115),
  //   칸은 묶음 안 (0,0)·(53,0)·(106,0), 50×35. 화살표 단추 18×35: 왼쪽 iw-sk-b1 (16,28)·(16,81), 오른쪽 iw-sk-b2 (196,28)·(196,81).
  //   화살표 그림은 18×70 두 칸. 단추 그림 0(마우스 위) = 아래 칸 (y 0x23), 1(누름)·3(보통) = 위 칸 (ExStage 단추 상태, docs/login_ui_notes.md)
  // 기술 그림은 기술 정보의 d 번 인터페이스 그림(sk-xx-nn, 50×105)으로, 35줄씩 위에서부터 보통·강조·사용 불가 세 모양이다.
  // 이름·설명은 Message.ctf 의 묶음 2, 분류 = 기술 정보 c, 번호 = b ("이름@설명").
  const SK_CELL_X = [37, 90, 143], SK_ROW_Y = [28, 81];
  let skTop = 0, skTop2 = 0, skInfo = null, msgs = null, skShow = 0;
  fetch('data/skills.json').then(r => r.json()).then(j => { skInfo = j; drawSk(); }).catch(() => {});
  fetch('assets/messages.json').then(r => r.json()).then(j => { msgs = j; drawSk(); }).catch(() => {});
  function skText(id) {
    const s = skInfo && skInfo[id], t = s && msgs && msgs[2] && msgs[2][s.c] && msgs[2][s.c][s.b];
    if (!t) return { name: '기술 ' + id, desc: '' };
    const [name, desc = ''] = t.split('@');
    return { name, desc };
  }
  function skIcon(id, state) {
    const s = skInfo && skInfo[id]; if (!s) return '';
    return `background:url(assets/int/${s.d}.png) 0 -${state * 35}px`;
  }
  // 쓸 수 없는 기술 (흐리게): 일반 기술은 마력이 모자라거나(값 k, 10억 이상이면 최대 마력의 %) 명성이 모자랄 때,
  //   특수 기술은 DP 가 가득 차지 않았을 때 (Main.dll 0x10099c20, 0x1001bc78~). 고르면 0/0/0xb8 명성, 아니면 0/0/0x3f "MP"·"DP" (0x10011f60~)
  function skBlock(id) {
    const s = skInfo && skInfo[id]; if (!s || !stat) return 0;
    if (s.a) return stat.maxDp && stat.dp === stat.maxDp ? 0 : 2;
    const k = s.k, mp = stat.mp || 0, mpPct = stat.maxMp ? Math.floor(mp * 100 / stat.maxMp) : mp;
    const lowMp = k < 1e9 ? k > mp : mpPct < k - 1e9;
    const f = stat.fame || 0, h = s.h || 0, lowFame = f * h < 0 || Math.abs(f) < Math.abs(h);
    return lowFame ? 1 : lowMp ? 2 : 0;
  }
  function skBlockMsg(id) {
    const b = skBlock(id); if (!b) return false;
    const s = skInfo[id];
    log(esc(b === 1 ? M0(0xb8) : M0(0x3f).replace('%s', s.a ? 'DP' : 'MP')), 'sys'); return true;
  }
  function drawSk() {
    if (el('winSk').style.display !== 'block' || !stat) return;
    const list = stat.skills || [], sel = typeof skillSel !== 'undefined' ? skillSel : 0;
    if (skTop > Math.max(0, list.length - 3)) skTop = Math.max(0, list.length - 3);
    let h = '';
    for (let i = 0; i < 3; i++) {
      const id = list[skTop + i]; if (!id) continue;
      h += `<div class="skc" data-sk="${id}" style="left:${SK_CELL_X[i]}px;top:${SK_ROW_Y[0]}px;${skIcon(id, skBlock(id) ? 2 : id === sel ? 1 : 0)}"></div>`;
    }
    // 특수 기술: DP 가 가득 차야 쓸 수 있다. 덜 찼으면 사용 불가 모양
    const sp = stat.special ? [stat.special] : [];
    if (skTop2 > Math.max(0, sp.length - 3)) skTop2 = Math.max(0, sp.length - 3);
    for (let i = 0; i < 3; i++) {
      const id = sp[skTop2 + i]; if (!id) continue;
      h += `<div class="skc" data-sk="${id}" style="left:${SK_CELL_X[i]}px;top:${SK_ROW_Y[1]}px;${skIcon(id, skBlock(id) ? 2 : id === sel ? 1 : 0)}"></div>`;
    }
    for (const [r, y] of SK_ROW_Y.entries())
      h += `<div class="ska" data-r="${r}" data-d="-1" style="left:16px;top:${y}px;background-image:url(assets/int/78.png)"></div><div class="ska" data-r="${r}" data-d="1" style="left:196px;top:${y}px;background-image:url(assets/int/79.png)"></div>`;
    el('skcells').innerHTML = h;
    // 글 칸 (0x10095560): 누른 기술의 이름 (11,126)-(218,141) 0xffff, skill00 의 +0x2c(m) 가 0 이 아니면 0/0/0x58 " (대상 지정)" 을 붙인다. 설명 (11,140)-(218,189) 0xc8c8c8
    const t = skShow ? skText(skShow) : null;
    el('skT0').textContent = t ? t.name + (skInfo && skInfo[skShow] && skInfo[skShow].m ? M0(0x58) : '') : '';
    el('skT1').textContent = t ? String(t.desc || '').replace(/\\n/g, '\n') : '';
  }
  el('winSk').addEventListener('click', e => {
    const a = e.target.closest('.ska'); if (a) { if (a.dataset.r === '1') skTop2 = Math.max(0, skTop2 + Number(a.dataset.d)); else skTop = Math.max(0, skTop + Number(a.dataset.d)); drawSk(); return; }
  });
  // 원작 도움말: 기술 창에서 두 번 누르거나 오른쪽 단추로 누르면 그 기술이 빠른 메뉴에 올라간다 (Message.ctf 1/1/126~143)
  const pickSk = e => { const c = e.target.closest('.skc'); if (!c || c.dataset.sp) return false; selectSkill(Number(c.dataset.sk)); return true; };
  // 두 번 클릭: 대상이 필요 없는 기술은 바로 쓰고, 필요한 기술은 골라 둔다
  el('winSk').addEventListener('dblclick', e => { if (!pickSk(e)) return; if (isSelfSkill(skillSel) && !skBlockMsg(skillSel)) useSelfSkill(skillSel); });
  el('winSk').addEventListener('contextmenu', e => { e.preventDefault(); pickSk(e); });
  // 끌어다 놓기: 기술 그림을 맵 위 대상(또는 자리)에 놓으면 그 기술을 쓴다 (원작 도움말 1/1/132~135)
  el('winSk').addEventListener('pointerdown', ev => {
    const c = ev.target.closest('.skc'); if (!c || ev.button !== 0) return;
    const id = Number(c.dataset.sk), sx = ev.clientX, sy = ev.clientY; let g = null;
    const move = e => {
      if (!g && Math.hypot(e.clientX - sx, e.clientY - sy) < 6) return;
      if (!g) { g = document.createElement('div'); g.style.cssText = `position:fixed;width:35px;height:35px;pointer-events:none;z-index:99;opacity:.85;${skIcon(id, 0)}`; el('stage').appendChild(g); }
      const p = window.toStage(e.clientX, e.clientY); g.style.left = (p.x - 17) + 'px'; g.style.top = (p.y - 17) + 'px';
    };
    const up = e => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up);
      if (!g) return; g.remove();
      const under = document.elementFromPoint(e.clientX, e.clientY);
      if (under && under.id === 'cv' && window.skillDrop) window.skillDrop(id, e.clientX, e.clientY);
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  });
  // 칸을 누르면(WM_LBUTTONDOWN → 0x2700 → 0x2400) 글 칸에 그 기술을 쓴다
  el('winSk').addEventListener('pointerdown', e => { const c = e.target.closest('.skc'); if (c && e.button === 0) { skShow = Number(c.dataset.sk); drawSk(); } }, true);
  // 칸 위에 마우스가 있으면 기술 이름을 마우스 위 20 에 띄운다 (0x2411 → +0xee4, 그리기 0x10095640: 색 0x80ffff, 마우스 − (바이트 수 × 7/2, 20 + 5))
  el('winSk').addEventListener('mousemove', e => {
    const c = e.target.closest('.skc'), box = el('itag');
    if (!c || window.cursorDragging) { if (box.dataset.sk) { box.style.display = 'none'; delete box.dataset.sk; } return; }
    const t = skText(Number(c.dataset.sk)).name, n = bytesOf(t);
    box.innerHTML = ''; const d = document.createElement('div'); d.textContent = t;
    const p = window.toStage(e.clientX, e.clientY);
    d.style.cssText = `position:fixed;left:${p.x - Math.floor(n * 7 / 2)}px;top:${p.y - 25}px;color:#ffff80;background:#000032;text-shadow:none`;   // 바탕 0x320000 (글 바탕 채우기) box.appendChild(d);
    box.dataset.sk = '1'; box.style.display = 'block';
  });
  el('winSk').addEventListener('mouseleave', () => { const box = el('itag'); if (box.dataset.sk) { box.style.display = 'none'; delete box.dataset.sk; } });
  // 대상을 고르지 않는 기술: 기술 칸 m (+0x2c) 이 0 (Main.dll 0x1001ac2f·0x1001213e·0x1001b029). m 이 0 이 아니면 이름 뒤에 0/0/0x58 '(대상 지정)' (0x100955a1)
  const isSelfSkill = id => !!(skInfo && skInfo[id] && skInfo[id].m === 0 && skInfo[id].l < 10000);
  const isAreaSkill = id => !!(skInfo && skInfo[id] && skInfo[id].m === 0 && skInfo[id].l >= 10000);
  // 원작에는 걸린 효과를 글로 늘어놓는 목록이 없다. 효과는 캐릭터 머리 위 상태 그림으로 보인다 (client.js drawSt, Main.dll 0x1003b520)
  function drawFx() {}

  function drawQuickSkill() {
    for (let k = 0; k < 2; k++) {
      const id = typeof qsk !== 'undefined' ? qsk[k] : 0, c = el('qksk' + k); if (!c) continue;
      c.style.cssText = `position:absolute;left:${351 + 58 * k}px;top:15px;width:50px;height:35px;` + (id ? skIcon(id, skBlock(id) ? 2 : 0) : '');
    }
  }

  // ---------- 원작 막대(스크롤) 그림 ----------
  // 위 단추 iw-it-s1·아래 단추 iw-it-s2 (17×17 두 칸: 보통·누름), 길 그림(창마다), 손잡이 iw-it-s4 18×9 (Main.dll 우편함 0x1008d23a~0x1008d602, 우편 0x1008ed6d~0x1008f114)
  function imgScroll(win, target, x, y, h, track) {
    target.style.scrollbarWidth = 'none';
    const bar = document.createElement('div'); bar.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:17px;height:${h}px;background:url(assets/int/${track}.png) no-repeat`;
    const up = document.createElement('div'); up.className = 'pbtn'; up.style.cssText += 'left:0;top:0;width:17px;height:17px;background-image:url(assets/int/67.png)';
    const dn = document.createElement('div'); dn.className = 'pbtn'; dn.style.cssText += `left:0;top:${h - 17}px;width:17px;height:17px;background-image:url(assets/int/68.png)`;
    const th = document.createElement('div'); th.style.cssText = 'position:absolute;left:0;width:18px;height:9px;background:url(assets/int/70.png)';
    bar.append(up, dn, th); win.appendChild(bar);
    const sync = () => { const span = target.scrollHeight - target.clientHeight; th.style.top = (17 + (span > 0 ? Math.round((h - 34 - 9) * target.scrollTop / span) : 0)) + 'px'; };
    up.onclick = () => { target.scrollTop -= 16; sync(); }; dn.onclick = () => { target.scrollTop += 16; sync(); };
    target.addEventListener('scroll', sync); new MutationObserver(sync).observe(target, { childList: true, subtree: true, characterData: true }); target.addEventListener('input', sync);
    sync(); return sync;
  }
  setTimeout(() => { imgScroll(el('winPost'), el('pxlist'), 465, 36, 200, 165); imgScroll(el('winPost2'), el('xwbody'), 364, 73, 166, 167); });
  // ---------- 도움말 창 (Main.dll 0x10081900 만들기, 0x10082410 글 채우기) ----------
  // 글은 Message 그룹 1: 0 = 로그인 도움말, 1 = 게임 도움말. 0번 줄이 제목, 1번부터 ':EOF' 줄 앞까지가 본문.
  // 창 위치는 원작 기본값 (Main.dll 0x10007480 의 GetProfileInt "Help" l·t = 208,130). 글 색은 COLORREF 로 읽었다 (본문 0x91d7ff, 제목 0xffff)
  let helpTop = 0, helpLines = [];
  function openHelp(sec) {
    const g = msgs && msgs[1] && msgs[1][sec]; if (!g) return;
    el('helptitle').textContent = g[0] || ''; helpLines = [];
    for (let i = 1; g[i] !== undefined && g[i] !== ':EOF'; i++) helpLines.push(g[i]);
    helpTop = 0; drawHelp(); const w = el('winHelp'); w.style.display = 'block'; marks();
  }
  const HELP_ROWS = 13;   // MultiEdit 줄 수: 글꼴 높이 12, 줄 사이 2 → 12 + 14k ≤ 185 (ExStage CxDXCMultiEdit::Create 0x10013810)
  function drawHelp() {
    helpTop = Math.max(0, Math.min(helpTop, helpLines.length - HELP_ROWS));
    el('helptext').textContent = helpLines.slice(helpTop, helpTop + HELP_ROWS).join('\n');
    const span = Math.max(1, helpLines.length - HELP_ROWS); el('helpth').style.top = (17 + Math.round((192 - 17 - 8) * helpTop / span)) + 'px';
  }
  document.addEventListener('click', e => {
    const t = e.target; if (!t || !t.id) return;
    if (t.id === 'helpcl') el('winHelp').style.display = 'none';
    else if (t.id === 'helpup') { helpTop--; drawHelp(); } else if (t.id === 'helpdn') { helpTop++; drawHelp(); }
  });
  document.addEventListener('wheel', e => { if (el('winHelp') && el('winHelp').style.display === 'block' && e.target.closest && e.target.closest('#winHelp')) { helpTop += e.deltaY > 0 ? 3 : -3; drawHelp(); } });
  // ---------- 이벤트 대본 ----------
  const WINID = id => id === 'skill' ? 'winSk' : id;
  function closeWin(id) { id = WINID(id); if (id && el(id) && el(id).style.display === 'block') toggle(id); }
  function openWin(id) { id = WINID(id); if (id && el(id) && el(id).style.display !== 'block') toggle(id); }
  // 선택지 창 ("Choose" 164,315 · 471×170, Main.dll 0x10007d52): 바탕 im-qs-ba, 줄 다섯은 단추 im-qs-bu (보통 0~25, 눌림 25~50).
  //   줄 사각형 (17,18)-(453,43), (17,45)-(453,69), (17,71)-(453,97), (17,99)-(453,123), (17,125)-(453,151) (0x10079876~0x10079b4f)
  // 대화 기록 창 (History, iw-hi-ba 400×250, 원작 위치 397,317, Main.dll 0x10082870): 글 칸 (23,12)~(358,215) 은 MultiEdit 여섯 개가 겹쳐 있고
  //   한 번에 하나만 보인다 (0x10084260). 종류마다 한 칸, 한 색: 1·7 일반 흰색, 2 외침 0xffff, 3 귓속말 0xff8000, 4 그룹 0xff00, 5 군단 0x99ff, 6 시스템 0xff.
  //   아래 단추 System iw-sy-bu (36,220) → 6, Shout iw-so-bu (96) → 2, Whisper iw-ws-bu (147) → 3, Group iw-go-bu (216) → 4, Army iw-am-bu (272) → 5.
  //   눌린 단추를 다시 누르면 일반(1) 로 돌아간다 (0x10083d80~). 막대 (360,13)-(376,214) iw-hi-s3.
  //   한 줄에 335 / 'A' 폭 바이트까지, 남는 글은 다음 줄에 앞에 빈칸 8 개 (시스템은 빈칸 없음) (0x10083fa0)
  const HKIND = { shout: 2, whisper: 3, grp: 4, army: 5, sys: 6 }, HCOLOR = { 1: '#fff', 2: '#ff0', 3: '#0080ff', 4: '#0f0', 5: '#f90', 6: '#f00' };
  const HIST = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] }; let histMode = 1;
  const HIST_W = Math.floor(335 / 6);
  function cutBytes(t, n) { let b = 0, i = 0; for (const ch of t) { const w = ch.charCodeAt(0) > 0x7f ? 2 : 1; if (b + w > n) break; b += w; i += ch.length; } return i; }
  function hist(html, cls) {
    const k = HKIND[String(cls || '').split(' ')[0]] || 1, tmp = document.createElement('div'); tmp.innerHTML = html;
    for (const line of tmp.textContent.split('\n')) {
      const i = cutBytes(line, HIST_W), L = HIST[k]; L.push(line.slice(0, i)); if (i < line.length) L.push((k === 6 ? '' : '        ') + line.slice(i));
      while (L.length > 300) L.shift();
    }
    if (el('winHist').style.display === 'block' && k === histMode) drawHist();
  }
  function drawHist() {
    const box = el('histtext'); if (!box) return;
    const end = box.scrollTop >= box.scrollHeight - box.clientHeight - 2;
    box.style.color = HCOLOR[histMode]; box.textContent = HIST[histMode].join('\n');
    if (end) box.scrollTop = box.scrollHeight;
    for (const b of document.querySelectorAll('#winHist .htab')) b.classList.toggle('on', Number(b.dataset.k) === histMode);
  }
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('#winHist .htab'); if (b) { const k = Number(b.dataset.k); histMode = histMode === k ? 1 : k; el('histtext').scrollTop = 1e9; drawHist(); } });
  setTimeout(() => imgScroll(el('winHist'), el('histtext'), 360, 13, 201, 61));
  // 원작 메시지 창 (iw-me-ba, Main.dll 0x10086e20): 글, 입력칸(선택), 단추 둘 (예/아니오, 확인/취소)
  const M0 = c => (msgs && msgs[0] && msgs[0][0] && msgs[0][0][c] || '').replace(/\\n/g, '\n');
  const fmtC = (t, ...a) => { let k = 0; return t.replace(/%[uds]/g, () => String(a[k] !== undefined ? a[k++] : '')); };
  // 상점(0x10092ca0)·교환소(0x1007c610) 창의 능력치 줄. 분류 6 의 100~194 는 성장 바이트 (0x1d7), 그 밖의 6 은 0xcc,
  //   분류 5 의 0x6f~0x78·0x94·0x95 는 지속 5분, 0x79~0x82·0x96·0x97 은 10분 (0x1cc), 나머지는 0x52 에 여덟 값.
  //   값마다 (v ≥ 0 ? '+' : ' '), |v| (1,900,000,000 을 넘으면 부호 × (|v| − 1,900,000,000)), (그 경우 '%', 아니면 v < 10000 ? ' ' : ''), (v < 0 ? '?' : v < 10000 ? ' ' : '')
  //   소지품 창(0x10085430)은 같은 규칙에 0x1d6·0xcb·0x4c (네 줄)
  function statText(it, inv) {
    const k = it.k, i = it.i;
    if (k === 6) { const g = it.g || []; return i >= 100 && i <= 0xc2 ? fmtC(M0(inv ? 0x1d6 : 0x1d7), g[0] | 0, g[1] | 0, g[2] | 0, g[3] | 0, g[4] | 0) : M0(inv ? 0xcb : 0xcc); }
    if (k === 5 && ((i >= 0x6f && i <= 0x78) || i === 0x94 || i === 0x95)) return fmtC(M0(0x1cc), M0(0x1cd));
    if (k === 5 && ((i >= 0x79 && i <= 0x82) || i === 0x96 || i === 0x97)) return fmtC(M0(0x1cc), M0(0x1ce));
    const a = [];
    for (const v of [it.hp, it.mp, it.atk, it.def, ...(it.v || [0, 0, 0, 0])].map(x => x | 0)) {
      const ab = Math.abs(v), big = ab > 1900000000;
      a.push(v >= 0 ? '+' : ' ', big ? Math.sign(v) * (ab - 1900000000) : ab, big ? '%' : v < 10000 ? ' ' : '', v < 0 ? '?' : v < 10000 ? ' ' : '');
    }
    return fmtC(M0(inv ? 0x4c : 0x52), ...a);
  }
  // 요건 줄 (0x10093740 → 0x53): 쓸 수 있는 캐릭터(0x10093830: 비트 9개 모두거나 0 이면 0x54, 아니면 Message 5/k 를 ',' 로), 레벨, 무게, 근력·정신·민첩·기골
  // 소지품 창 요건 (0x10085dd0 → 0x4d): 캐릭터 글(0x10085ec0)은 비트 0,1,2,3,7,5,6,4,8 순서로 ',' 를 넣고 넷째 앞에 줄바꿈, 끝에 '용'(0x55),
  //   셋 이하면 줄바꿈 하나 더. 비트가 없거나 모두면 0x54 + 줄바꿈
  function invReqText(it) {
    const c = it.cls | 0; let t = '';
    if (!c || (c & 0x1ff) === 0x1ff) t = M0(0x54) + '\n';
    else {
      let n = 0;
      for (const b of [0, 1, 2, 3, 7, 5, 6, 4, 8]) if (c & (1 << b)) { if (t) t += ','; if (n === 3) t += '\n'; t += msgs && msgs[0] && msgs[0][5] && msgs[0][5][b] || ''; n++; }
      t += M0(0x55); if (n <= 3) t += '\n';
    }
    const r = it.reqStat || [];
    return fmtC(M0(0x4d), t, it.req | 0, it.weight | 0, r[0] | 0, r[1] | 0, r[2] | 0, r[3] | 0);
  }
  function reqText(it) {
    const c = it.cls | 0, names = [];
    for (let b = 0; b < 9; b++) if (c & (1 << b)) names.push(msgs && msgs[0] && msgs[0][5] && msgs[0][5][b] || '');
    const who = !c || (c & 0x1ff) === 0x1ff ? M0(0x54) : names.join(',');
    const r = it.reqStat || [];
    return fmtC(M0(0x53), who, it.req | 0, it.weight | 0, r[0] | 0, r[1] | 0, r[2] | 0, r[3] | 0);
  }
  const BTN = { ok: [88, 41], yes: [89, 41], cancel: [85, 45], no: [87, 45] };
  let msgPick = false;
  // pick: 사람을 눌러 이름을 넣을 수 있는 상자 (메시지 상자 종류 8·0x3e)
  function msgBox(text, kinds, cb, input, pick) {
    const box = el('winMsg'); el('msgtext').textContent = text; msgPick = !!pick;
    const inp = el('msgin'); inp.style.display = input ? 'block' : 'none'; inp.value = ''; inp.type = input === 'pw' ? 'password' : 'text';   // 'pw': CxDXCEdit::SetPasswordMode(1)
    [el('msgb1'), el('msgb2')].forEach((b, k) => {
      const kd = kinds[k]; b.style.display = kd ? 'block' : 'none'; if (!kd) return;
      b.style.width = BTN[kd][1] + 'px'; b.style.backgroundImage = `url(assets/int/${BTN[kd][0]}.png)`;
      b.onclick = () => { box.style.display = 'none'; msgPick = false; cb && cb(k === 0, inp.value.trim()); };
    });
    box.style.display = 'block'; if (input) setTimeout(() => inp.focus());
    inp.onkeydown = e => { if (e.key === 'Enter') { e.stopPropagation(); el('msgb1').onclick(); } };
  }
  // 그룹 창 (Main.dll 0x1007f100, 그리기 0x10080220): 그룹장이 맨 위. 멤버마다 60×60 칸, 얼굴은 (5,5) 에 50×50.
  // 체력은 얼굴 위쪽부터 체력/2 픽셀만 보이고 나머지는 빈 얼굴(gr-fa-bl)을 반투명으로 덮는다. 다른 맵에 있는 멤버는 효과를 입혀 그린다.
  // 단추: 칸마다 (48,5) 의 '−' (그룹장은 내보내기·해산, 멤버는 자기 칸에서 나가기), 그룹장 칸 (5,5) 의 '+' (초대). 마우스를 올리면 이름과 맵 이름
  const GFACE = [122, 123, 124, 125, 127, 126, 130, 128, 129, 124];   // 직업 0~9 → gr-fa-pi, az, sa, de, pa, ca, ha, lu, la, sa (0x100800a0)
  let grp = { members: [] }, me = '';
  function setGroup(g, myName) {
    grp = g; me = myName;
    if (g.why) log(esc(M0(g.why)), 'sys');                            // 34 해산, 35 내보내짐, 36 나감
    el('winGroup').style.display = g.members.length ? 'block' : 'none'; drawGroup(); marks();
  }
  function groupMenu() {
    if (!grp.members.length) { msgBox(M0(28), ['yes', 'no'], y => { if (y) send({ t: 'gcreate' }); }); return; }   // 그룹이 없으면 만들지 묻는다
    toggle('winGroup');
  }
  // 다른 맵 멤버 얼굴: 효과 0xfd 에 넘기는 Dfx 0x800 (그림 25·50·100 %, 바탕 0) — 5비트 칸마다 ⌊빨강×25/100⌋, ⌊초록×50/100⌋, 파랑 그대로 (0x1008025a~0x10080294, 0x100803bb)
  const awayFace = new Map();
  function awayURL(no) {
    if (awayFace.has(no)) return awayFace.get(no);
    awayFace.set(no, `assets/int/${no}.png`);
    const img = new Image(); img.onload = () => {
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const a = g.getImageData(0, 0, c.width, c.height), d = a.data, P = [25, 50, 100];
      for (let i = 0; i < d.length; i += 4) if (d[i + 3]) for (let k = 0; k < 3; k++) { const v = Math.floor((d[i + k] >> 3) * P[k] / 100); d[i + k] = (v << 3) | (v >> 2); }
      g.putImageData(a, 0, 0); awayFace.set(no, c.toDataURL()); drawGroup();
    };
    img.src = `assets/int/${no}.png`;
    return awayFace.get(no);
  }
  function drawGroup() {
    const box = el('winGroup'); if (!box) return;
    const lead = grp.leader === me;
    box.innerHTML = ''; box.style.height = grp.members.length * 60 + 'px';
    grp.members.forEach((m, i) => {
      const d = document.createElement('div'); d.className = 'gslot'; d.style.top = i * 60 + 'px';
      const away = m.hp < 0 || m.hp > 100, hp = away ? 100 : m.hp;
      d.innerHTML = `<div class="face" style="background:url(${away ? awayURL(GFACE[m.chr] || 131) : `assets/int/${GFACE[m.chr] || 131}.png`})"></div>`
        + (away ? '' : `<div class="blank" style="top:${5 + Math.floor(hp / 2)}px;height:${50 - Math.floor(hp / 2)}px"></div>`)
        // 마우스가 칸 위에 있으면 (0x100801a0) 이름을 0x80ffff 로 (30, 60i) 에, 맵 이름을 0xff8000 으로 (30 − s, 60i + 12) 에 가운데 맞춰 쓴다.
        //   s = 맵 이름 길이가 15 바이트 이상이면 길이×5 − 70, 아니면 0. 글 그리기 0x1002eaf0/0x1002eab0: 왼쪽 = x − 바이트×7/2, 위 = y − 5
        + (() => { const mn = m.mapName || '', nb = bytesOf(m.name), mb = bytesOf(mn), sh = mb < 15 ? 0 : mb * 5 - 70;
          return `<div class="gtip"><span style="position:absolute;left:${30 - Math.floor(nb * 7 / 2)}px;top:-5px;color:#ffff80;background:#000032">${esc(m.name)}</span><span style="position:absolute;left:${30 - sh - Math.floor(mb * 7 / 2)}px;top:7px;color:#0080ff;background:#000032">${esc(mn)}</span></div>`; })();
      const btn = (x, img, fn) => { const b = document.createElement('div'); b.className = 'gbtn'; b.style.cssText += `left:${x}px;top:5px;background:url(assets/int/${img}.png)`; b.onclick = fn; d.appendChild(b); };
      if (lead || m.name === me) btn(48, 133, () => {
        if (m.name !== me) msgBox(M0(37).replace('%s', m.name), ['yes', 'no'], y => { if (y) send({ t: 'gleave', name: m.name }); });
        else msgBox(M0(lead ? 30 : 31), ['yes', 'no'], y => { if (y) send({ t: 'gleave' }); });
      });
      if (lead && m.name === me) btn(5, 132, () => {
        if (grp.members.length >= 5) { msgBox(M0(32), ['ok']); return; }
        msgBox(M0(33), ['ok', 'cancel'], (y, v) => { if (y && v) send({ t: 'ginvite', name: v }); }, true, true);   // 종류 8 (0x10080c8d)
      });
      box.appendChild(d);
    });
  }
  function groupInvite(leader, cb) { msgBox(leader + M0(29), ['yes', 'no'], y => cb(y)); }
  // 원작 시스템 메시지 (Message.ctf 0/2): %u %d %s 를 차례로 채운다
  function sysText(code, args) {
    const t = msgs && msgs[0] && msgs[0][2] && msgs[0][2][code]; if (!t) return '';
    let k = 0; return t.replace(/\\n/g, '\n').replace(/%[uds]/g, () => String(args && args[k] !== undefined ? args[k++] : ''));
  }
  const m7 = c => (c && msgs && msgs[0] && msgs[0][7] && msgs[0][7][c] || '').replace(/\\n/g, '\n');
  // 퀘스트 정보 창: 제목, 할 일, 퀘스트 아이템 다섯 칸 (SendSetQuestInfoWindow, 아이템 분류 0xe)
  let quest = null;
  function setQuest(q) { quest = q; drawQuest(); if (q.open) openWin('winQuest'); }
  function drawQuest() {
    const box = el('winQuest'); if (!box || !quest) return;
    const tx = v => typeof v === 'string' ? v : m7(v);                 // 보조 퀘스트 줄은 서버가 채워 글로 보낸다
    el('qtitle').textContent = tx(quest.lines[0]);
    el('qtext').textContent = tx(quest.lines[1]);
    el('qtime').textContent = quest.time === '' || quest.time == null ? '' : String(quest.time >>> 0).padStart(13) + ' ' + m7(0xf4);   // 남은 분 ("%13u %s", 0/7/0xf4)
    const cs = el('qcells'); cs.innerHTML = '';
    // 아이템 목록 종류 0xe, 묶음 (68,159)-(263,193), 칸 (40k,0) 35×35 (0x10090432~0x10090541)
    (quest.items || []).forEach((it, k) => { const c = cell(it, 68 + k * 40, 159, false); cs.appendChild(c); });
  }
  // 우편함 창 (Post, iw-px-ba 500×282, 원작 위치 150,140, Main.dll 0x1008ca10): 목록 (18,36)~(463,236), 막대 (465,36),
  //   Write (298,244) 61×20, Read (360,245) 60×18, Delete (421,245) 60×18, 닫기 (477,0).
  //   목록 한 줄은 원작 형식 "%c %05u %14s %s %d %05d %s" = 읽음 표시(R), 번호, 보낸 사람, 날짜(%Y/%m/%d), 아이템 수, 줄 수, 제목 (0x1008d870)
  // 우편 창 (PostItem, iw-xw-ba 400×300, 원작 위치 200,130, 0x1008e6b0): From/To (27,20) 이름칸 (82,20)~(178,38), Title (27,46) 제목칸 (82,46)~(290,64),
  //   본문 (18,75)~(363,239), 막대 (364,73), 아이템 다섯 칸 (16+42k, 247), Send (260,263) Cancel (321,263) 은 쓸 때, Close (321,263) 는 읽을 때
  const post = (() => {
    let heads = [], sel = 0, cur = null, mode = '', to = '', att = [];
    const pad = (v, n, c = '0') => String(v).padStart(n, c);
    const day = t => { const d = new Date(t); return `${d.getFullYear()}/${pad(d.getMonth() + 1, 2)}/${pad(d.getDate(), 2)}`; };
    const line = h => `${h.read ? 'R' : ' '} ${pad(h.i, 5)} ${pad(h.from, 14, ' ')} ${day(h.time)} ${h.items} ${pad(h.lines, 5)} ${h.title}`;
    function drawList() {
      const b = el('pxlist'); b.innerHTML = '';
      for (const h of heads) {
        const d = document.createElement('div'); d.className = 'pxl' + (h.i === sel ? ' on' : '');
        if (h.i === sel) { const sp = document.createElement('span'); sp.textContent = line(h); d.appendChild(sp); } else d.textContent = line(h);
        d.onclick = () => { sel = h.i; drawList(); }; d.ondblclick = () => { sel = h.i; send({ t: 'mailread', i: h.i }); };
        b.appendChild(d);
      }
      selHole();
    }
    // 고른 줄: 원작 MultiEdit 줄(CxDXCEdit::Draw 0x10011ce0)은 줄 전체를 글자색(흰색)으로 칠하고 글자를 바탕색 = 색 열쇠로 써서
    //   글자 자리로 창 바탕이 비친다. 글자 모양에 창 그림을 오려 붙여 같게 한다
    function selHole() {
      const b = el('pxlist'), sp = b.querySelector('.pxl.on span'); if (!sp) return;
      const r = sp.getBoundingClientRect(), w = el('winPost').getBoundingClientRect();
      sp.style.backgroundPosition = `${(w.left - r.left) / window.stageK()}px ${(w.top - r.top) / window.stageK()}px`;
    }
    function open() { heads = []; sel = 0; drawList(); el('winPost').style.display = 'block'; send({ t: 'maillist', from: 0 }); }
    function list(m) {
      if (m.reset) heads = [];
      for (const h of m.heads) if (!heads.some(x => x.i === h.i)) heads.push(h);
      heads.sort((a, b) => b.i - a.i); drawList();
    }
    // 목록 끝까지 내리면 그 아래 16통을 더 받는다
    function more() { const b = el('pxlist'); const low = heads.length && heads[heads.length - 1].i; if (low > 1 && b.scrollTop + b.clientHeight >= b.scrollHeight - 2) send({ t: 'maillist', from: low - 1 }); }
    function drawCells() {
      const b = el('xwcells'); b.innerHTML = '';
      const items = mode === 'read' ? cur.items : att.map(a => a && a.view);
      for (let k = 0; k < 5; k++) {
        const it = items[k] || null, c = cell(it, 16 + 42 * k, 247, false);
        c.onclick = () => {
          if (mode === 'read') { if (it) send({ t: 'mailget', i: cur.i, slot: k }); return; }
          if (att[k]) { att[k] = null; drawCells(); return; }           // 붙인 것을 다시 떼기
        };
        b.appendChild(c);
      }
    }
    function show(kind) {
      mode = kind; const w = el('winPost2'); w.style.display = 'block';
      el('xwlabel').textContent = kind === 'read' ? 'From' : 'To';
      el('xwsend').style.display = el('xwcancel').style.display = kind === 'write' ? 'block' : 'none';
      el('xwclose').style.display = kind === 'read' ? 'block' : 'none';
      for (const id of ['xwtitle', 'xwbody']) el(id).readOnly = kind === 'read';
      drawCells();
    }
    function read(m) {
      cur = m; el('xwname').value = m.from; el('xwtitle').value = m.title; el('xwbody').value = m.text;
      const h = heads.find(x => x.i === m.i); if (h) { h.read = 1; drawList(); }
      show('read');
    }
    function write(name) { to = name; att = [null, null, null, null, null]; el('xwname').value = name; el('xwtitle').value = ''; el('xwbody').value = ''; show('write'); el('xwtitle').focus(); }
    function close() { el('winPost2').style.display = 'none'; mode = ''; cur = null; att = []; }
    function sent() { close(); }
    function item(m) {
      if (cur && cur.i === m.i) { cur.items[m.slot] = m.item; drawCells(); }
      const h = heads.find(x => x.i === m.i); if (h) { h.items = m.items; drawList(); }
    }
    function del(m) { if (cur && cur.i === m.i) close(); sel = 0; }
    // 소지품·돈·Tau 를 우편 창(창 종류 7)에 끌어 놓으면 붙인다 (Main.dll 0x1001c792~0x1001c8a4).
    //   같은 아이템이 이미 붙어 있으면 0/0/66, 빈 칸이 없으면 아무 일 없음. 아이템은 0/0/23 개수, 돈·Tau(창 종류 4·0x13)는 0/0/45 금액을 묻는다
    function drop(d) {
      if (mode !== 'write') return false;
      const what = d.slot === 'money' || d.slot === 'tau' ? d.slot : 'item';
      if (what === 'item' && att.some(a => a && a.slot === d.slot)) { log(esc(M0(66)), 'sys'); return true; }
      const k = att.findIndex(a => !a); if (k < 0) return true;
      const max = what === 'money' ? inv.money : what === 'tau' ? (inv.tau || 0) : (d.it.n || 1);
      msgBox(M0(what === 'item' ? 23 : 45), ['ok', 'cancel'], (y, v) => {
        const n = Math.floor(Number(v)); if (!y || !(n >= 1) || att[k]) return;
        if (n > max) { msgBox(M0(42), ['ok']); return; }
        att[k] = what === 'item' ? { slot: d.slot, n, view: { ...d.it, n } }
          : { [what]: 1, n, view: { k: 5, i: what === 'money' ? 0 : 2, n, icon: 0, money: what === 'money' ? 1 : 0, name: '' } };
        drawCells();
      }, true);
      return true;
    }
    function attach() {}
    el('pxwrite').onclick = () => msgBox(M0(24), ['ok', 'cancel'], (y, v) => { if (y && v) send({ t: 'mailstart', to: v }); }, true);
    el('pxread').onclick = () => { if (sel) send({ t: 'mailread', i: sel }); };
    el('pxdel').onclick = () => { if (!sel) return; const i = sel; msgBox(boardText(8), ['yes', 'no'], y => { if (y) send({ t: 'maildel', i }); }); };
    el('pxlist').onscroll = () => { more(); selHole(); };
    el('xwclose').onclick = close; el('xwcancel').onclick = close;
    el('xwsend').onclick = () => {
      const title = el('xwtitle').value.trim(); if (!title) { msgBox(M0(25), ['ok']); return; }
      send({ t: 'mailsend', title, text: el('xwbody').value, att: att.map(a => a && (a.money ? { money: 1, n: a.n } : a.tau ? { tau: 1, n: a.n } : { slot: a.slot, n: a.n })) });
    };
    return { open, list, read, write, sent, item, del, attach, drop, writing: () => mode === 'write' };
  })();
  // 우편 알림 (패킷 0x1c1): Message.ctf 0/4 의 그 번호 줄
  function boardText(code, args) {
    const t = msgs && msgs[0] && msgs[0][4] && msgs[0][4][code]; if (!t) return '';
    let k = 0; return t.replace(/\\n/g, '\n').replace(/%[uds]/g, () => String(args && args[k] !== undefined ? args[k++] : ''));
  }
  // 선택지 창 (Main.dll 0x100797c0): 보기 단추 다섯 개, 글은 "1. "~"5. " 를 앞에 붙인다 (0x10079bf0, 0x100c6364~0x100c6354), 왼쪽 17, 위 18·45·71·99·125, 크기 436×25
  const ASK_TOP = [18, 45, 71, 99, 125], ASK_H = [25, 24, 26, 24, 26];
  function askChoice(options, cb) {
    const box = el('winAsk');
    box.innerHTML = options.slice(0, 5).map((t, k) => `<div class="askopt" data-k="${k + 1}" style="top:${ASK_TOP[k]}px;height:${ASK_H[k]}px">${k + 1}. ${esc(t)}</div>`).join('');
    box.style.display = 'block';
    box.onclick = e => { const o = e.target.closest('.askopt'); if (!o) return; box.style.display = 'none'; cb(Number(o.dataset.k)); };
  }
  // 원작 웹 창 (패킷 0x3ef): 크기는 서버가 준 값. 원작이 띄운 웹 쪽은 받은 파일에 없다.
  //   minimap: 그 맵을 창 크기로 줄여 그리고, 지금 그 맵에 있으면 내 자리를 찍는다. treasure: 원작 주소만 보인다
  function openWeb(m) {
    let d = document.getElementById('winWeb');
    if (!d) { d = document.createElement('div'); d.id = 'winWeb'; d.style.cssText = 'position:fixed;z-index:23;background:#000;border:1px solid #666;color:#ddd;font:12px var(--uf);pointer-events:auto'; el('stage').appendChild(d); }
    d.style.left = `calc(50% - ${m.w >> 1}px)`; d.style.top = `calc(50% - ${m.h >> 1}px)`; d.style.width = m.w + 'px'; d.style.height = m.h + 'px'; d.style.display = 'block';
    d.innerHTML = '<div style="position:absolute;right:2px;top:0;cursor:pointer;z-index:1" id="webX">×</div>';
    document.getElementById('webX').onclick = () => { d.style.display = 'none'; };
    if (m.page === 'treasure') { const t = document.createElement('div'); t.style.cssText = 'padding:30px 8px;word-break:break-all'; t.textContent = `http://board.redmoon.co.kr/event/treasure/grade${m.grade}.htm`; d.appendChild(t); return; }
    const cv = document.createElement('canvas'); cv.width = m.w; cv.height = m.h; d.appendChild(cv);
    const g = cv.getContext('2d');
    fetch(`assets/maps/${m.map}.json`).then(r => r.json()).then(mp => {
      const sx = m.w / mp.w, sy = m.h / mp.h, pend = new Map();
      const paint = () => {
        for (let y = 0; y < mp.h; y++) for (let x = 0; x < mp.w; x++) {
          const di = mp.ground[y * mp.w + x]; if (di < 0) continue; const t = mp.tileDefs[di]; if (!t) continue;
          let im = pend.get(t[0]); if (!im) { im = new Image(); im.src = `assets/tle/${t[0]}.png`; im.onload = paint; pend.set(t[0], im); }
          if (im.complete && im.naturalWidth) g.drawImage(im, t[1], t[2], t[3], t[4], x * sx, y * sy, Math.ceil(sx), Math.ceil(sy));
        }
        if (m.map === m.cur) { g.fillStyle = '#f00'; g.fillRect(m.x * sx - 2, m.y * sy - 2, 5, 5); }
      };
      paint();
    }).catch(() => {});
  }
  // 상자가 떠 있고 이름을 받는 종류면 이름을 넣는다 (0x1008af70)
  const pickName = n => { if (!msgPick || el('winMsg').style.display !== 'block') { msgPick = false; return false; } el('msgin').value = n; return true; };
  return { histLines: () => Object.values(HIST).flat(), pickName, cell, dragStart, askNum: ask, growth: growthMsg, web: openWeb, help: openHelp, msg: (g, sec, c) => (msgs && msgs[g] && msgs[g][sec] && msgs[g][sec][c] || '').replace(/\\n/g, '\n'), trade: setTrade, M0, hist, group: setGroup, groupInvite, msgBox, sysText, quest: setQuest, post, boardText, sysLine: t => { if (t) log(esc(t), 'sys'); }, ask: askChoice, open: openWin, close: closeWin, skillBul: id => (skInfo && skInfo[id] && skInfo[id].e) || 0, skN: id => (skInfo && skInfo[id] ? skInfo[id].n : -1), skM: id => (skInfo && skInfo[id] ? skInfo[id].m : 0), skAct: id => (skInfo && skInfo[id] && skInfo[id].g) || 0, isAreaSkill, isSelfSkill, skBlockMsg, fx: drawFx, menu, exch: openExch, closeExch, exchList, exchItem, exchAsk, bank: openBank, closeBank, toggle, show, inv() { drawInvWin(); drawQuick(); drawEq(); drawChr(); if (shop) drawShop(); if (exch) drawExch(); }, stat() { drawChr(); drawSk(); drawQuickSkill(); }, skills() { drawSk(); drawQuickSkill(); }, skText, skName: id => skText(id).name, shop: openShop, closeShop };
})();
