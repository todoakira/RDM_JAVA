'use strict';
// 결혼 창들 (4.4 클라이언트 Zeus Main.dll). 자리·그림은 창 만들기 함수의 CRect 그대로 (docs/wedding.md).
//  메뉴 ia-z21-ba 190×108 (0x100ad1f0), 예약 iw_wr_ba 295×175 (0x100adb20), 청첩장 iw_wi_ba 333×203 (0x100ab320), 예약 확인 iw_wc_ba 503×169 (0x100aa240)
//  받는 패킷은 0x10031500 의 0x835~0x86d 갈래, 보내는 것은 vtable 0x100c6b88 +0x438~+0x468
const WeddingUI = (() => {
  const el = id => document.getElementById(id);
  const M0 = c => UI.M0(c);
  const S = o => send(Object.assign({ t: 'wd' }, o));
  const POS = { wdMenu: [286, 230], wdRes: [252, 212], wdInv: [233, 198], wdConf: [148, 215], wkWin: [282, 239], pwMenu: [305, 246], pwChange: [286, 230] };
  const bytes = s => [...String(s)].reduce((n, c) => n + (c.charCodeAt(0) > 0x7f ? 2 : 1), 0);
  function win(id, img, w, h) {
    let d = el(id); if (d) return d;
    d = document.createElement('div'); d.id = id; d.className = 'win';
    const at = POS[id];
    d.style.cssText = `display:none;position:fixed;left:calc(50% - 400px + ${at[0]}px);top:calc(50% - 300px + ${at[1]}px);width:${w}px;height:${h}px;background:url(assets/int/${img}.png);z-index:22`;
    document.getElementById('stage').appendChild(d); return d;
  }
  function btn(d, img, x, y, w, h, fn, label, tx, ty) {
    const b = document.createElement('div'); b.className = 'pbtn';
    b.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px;background-image:url(assets/int/${img}.png)`;
    if (label != null) { const sp = document.createElement('span'); sp.className = 'pbt'; sp.textContent = M0(label); sp.style.cssText = `left:${tx}px;top:${ty}px`; b.appendChild(sp); }
    b.onclick = fn; d.appendChild(b); return b;
  }
  // 글 칸 (CxDXCStatic): [왼, 위, 오른, 아래], 색 COLORREF
  function stat(d, r, t, color) { const s = document.createElement('div'); s.className = 'txt'; s.style.cssText = `left:${r[0]}px;top:${r[1]}px;width:${r[2] - r[0]}px;height:${r[3] - r[1]}px;color:${color};text-shadow:none;line-height:14px;white-space:pre;font:12px var(--uf)`; s.textContent = t; d.appendChild(s); return s; }
  // 여러 줄 칸 (CxDXCMultiEdit) + 막대 (iw_wc_sc 길, n-ia-it-s3 위, n-ia-it-s2 아래 17×17, n-ia-it-s4 손잡이 17×8)
  function list(d, r, sb) {
    const l = document.createElement('div'); l.style.cssText = `position:absolute;left:${r[0]}px;top:${r[1]}px;width:${r[2] - r[0]}px;height:${r[3] - r[1]}px;overflow:hidden;color:#fff;font:12px var(--uf);line-height:14px;white-space:pre`;
    d.appendChild(l); bar(d, l, sb); return l;
  }
  function bar(d, l, sb) {
    const h = sb[3] - sb[1], b = document.createElement('div'); b.style.cssText = `position:absolute;left:${sb[0]}px;top:${sb[1]}px;width:17px;height:${h}px;background:url(assets/int/718.png) no-repeat`;
    const up = document.createElement('div'); up.className = 'pbtn'; up.style.cssText += 'left:0;top:0;width:17px;height:17px;background-image:url(assets/int/558.png)';
    const dn = document.createElement('div'); dn.className = 'pbtn'; dn.style.cssText += `left:0;top:${h - 17}px;width:17px;height:17px;background-image:url(assets/int/557.png)`;
    const th = document.createElement('div'); th.style.cssText = 'position:absolute;left:0;width:17px;height:8px;background:url(assets/int/559.png)';
    b.append(up, dn, th); d.appendChild(b);
    const sync = () => { const span = l.scrollHeight - l.clientHeight; th.style.top = (17 + (span > 0 ? Math.round((h - 34 - 8) * l.scrollTop / span) : 0)) + 'px'; };
    up.onclick = () => { l.scrollTop -= 14; sync(); }; dn.onclick = () => { l.scrollTop += 14; sync(); };
    l.addEventListener('wheel', e => { l.scrollTop += e.deltaY > 0 ? 14 : -14; sync(); e.preventDefault(); });
    l.addEventListener('scroll', sync); l.addEventListener('input', sync);
    l.sync = sync;
  }
  const show = d => { d.style.display = 'block'; }, hide = d => { d.style.display = 'none'; };
  const two = n => String(n).padStart(2, '0');
  const tstr = t => { const d = new Date(t); return `${d.getFullYear()}/${two(d.getMonth() + 1)}/${two(d.getDate())} ` + M0(0x1ff).replace('%s', two(d.getHours())); };   // "%Y/%m/%d %H" + "%s시"
  const pad = (s, n) => s + ' '.repeat(Math.max(0, n - bytes(s)));

  // ---- 메뉴 (0x835): 예약 0, 청첩장 1 → 0x836
  function menu() {
    const d = win('wdMenu', 494, 190, 108);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      btn(d, 495, 22, 19, 147, 23, () => { hide(d); S({ a: 'menu', v: 0 }); }, 0x1f5, 25, 5);
      btn(d, 495, 22, 44, 147, 23, () => { hide(d); S({ a: 'menu', v: 1 }); }, 0x1f6, 30, 5);
      btn(d, 553, 64, 76, 60, 20, () => hide(d));
    }
    show(d);
  }
  // ---- 예약 (0x837): 신랑·신부·주례, 예약 가능 시간 목록. OK 는 고른 시간을 0x838 로
  let resSel = -1, resTimes = [];
  function reserveWin(m) {
    const d = win('wdRes', 717, 295, 175);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      const C = '#f09c00';   // 0x9cf0 (COLORREF) → 빨강 0xf0, 초록 0x9c
      stat(d, [18, 17, 132, 30], M0(0x1f7), C); stat(d, [18, 58, 132, 71], M0(0x1f8), C); stat(d, [18, 99, 132, 112], M0(0x1f9), C); stat(d, [132, 17, 265, 30], M0(0x1fa), C);
      d._g = stat(d, [18, 33, 122, 50], '', '#fff'); d._b = stat(d, [18, 74, 122, 91], '', '#fff'); d._o = stat(d, [18, 115, 122, 131], '', '#fff');
      d._l = list(d, [132, 32, 265, 131], [268, 30, 284, 136]);
      btn(d, 560, 133, 138, 47, 20, () => { if (resSel < 0) return; hide(d); S({ a: 'reserve', time: resTimes[resSel] }); });
      btn(d, 457, 203, 138, 60, 20, () => hide(d));
      btn(d, 712, 267, 0, 28, 27, () => hide(d));
    }
    d._g.textContent = m.groom; d._b.textContent = m.bride; d._o.textContent = m.off;
    resTimes = m.times || []; resSel = -1; d._l.innerHTML = '';
    resTimes.forEach((t, i) => { const r = document.createElement('div'); r.textContent = tstr(t); r.style.cursor = 'pointer'; r.onclick = () => { resSel = i; [...d._l.children].forEach((c, k) => { c.style.background = k === i ? 'rgba(255,255,255,0.25)' : ''; }); }; d._l.appendChild(r); });
    d._l.scrollTop = 0; d._l.sync(); show(d);
  }
  // ---- 청첩장 (0x83b): 아이디 입력란, + (0x83c 1), − (고른 줄, 없으면 입력란 → 0x83c 0), 보내기 (인사말 → 0x83e)
  function invitation(m) {
    const d = win('wdInv', 715, 333, 203);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      const C = '#f09c00';
      stat(d, [24, 16, 126, 31], M0(0x1fc), C); stat(d, [24, 61, 126, 76], M0(0x1fd), C); stat(d, [159, 61, 293, 76], M0(0x1fe), C);
      const inp = document.createElement('input'); inp.className = 'xwin'; inp.maxLength = 16; inp.style.cssText += 'left:24px;top:34px;width:102px;height:16px'; d.appendChild(inp); d._in = inp;
      inp.onkeydown = e => e.stopPropagation();
      d._l = list(d, [24, 78, 126, 178], [128, 76, 144, 182]);
      const ta = document.createElement('textarea'); ta.className = 'xwin'; ta.style.cssText += 'left:159px;top:78px;width:134px;height:100px;resize:none;line-height:14px;overflow:hidden'; d.appendChild(ta); d._ta = ta;
      ta.onkeydown = e => e.stopPropagation();
      ta.oninput = () => { if (bytes(ta.value) > 1000) ta.value = [...ta.value].reduce((s, c) => bytes(s + c) > 1000 ? s : s + c, ''); };
      bar(d, ta, [293, 76, 309, 182]);
      btn(d, 720, 132, 33, 18, 18, () => { const v = inp.value.trim(); if (!v) { UI.msgBox(M0(0x155), ['ok']); return; } S({ a: 'invite', op: 1, name: v }); inp.value = ''; });
      btn(d, 719, 154, 33, 18, 18, () => { const sel = d._l.querySelector('.sel'); const v = sel ? sel.textContent : inp.value.trim(); if (!v) { UI.msgBox(M0(0x155), ['ok']); return; } S({ a: 'invite', op: 0, name: v }); inp.value = ''; });
      // 보내기: 줄마다 19 바이트까지 빈칸을 채우고 줄바꿈 (0x100acd80~), 보낸 뒤 창을 비운다 (0x100aceb0)
      btn(d, 173, 212, 33, 60, 18, () => { const text = ta.value.split('\n').map(l => pad(l, 0x13) + '\r\n').join(''); S({ a: 'mail', text }); hide(d); });
      btn(d, 712, 305, 0, 28, 27, () => hide(d));
    }
    d._l.innerHTML = ''; (m.names || []).forEach(n => addName(d, n));
    // 받은 인사말은 줄바꿈을 지우고 20 바이트씩 나눠 보인다 (0x100ac880, STAFFDivideString 0x14)
    const flat = String(m.card || '').replace(/\r?\n/g, ''); const lines = []; let cur = '';
    for (const c of flat) { if (bytes(cur + c) > 0x14) { lines.push(cur); cur = ''; } cur += c; } if (cur) lines.push(cur);
    d._ta.value = lines.map(l => l.trimEnd()).join('\n'); d._in.value = ''; d._l.sync(); d._ta.sync(); show(d);
  }
  function addName(d, n) {
    const r = document.createElement('div'); r.textContent = n; r.style.cursor = 'pointer';
    r.onclick = () => { for (const c of d._l.children) { c.classList.remove('sel'); c.style.background = ''; } r.classList.add('sel'); r.style.background = 'rgba(255,255,255,0.25)'; };
    d._l.appendChild(r); d._l.sync();
  }
  // 0x83d 고친 결과: 1 더함 (0/0/0x19a), 0 지움 (0x19b)
  function invited(m) {
    const d = el('wdInv'); if (!d) return;
    if (m.op === 1) { addName(d, m.name); log(esc(M0(0x19a).replace('%s', m.name)), 'sys'); }
    else { for (const c of [...d._l.children]) if (c.textContent === m.name) c.remove(); d._l.sync(); log(esc(M0(0x19b).replace('%s', m.name)), 'sys'); }
  }
  // ---- 예약 확인 (0x839): "    %14s      %14s    %14s    %14s" (시간, 신랑, 신부, 주례)
  function confirm(m) {
    const d = win('wdConf', 716, 503, 169);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      const C = '#f09c00';
      stat(d, [30, 25, 120, 38], M0(0x1fb), C); stat(d, [225, 25, 255, 38], M0(0x1f7), C); stat(d, [330, 25, 360, 38], M0(0x1f8), C); stat(d, [430, 25, 460, 38], M0(0x1f9), C);
      d._l = list(d, [13, 44, 471, 143], [471, 42, 489, 148]);
      btn(d, 712, 475, 0, 28, 27, () => hide(d));
    }
    const p14 = s => ' '.repeat(Math.max(0, 14 - bytes(s))) + s;
    // 원작 글꼴은 한 바이트 6 픽셀 (굴림 12). 빈칸 폭이 다른 글꼴에서도 칸이 맞도록 글 덩어리마다 바이트 자리 × 6 에 놓는다
    d._l.innerHTML = '';
    for (const r of m.list || []) {
      const line = `    ${p14(tstr(r.t))}      ${p14(r.groom)}    ${p14(r.bride)}    ${p14(r.off)}`, row = document.createElement('div'); row.style.cssText = 'position:relative;height:14px';
      let off = 0; for (const part of line.split(/( {2,})/)) { if (part && part[0] !== ' ') { const sp = document.createElement('span'); sp.style.cssText = `position:absolute;left:${off * 6}px`; sp.textContent = part; row.appendChild(sp); } off += bytes(part); }
      d._l.appendChild(row);
    }
    d._l.scrollTop = 0; d._l.sync(); show(d);
  }
  const ask = (code, a, extra) => UI.msgBox(M0(code), ['ok', 'cancel'], (y, v) => S(Object.assign({ a, name: y ? v : '' }, extra)), true);
  const yn = (text, cb) => UI.msgBox(text, ['yes', 'no'], y => cb(y));
  function handle(m) {
    switch (m.a) {
      case 'menu': return menu();
      case 'askGroom': return ask(0x200, 'groom');                         // 0x83f → 메시지 창 0x46
      case 'askBride': return ask(0x201, 'bride');                         // 0x849 → 0x48
      case 'askOff': return ask(0x202, 'off');                             // 0x843 → 0x49
      case 'spouseReq': return yn(M0(m.flag ? 0x204 : 0x203).replace('%s', m.name), y => S({ a: 'spouse', yes: y ? 1 : 0, from: m.name }));   // 0x841 → 0x47
      case 'offReq': return yn(M0(0x205).replace('%s', m.name).replace(/\\n/g, '\n'), y => S({ a: 'offans', yes: y ? 1 : 0, from: m.name }));    // 0x845 → 0x4a
      case 'pay': return yn(M0(0x206).replace('%u', m.n).replace(/\\n/g, '\n'), y => S({ a: 'pay', yes: y ? 1 : 0 }));                           // 0x847 → 0x4b
      case 'reserveWin': return reserveWin(m);
      case 'invitation': return invitation(m);
      case 'invited': return invited(m);
      case 'confirm': return confirm(m);
      case 'askGift': return UI.msgBox(M0(0x207), ['ok', 'cancel'], (y, v) => S({ a: 'gift', n: y ? Math.max(0, Math.floor(Number(v) || 0)) : 0 }), true);   // 0x867 → 0x4c, 취소는 0
      case 'askState': { const c = { 10: 0x208, 20: 0x209, 30: 0x20a, 40: 0x20b, 50: 0x20c, 60: 0x20e, 70: 0x20f }[m.stage]; if (c) yn(M0(c).replace(/\\n/g, '\n'), y => S({ a: 'state', yes: y ? 1 : 0 })); return; }   // 0x869 → 0x4d
      case 'bgm': return Sound.wedding(m.on);                              // 0x86d
    }
  }
  // ---- 워프키 창 (패킷 0x4c5, Zeus 0x10012e06: bl-gr-ba 235×121 을 (282,239) 에, 만들기 0x100a9850)
  //  아이템 칸 (100,19)-(134,54), 글 (18,67)-(220,80) 0/0/0x1e9, OK n-ia-ok-bu (63,88), 닫기 n-ia-cl-bu (110,88).
  //  OK: 칸에 올린 것이 있으면 0x4c6 (자리, 칸) 을 보내고 닫는다, 없으면 0/0/0x1eb (0x100a9f60)
  let wk = null;
  function warpKey() {
    const d = win('wkWin', 648, 235, 121);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      d._slot = document.createElement('div'); d._slot.style.cssText = 'position:absolute;left:100px;top:19px;width:34px;height:35px'; d.appendChild(d._slot);
      stat(d, [18, 67, 220, 80], M0(0x1e9), '#f09c00');
      btn(d, 560, 63, 88, 47, 20, () => { if (!wk) { UI.msgBox(M0(0x1eb), ['ok']); return; } send({ t: 'warpkey', slot: wk.slot }); wk = null; hide(d); });
      btn(d, 553, 110, 88, 60, 20, () => { wk = null; hide(d); });
    }
    wk = null; d._slot.innerHTML = ''; show(d);
  }
  window.wkDrop = (under, dd) => {
    const d = el('wkWin'); if (!d || d.style.display !== 'block' || !d.contains(under) || typeof dd.slot !== 'number') return false;
    wk = { slot: dd.slot }; d._slot.innerHTML = ''; d._slot.appendChild(UI.cell(dd.it, 0, 0)); return true;
  };
  // ---- 은행·우편 비밀번호 (4.4). 받기 0x1002c8a0 (0x5b5~0x5bb), 0x1002c3a0 (0x1c5~0x1cb)
  //  묻기: 메시지 창 0x43 (은행)·0x44 (우편), 0/0/0x101, OK·CANCEL → 0x5b6·0x1c6
  //  메뉴: ia-z21-ba (305,246) 190×108 (은행 0x10078350, 우편 0x1009efe0): ia-z21-bu (22,19) 0x1ef 은행 이용 / 0x1f1 우체통 이용 → 0x5b8·0x1c8 (1),
  //        (22,44) 0x1f0 비밀번호 변경 → (0), 닫기 n-ia-cl-bu (64,76)
  //  바꾸기: ia-z23-ba (286,230) 227×141 (0x10078bc0, 0x1009f850): 0x10d (20,27), 0x10e (20,70), 입력 (122,27)·(122,70), OK (59,105), CANCEL (109,105).
  //        OK 는 둘이 다르면 0/0/0xb, 비었으면 0xa, 아니면 0x5ba·0x1ca (0x100792a0)
  //  결과 0x5bb·0x1cb: 0 이면 0/0/0x198, 아니면 0x1ee
  let pwKind = 'bank';
  function pwMenu(kind) {
    pwKind = kind; const d = win('pwMenu', 494, 190, 108);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      d._b1 = btn(d, 495, 22, 19, 147, 23, () => { hide(d); send({ t: 'pw', kind: pwKind, a: 'select', v: 1 }); }, 0x1ef, 45, 5);
      btn(d, 495, 22, 44, 147, 23, () => { hide(d); send({ t: 'pw', kind: pwKind, a: 'select', v: 0 }); }, 0x1f0, 36, 5);
      btn(d, 553, 64, 76, 60, 20, () => hide(d));
    }
    const sp = d._b1.querySelector('.pbt'); sp.textContent = M0(kind === 'mail' ? 0x1f1 : 0x1ef); sp.style.left = (kind === 'mail' ? 39 : 45) + 'px';
    show(d);
  }
  function pwChange(kind) {
    pwKind = kind; const d = win('pwChange', 497, 227, 141);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      stat(d, [20, 27, 110, 42], M0(0x10d), '#f09c00'); stat(d, [20, 70, 110, 88], M0(0x10e), '#f09c00');
      const mk = (y, h) => { const i = document.createElement('input'); i.className = 'xwin'; i.type = 'password'; i.maxLength = 10; i.style.cssText += `left:122px;top:${y}px;width:73px;height:${h}px`; i.onkeydown = e => e.stopPropagation(); d.appendChild(i); return i; };
      d._a = mk(27, 15); d._b = mk(70, 18);
      btn(d, 560, 59, 105, 47, 20, () => { const a = d._a.value, b = d._b.value; if (a !== b) { UI.msgBox(M0(0xb), ['ok']); return; } if (!a) { UI.msgBox(M0(0xa), ['ok']); return; } send({ t: 'pw', kind: pwKind, a: 'change', pw: a }); hide(d); });
      btn(d, 457, 109, 105, 60, 20, () => hide(d));
    }
    d._a.value = d._b.value = ''; show(d); d._a.focus();
  }
  function handlePw(m) {
    const kind = m.a.startsWith('mail') ? 'mail' : 'bank', what = m.a.slice(4);
    if (what === 'ask') UI.msgBox(M0(0x101), ['ok', 'cancel'], (y, v) => { if (y) send({ t: 'pw', kind, a: 'confirm', pw: v }); }, 'pw');   // 0x43·0x44 은 SetPasswordMode(1) (0x10095371)
    else if (what === 'menu') pwMenu(kind);
    else if (what === 'change') pwChange(kind);
    else if (what === 'result') { const d = el('pwMenu'); if (d) hide(d); log(esc(M0(m.ok === 0 ? 0x198 : 0x1ee)), 'sys'); }
  }
  return { handle, warpKey, handlePw };
})();
