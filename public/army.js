'use strict';
// 군단 창들. 그림과 자리는 Main.dll 의 창 초기화 함수에서 읽은 값 (docs/army_notes.md).
//  ia-z18-ba 군단 컴퓨터 (0x10062660), ia-z38-ba 예비 군단 목록 (0x100600b0), ia-z36-ba 예비 군단 만들기 (0x10061a40),
//  ia-z35-ba 예비 군단 상세 (0x1005e440), ia-z22-ba 군단 만들기 정보 (0x1004c350), ia-z8-ba 핵심 멤버 (0x1005ae60), n-ia-ib-ba 군단 정보 (0x1003e870)
// 단추가 하는 일은 각 창의 단추 처리 함수가 부르는 보내기 함수로 확인했다 (예: 예비 목록의 세 그림 단추 = 0x70c 만들기, 0x70a 새로 읽기, 0x710 찾기).
const ArmyUI = (() => {
  const el = id => document.getElementById(id);
  const M0 = c => UI.M0(c);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const A = o => send(Object.assign({ t: 'army' }, o));
  // 창 하나: 원작 배경 그림. 자리는 원작 창 만들기의 CRect (화면 가운데로 계산된 값, 0x1000eb20~)
  const WIN_POS = {"arComp":[327,235],"arRes":[275,207],"arResNew":[293,217],"arResInfo":[293,124],"arCreate":[286,126],"arCore":[293,160],"arEmp":[282,243],"arMng":[332,137],"arBul":[305,246],"arCmd":[305,246],"arNot":[272,217],"arMem":[293,6],"arLt":[295,218],"arPerm":[295,158],"arPw":[286,230],"arLtNew":[290,202],"arAlly":[336,248],"arAllyAsk":[286,230],"arAllyBrk":[285,246],"arAgit":[274,162],"arAgRent":[286,230],"arSafe":[331,248],"arSafeM":[307,207],"arSafeM10":[307,50],"arSafeI":[179,69],"arAgMng":[320,235],"arShopTax":[280,220],"arTax":[299,237],"arBase":[305,215],"arGuardK":[331,235],"arGuardAdd":[288,220],"arRepair":[239,163],"arBaseSafe":[334,204],"arWar":[331,235],"arWarList":[293,208],"arWarPlace":[293,208],"arWarDecl2":[292,199],"arCode":[332,223],"arLtChg":[270,243]};
  function win(id, img, w, h) {
    let d = el(id); if (d) return d;
    d = document.createElement('div'); d.id = id; d.className = 'win armyw';
    // 원작 자리 (800×600 기준): 군단 정보 창은 "Army" (245,113, Main.dll 0x10007480 GetProfileInt), 나머지는 창 만들기 0x1000eb20~ 의 CRect 왼쪽·위
    const at = id === 'arInfo' ? [245, 113] : WIN_POS[id];
    const pos = at ? `left:calc(50% - 400px + ${at[0]}px);top:calc(50% - 300px + ${at[1]}px);` : `left:calc(50% - ${w >> 1}px);top:calc(50% - ${h >> 1}px);`;
    d.style.cssText = `display:none;position:fixed;${pos}width:${w}px;height:${h}px;background:url(assets/int/${img}.png);z-index:22`;
    document.getElementById('stage').appendChild(d); return d;
  }
  // 그림 단추: 위·아래 두 칸 (보통, 눌림)
  // 단추 글: 원작 단추는 글을 _DIRECT_BUTTON_DESC +0x118·+0x11c 자리에 흰색(+0x120)으로, 누르면 (+2,+2) 밀려 그린다 (ExStage CxDXCButton::Draw 0x100104b0).
  //   자리는 창 만들기마다 desc 를 따라가 뽑았다 (tools/btndesc.py, /tmp/main_all.txt·/tmp/mimp.txt 필요). 글 번호 → [x, y]
  const BTXT = { 0xe3: [10, 5], 0xe6: [16, 5], 0xe7: [16, 5], 0xe8: [16, 5], 0xf3: [16, 5], 0xf4: [20, 5], 0xf5: [20, 5], 0xf6: [20, 5], 0xf7: [16, 5], 0xf8: [16, 5], 0xf9: [16, 5], 0xfa: [20, 5], 0xfb: [16, 5], 0xfc: [27, 5], 0xfd: [38, 5], 0xfe: [27, 5], 0xff: [20, 5], 0x10f: [20, 5], 0x110: [20, 5], 0x114: [25, 5], 0x115: [25, 5], 0x116: [37, 5], 0x11e: [25, 5], 0x11f: [45, 5], 0x128: [12, 5], 0x129: [30, 5], 0x12b: [37, 5], 0x12c: [7, 5], 0x12d: [30, 5], 0x131: [13, 5], 0x132: [33, 5], 0x133: [45, 5], 0x137: [32, 5], 0x138: [40, 5], 0x139: [32, 5], 0x13b: [5, 3], 0x13e: [35, 5], 0x13f: [35, 5], 0x143: [8, 5], 0x144: [20, 5], 0x145: [15, 5], 0x146: [15, 5], 0x147: [15, 5], 0x1ae: [28, 5] };
  function btn(d, img, x, y, w, h, fn, label) {
    const b = document.createElement('div'); b.className = 'pbtn';
    b.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px;background-image:url(assets/int/${img}.png)`;
    if (label != null) {
      const t = typeof label === 'number' ? M0(label) : label, at = typeof label === 'number' && BTXT[label];
      const sp = document.createElement('span'); sp.className = 'pbt'; sp.textContent = t;
      sp.style.cssText = at ? `left:${at[0]}px;top:${at[1]}px` : `left:0;top:0;width:100%;line-height:${h}px;text-align:center`;
      b.appendChild(sp);
    }
    b.onclick = fn; d.appendChild(b); return b;
  }
  // 글 칸은 그림자 없이, 줄 간격 14, '\n' 에서만 줄을 바꾼다 (CxDXCStatic, ExStage 0x10015460)
  function text(d, x, y, w, h, t, cls) { const s = document.createElement('div'); s.className = 'txt ' + (cls || ''); s.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px;color:#fff;text-shadow:none;line-height:14px;white-space:pre`; s.textContent = t || ''; d.appendChild(s); return s; }
  function input(d, x, y, w, h, max, type) { const i = document.createElement(type === 'area' ? 'textarea' : 'input'); i.className = 'xwin'; if (type === 'pw') i.type = 'password'; i.maxLength = max; i.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px;resize:none`; d.appendChild(i); return i; }
  const show = d => { d.style.display = 'block'; }, hide = d => { d.style.display = 'none'; };

  // ---- 군단 컴퓨터: PENDING (0x70a), IMMEDIATE (0x714), MANAGE (비밀번호 0/0/0x101 → 0x726)
  function computer() {
    const d = win('arComp', 489, 146, 130);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      btn(d, 490, 24, 18, 97, 23, () => A({ a: 'reserves' }), 0xe6);
      btn(d, 490, 24, 44, 97, 23, () => A({ a: 'try' }), 0xe7);
      btn(d, 490, 24, 69, 97, 23, () => UI.msgBox(M0(0x101), ['ok', 'cancel'], (y, v) => { if (y) A({ a: 'login', password: v }); }, true), 0xe8);
      btn(d, 553, 42, 99, 60, 20, () => hide(d));
    }
    show(d);
  }
  // ---- 예비 군단 목록 (0x70b): 이름, 사람 수, 만든 날. 두 번 누르면 상세 (0/0/0x1a7)
  let rsSel = '';
  function reserves(m) {
    const d = win('arRes', 512, 250, 186);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      btn(d, 529, 20, 12, 33, 32, () => A({ a: 'reservetry' }));
      btn(d, 530, 54, 12, 34, 32, () => A({ a: 'reserves' }));
      const q = input(d, 97, 21, 75, 16, 10);
      btn(d, 531, 186, 14, 35, 29, () => A({ a: 'reserves', like: q.value.trim() }));
      text(d, 26, 47, 94, 16, M0(0x192)); text(d, 120, 47, 42, 16, M0(0x193)); text(d, 162, 47, 58, 16, M0(0x194));
      const l = document.createElement('div'); l.id = 'arResList'; l.style.cssText = 'position:absolute;left:26px;top:72px;width:194px;height:68px;overflow-y:auto;font:12px/17px var(--uf);color:#fff'; d.appendChild(l);
      btn(d, 553, 95, 154, 60, 20, () => hide(d));
    }
    const l = el('arResList'); l.innerHTML = '';
    for (const r of m.list) {
      const row = document.createElement('div'); row.className = 'pxl'; row.style.display = 'flex';
      const dt = new Date(r.at); const day = `${dt.getFullYear()}/${dt.getMonth() + 1}/${dt.getDate()}`;
      row.innerHTML = `<span style="width:94px">${esc(r.name)}</span><span style="width:42px">${r.n}</span><span>${day}</span>`;
      row.onclick = () => { rsSel = r.name; for (const c of l.children) c.classList.toggle('on', c === row); };
      row.ondblclick = () => A({ a: 'reserveinfo', name: r.name });
      l.appendChild(row);
    }
    UI.sysLine(M0(m.list.length ? 0x1a7 : 0x1a8));
    show(d);
  }
  // ---- 예비 군단 만들기 (0x70d): 이름 10자, 공지
  function reserveNew() {
    const d = win('arResNew', 510, 213, 165);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      text(d, 12, 25, 78, 12, M0(0xe9)); text(d, 12, 44, 78, 14, M0(0xec));
      const n = input(d, 95, 25, 85, 12, 10); n.id = 'arResName';
      const t = input(d, 34, 65, 152, 61, 84, 'area'); t.id = 'arResNotice';
      btn(d, 560, 54, 134, 47, 20, () => { if (n.value.trim()) A({ a: 'reservenew', name: n.value.trim(), notice: t.value }); });
      btn(d, 457, 104, 134, 60, 20, () => hide(d));
    }
    el('arResName').value = ''; el('arResNotice').value = ''; show(d);
  }
  // ---- 예비 군단 상세 (0x713): 이름, 군단장, 멤버, 공지. 아래 단추 넷 = 바로 만들기(0x714), 해산(0x792), 들기(0x720), 닫기
  let rsInfo = null;
  function reserveInfo(m) {
    rsInfo = m; const d = win('arResInfo', 509, 213, 352);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      text(d, 12, 25, 78, 12, M0(0xe9)); text(d, 12, 58, 78, 12, M0(0xed)); text(d, 12, 92, 78, 12, M0(0xee)); text(d, 12, 218, 78, 12, M0(0xec));
      text(d, 91, 25, 86, 14).id = 'arRiName'; text(d, 91, 58, 86, 14).id = 'arRiCmd'; text(d, 91, 92, 40, 14).id = 'arRiCnt';
      const l = text(d, 52, 134, 108, 72); l.id = 'arRiMembers'; l.style.overflowY = 'auto';
      const t = text(d, 27, 236, 160, 60); t.id = 'arRiNotice';
      btn(d, 532, 91, 301, 23, 22, () => A({ a: 'try' }));                                                    // ia-zb2-bu
      btn(d, 534, 91, 322, 23, 21, () => UI.msgBox(M0(0x151), ['yes', 'no'], y => { if (y) A({ a: 'reservebreak', commander: rsInfo.commander }); }));   // ia-zb4-bu
      btn(d, 528, 44, 310, 22, 23, () => A({ a: 'reservejoin', commander: rsInfo.commander }));                   // ia-zb1-bu
      btn(d, 533, 139, 310, 23, 23, () => hide(d));                                                               // ia-zb3-bu
    }
    el('arRiName').textContent = m.name; el('arRiCmd').textContent = m.commander; el('arRiCnt').textContent = m.members.length + 1;
    el('arRiMembers').textContent = m.members.join('\n'); el('arRiNotice').textContent = m.notice;
    show(d);
  }
  // ---- 군단 만들기 정보 (0x715): 이름, 군단장 비밀번호, 확인, 문장 10×10 (자리 (36+16x, 145+16y), 진영 1 은 1~100, 진영 2 는 101~200)
  let crest = 0, camp = 1, used = [];
  function create(m) {
    camp = m.camp; used = m.used; crest = 0; const d = win('arCreate', 496, 228, 347);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      text(d, 20, 30, 100, 12, M0(0xe9)); text(d, 20, 65, 100, 17, M0(0xf0)); text(d, 20, 104, 99, 14, M0(0x10e)); text(d, 20, 130, 100, 14, M0(0xf1));
      input(d, 114, 20, 82, 18, 10).id = 'arCrName'; input(d, 114, 58, 82, 18, 20, 'pw').id = 'arCrPw'; input(d, 114, 97, 82, 18, 20, 'pw').id = 'arCrPw2';
      const g = document.createElement('div'); g.id = 'arCrGrid'; g.style.cssText = 'position:absolute;left:36px;top:145px;width:160px;height:160px'; d.appendChild(g);
      btn(d, 560, 64, 312, 47, 20, () => {
        const pw = el('arCrPw').value; if (!pw || pw !== el('arCrPw2').value) { UI.msgBox(M0(0x153), ['ok']); return; }
        if (!crest) return;
        A({ a: 'create', name: el('arCrName').value.trim(), password: pw, mark: crest });
      });
      btn(d, 457, 112, 312, 60, 20, () => { hide(d); });
    }
    el('arCrName').value = m.name || ''; el('arCrName').readOnly = !!m.name; el('arCrPw').value = el('arCrPw2').value = '';
    drawGrid(); show(d);
  }
  // 문장 (Main.dll 0x100012f0): 모양 = (번호-1)/10 → is-i0~19-bu (진영 2 는 10~19), 색 = 나머지 10 가지 → 색 표 0x100c777c 로 물들인다.
  // 색 k (1~100 은 (번호−1)%10, 101~200 은 (번호−101)%10) → 염색 표 줄 [0,1,4,5,9,18,19,25,28,29][k] (점프 표 0x100015e8), 효과 0xb 로 그린다.
  //   그 표(0x100c777c)는 0x1009cf56 에서 머리·옷 염색과 같은 30 줄로 채워진다 (data/dye.json). 이미 쓰는 문장은 원작처럼 그리지 않는다. 고른 것에는 is-f2-bu 틀
  const SHAPE = [294, 295, 296, 297, 298, 299, 300, 301, 302, 303, 535, 536, 537, 538, 539, 540, 541, 542, 543, 544];
  const CREST_PAL = [0, 1, 4, 5, 9, 18, 19, 25, 28, 29];
  const crestImg = mk => SHAPE[Math.floor((mk - 1) / 10)];
  const crestPal = mk => CREST_PAL[(mk >= 101 ? mk - 101 : mk - 1) % 10];
  const crestCache = new Map();
  function crestURL(mk) {
    const key = mk; if (crestCache.has(key)) return crestCache.get(key);
    const img = new Image(); img.src = `assets/int/${crestImg(mk)}.png`;
    crestCache.set(key, `assets/int/${crestImg(mk)}.png`);
    img.onload = () => { if (typeof DYE === 'undefined' || !DYE) return; crestCache.set(key, tint(img, DYE[crestPal(mk)], img.naturalWidth, img.naturalHeight).toDataURL()); if (el('arCrGrid')) drawGrid(); };
    return crestCache.get(key);
  }
  function drawGrid() {
    const g = el('arCrGrid'); g.innerHTML = '';
    for (let k = 0; k < 100; k++) {
      const mk = (camp === 2 ? 101 : 1) + k; if (used.includes(mk)) continue;
      const c = document.createElement('div');
      c.style.cssText = `position:absolute;left:${(k % 10) * 16}px;top:${Math.floor(k / 10) * 16}px;width:15px;height:15px;cursor:pointer;background:url(${crestURL(mk)})`;
      c.title = mk;
      if (mk === crest) { const f = document.createElement('div'); f.style.cssText = 'position:absolute;inset:0;background:url(assets/int/293.png)'; c.appendChild(f); }
      c.onclick = () => { crest = mk; drawGrid(); };
      g.appendChild(c);
    }
  }
  // ---- 핵심 멤버 (0x717): + 초대 (0x718), − 빼기 (0x71a), OK 마침 (0x71c), CANCEL 취소 (0x71e)
  let core = [];
  function coreWin(m) {
    hide(el('arCreate') || document.createElement('div'));
    core = m.members.slice(); const d = win('arCore', 524, 214, 279);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      text(d, 30, 20, 110, 12, M0(0xf2));
      const n = input(d, 30, 44, 110, 16, 14); n.id = 'arCoreName';
      btn(d, 555, 147, 42, 23, 20, () => { if (n.value.trim()) A({ a: 'invite', name: n.value.trim() }); });
      btn(d, 554, 173, 42, 23, 20, () => { const v = n.value.trim() || core.sel; if (v) A({ a: 'uninvite', name: v }); });
      const l = text(d, 30, 87, 132, 151); l.id = 'arCoreList'; l.style.overflowY = 'auto'; l.style.pointerEvents = 'auto';
      btn(d, 560, 39, 248, 47, 20, () => A({ a: 'form' }));
      btn(d, 457, 89, 248, 60, 20, () => { A({ a: 'cancel' }); hide(d); });
    }
    drawCore(); show(d);
  }
  function drawCore() {
    const l = el('arCoreList'); l.innerHTML = '';
    for (const n of core) { const r = document.createElement('div'); r.className = 'pxl'; r.textContent = n; r.onclick = () => { core.sel = n; el('arCoreName').value = n; }; l.appendChild(r); }
  }
  // ---- 군단 정보 (F9, n-ia-ib-ba 309×388, 0x1003e870): 글 칸 자리는 창 초기화 함수를 돌려 얻은 값
  //   이름 (70,60), 군단장 0/0/0xdb (50,80), 부관 0/0/0xdc (50,94), 동맹 0/0/0xdd (50,108), 군단 공지 0/0/0xde (48,163)→(50,180), 부대 공지 0/0/0xdf (48,211)→(50,230), 상태 0/0/0xe0 (48,261)→(50,278)
  //   아래 단추 일곱: 군단 탈퇴(0/0/0x148), 부대 탈퇴(0x149), 정규병·용병·부대원 모집, 홀로 돌아가기(0x1a5), 멤버에게 가기(0x1a4). 닫기 (279,9)
  function info(m) {
    const d = win('arInfo', 556, 309, 388);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      text(d, 70, 60, 180, 14).id = 'arInName'; text(d, 50, 80, 200, 14).id = 'arInCmd'; text(d, 50, 94, 200, 14).id = 'arInLt';
      text(d, 50, 108, 100, 14, M0(0xdd)); text(d, 48, 163, 192, 13, M0(0xde)); text(d, 48, 211, 192, 13, M0(0xdf)); text(d, 48, 261, 192, 13, M0(0xe0));
      text(d, 50, 122, 200, 36).id = 'arInAll'; text(d, 50, 180, 210, 25).id = 'arInNotice'; text(d, 50, 230, 210, 25).id = 'arInUnit'; text(d, 50, 278, 210, 26).id = 'arInStat';
      btn(d, 470, 76, 348, 24, 23, () => UI.msgBox(M0(0x148).trim(), ['yes', 'no'], y => { if (y) A({ a: 'withdraw' }); }));
      btn(d, 471, 99, 348, 22, 23, () => UI.msgBox(M0(0x149), ['yes', 'no'], y => { if (y) A({ a: 'unitquit' }); }));
      btn(d, 472, 121, 348, 24, 23, () => employ(1));
      btn(d, 473, 145, 348, 23, 23, () => employ(2));   // 용병 (0x77c 종류 2)
      btn(d, 474, 169, 348, 22, 23, () => employ(3));
      btn(d, 475, 191, 348, 24, 23, () => UI.msgBox(M0(0x1a5), ['yes', 'no'], y => { if (y) A({ a: 'returnagit' }); }));   // 0x778
      btn(d, 476, 214, 348, 24, 23, () => UI.msgBox(M0(0x1a4), ['ok', 'cancel'], (y, v) => { if (y && v) A({ a: 'warpmember', name: v.trim() }); }, true));   // 0x784
      btn(d, 477, 279, 9, 22, 22, () => hide(d));
    }
    const f = (c, v) => fmt(M0(c), v || '');
    el('arInName').textContent = m.none ? '' : m.name; el('arInCmd').textContent = m.none ? '' : f(0xdb, m.commander); el('arInLt').textContent = m.none ? '' : f(0xdc, m.lt ? `${m.lt} (${m.unit})` : '');
    el('arInAll').textContent = m.none ? '' : (m.allies || []).join(', '); el('arInNotice').textContent = m.none ? '' : m.notice; el('arInUnit').textContent = m.none ? '' : m.unitNotice || ''; el('arInStat').textContent = '';
    show(d);
  }
  // ---- 모집 (ia-z11-ba 235×114, 0x100415a0): 이름칸 (36,53)~(151,70), + 넣기 (166,53), − 빼기 (192,53), 닫기 (56,81). 문장 0/0/0x155
  //   같은 창을 부관 임명·해임(0x72e, 문장 0/0/0x156)과 부대원 모집(0x780)에도 쓴다 (받는 패킷 0x731, 0x1001ed50)
  let empKind = 1;
  function employ(kind) {
    empKind = kind; const d = win('arEmp', 482, 235, 114);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      text(d, 18, 24, 207, 22).id = 'arEmpText';
      const n = input(d, 36, 53, 115, 17, 14); n.id = 'arEmpName';
      const go = fire => { const v = n.value.trim(); if (!v) return;
        if (empKind === 'lt') A({ a: 'appoint', name: v, on: fire ? 0 : 1 }); else if (empKind === 2) { if (fire) A({ a: 'soldier', name: v, fire: 1 }); else UI.msgBox(fmt(M0(0x6a), v), ['ok', 'cancel'], (y, pay) => { if (y) A({ a: 'soldier', name: v, pay: Math.floor(Number(pay)) || 0 }); }, true); }   // 0/0/0x6a → 입력 종류 0x2d
        else if (empKind === 3) A({ a: 'unithire', name: v, fire }); else A({ a: 'hire', name: v, fire }); };
      btn(d, 555, 166, 53, 23, 20, () => go(0));
      btn(d, 554, 192, 53, 23, 20, () => go(1));
      btn(d, 553, 56, 81, 60, 20, () => hide(d));
    }
    el('arEmpText').textContent = M0(kind === 'lt' ? 0x156 : 0x155);
    el('arEmpName').value = ''; show(d);
  }
  // ---- 관리 (0x727 → ia-z20-ba 136×325, 0x100534f0): 단추 아홉 ia-z20-bu (19, 49+약 25.4k), 글 0/0/0xf3~0xfb, 닫기 (35,281)
  //   부관 관리(0x72c)·동맹·전쟁(0x748)·공지·멤버(0x754)·군단장 관리·홀(0x75c)·본부(0x79c)·해산(0/0/0x65)
  const Z20_TOP = [49, 75, 101, 127, 152, 176, 202, 227, 252];
  // 받은 0x727 의 바이트가 2 (부관) 이면 동맹·전쟁·군단장 관리·본부·해산 단추를 끈다: 셋째 칸 그림(EnableButton 0 → 상태 2), 글은 0xa0a0a0 (Main.dll 0x10054900, ExStage ShowTextAfterDisabled 0x10010bd0)
  const MNG_OFF = [1, 2, 5, 7, 8];
  function manage(kind) {
    const d = win('arMng', 492, 136, 325);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      const act = [() => A({ a: 'ltmenu' }), () => allyMenu(), () => A({ a: 'warmanage' }), () => bulletin(), () => A({ a: 'members' }), () => cmdMenu(), () => A({ a: 'agitmanage' }), () => A({ a: 'basemanage' }),
        () => UI.msgBox(M0(0x65), ['yes', 'no'], y => { if (y) { A({ a: 'breakup' }); hide(d); } })];
      d._btns = act.map((fn, k) => { const b = btn(d, 493, 19, Z20_TOP[k], 97, 23, () => { if (!b._off) fn(); }, 0xf3 + k); return b; });
      btn(d, 553, 35, 281, 60, 20, () => hide(d));
    }
    d._btns.forEach((b, k) => { const off = kind === 2 && MNG_OFF.includes(k); b._off = off; b.style.backgroundPosition = off ? '0 -46px' : '0 0'; b.style.color = off ? '#a0a0a0' : '#fff'; b.style.cursor = off ? 'default' : ''; });
    show(d);
  }
  // 공지 고르기 (ia-z21-ba 190×108, 0x100579c0): 단추 둘 ia-z21-bu (22,19) (22,44), 닫기 (64,76)
  function bulletin() {
    const d = win('arBul', 494, 190, 108);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      btn(d, 495, 22, 19, 148, 23, () => { A({ a: 'notice' }); hide(d); }, 0x11e);
      btn(d, 495, 22, 44, 148, 23, () => { A({ a: 'notice', kind: 2 }); hide(d); }, 0x11f);
      btn(d, 553, 64, 76, 60, 20, () => hide(d));
    }
    show(d);
  }
  // 군단장 관리 (ia-z21-ba 둘째, 0x10057220): 비밀번호 바꾸기 0/0/0x128, 군단장 넘기기 0x129
  function cmdMenu() {
    const d = win('arCmd', 494, 190, 108);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      btn(d, 495, 22, 19, 148, 23, () => pwWin('cmdpw'), 0x128);
      btn(d, 495, 22, 44, 148, 23, () => UI.msgBox(M0(0x12a), ['ok', 'cancel'], (y, v) => { if (y && v) A({ a: 'transfer', name: v }); }, true), 0x129);
      btn(d, 553, 64, 76, 60, 20, () => hide(d));
    }
    show(d);
  }
  // 공지 쓰기 (ia-z15-ba 255×166, 0x1005a1b0): 지금 공지 0/0/0x120 (30,15), 새 공지 0/0/0x121 (30,70), OK (107,130), CANCEL (159,130)
  let noticeKind = 1;
  function noticeWin(cur, kind) {
    noticeKind = kind || 1;
    const d = win('arNot', 487, 255, 166);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      text(d, 30, 15, 203, 13, M0(0x120)); text(d, 30, 70, 203, 15, M0(0x121));
      text(d, 36, 34, 186, 29).id = 'arNotCur';
      const t = input(d, 36, 88, 186, 36, 62, 'area'); t.id = 'arNotNew';
      btn(d, 560, 107, 130, 47, 20, () => { A({ a: 'notice', text: t.value, kind: noticeKind }); hide(d); });
      btn(d, 457, 159, 130, 60, 20, () => hide(d));
    }
    el('arNotCur').textContent = cur; el('arNotNew').value = ''; show(d);
  }
  // 멤버 (ia-z4-ba 214×547, 0x100507b0): CMD (50,38) 이름 (90,38), LT (50,63), UNIT (50,174), REG (50,285), MERC (50,395), 목록은 그 아래 칸. 닫기 (77,512)
  function members(m) {
    const d = win('arMem', 514, 214, 547);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      [[0x122, 38], [0x123, 63], [0x124, 174], [0x125, 285], [0x126, 395]].forEach(([c, y]) => text(d, 50, y, 40, 14, M0(c)));
      text(d, 90, 38, 90, 14).id = 'arMemCmd';
      [['arMemLt', 88], ['arMemUnit', 200], ['arMemReg', 311], ['arMemMerc', 421]].forEach(([id, y]) => { const t = text(d, 50, y, 113, 78); t.id = id; t.style.overflowY = 'auto'; t.style.pointerEvents = 'auto'; });
      btn(d, 553, 77, 512, 60, 20, () => hide(d));
    }
    el('arMemCmd').textContent = m.commander; el('arMemUnit').textContent = ''; el('arMemReg').textContent = m.members.join('\n');
    const lt = el('arMemLt'); lt.innerHTML = '';
    for (const n of m.lts || []) { const r = document.createElement('div'); r.className = 'pxl'; r.textContent = n; r.onclick = () => A({ a: 'unit', name: n }); lt.appendChild(r); } el('arMemMerc').textContent = '';
    UI.sysLine(M0(0x1a9));
    show(d);
  }
  // ---- 부관 관리 (0x72d → ia-z12-ba 210×164, 0x10058190): 단추 넷 ia-z12-bu (23,20/46/73/99) 0/0/0xfc~0xff, CANCEL (74,131)
  //   관리 창 첫 단추가 0x72c 를 보내고, 받은 0x72d 바이트로 연다 (0x10058b80): 1 군단장 → 비밀번호 단추(+0x6d0) 끔, 2 부관 → 앞 셋(+0xb8·+0x2c0·+0x4c8) 끔.
  //   권한 단추는 0x736 (받으면 0x737 → 권한 창), 비밀번호 단추는 0x73c (받으면 0x73d → 비밀번호 창) 을 보낸다 (0x10058c74·0x10058c94)
  function ltMenu(kind) {
    const d = win('arLt', 483, 210, 164);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      d._btns = [btn(d, 484, 23, 20, 160, 23, () => employ('lt'), 0xfc),
        btn(d, 484, 23, 46, 160, 23, () => ltChange(), 0xfd),
        btn(d, 484, 23, 73, 160, 23, () => A({ a: 'permclick' }), 0xfe),
        btn(d, 484, 23, 99, 160, 23, () => A({ a: 'ltpwclick' }), 0xff)];
      d._btns.forEach(b => { const f = b.onclick; b.onclick = e => { if (!b._off) f(e); }; });
      btn(d, 457, 74, 131, 60, 20, () => hide(d));
    }
    const offs = kind === 1 ? [3] : kind === 2 ? [0, 1, 2] : [];
    d._btns.forEach((b, k) => { const off = offs.includes(k); b._off = off; b.style.backgroundPosition = off ? '0 -46px' : '0 0'; b.style.color = off ? '#a0a0a0' : '#fff'; b.style.cursor = off ? 'default' : ''; });
    show(d);
  }
  // ---- 부관 바꾸기 (ia-z19-ba 260×114, Main.dll 0x1004a8a0): 글 0/0/0x102 (25,20)~(110,36), 0x103 (25,50)~(110,66), 이름칸 (124,20)~(240,36)·(124,50)~(240,66),
  //   OK n-ia-ok-bu (85,80), CANCEL n-ia-aa-bu (140,80). 두 이름(17 바이트씩)을 보낸다 (ProcessChangeSubCommander 0x414140: 지금 부관, 새 부관)
  function ltChange() {
    const d = win('arLtChg', 491, 260, 114);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      text(d, 25, 20, 85, 16, M0(0x102)); text(d, 25, 50, 85, 16, M0(0x103));
      input(d, 124, 20, 116, 16, 16).id = 'arLcFrom'; input(d, 124, 50, 116, 16, 16).id = 'arLcTo';
      btn(d, 560, 85, 80, 47, 20, () => { hide(d); A({ a: 'changelt', from: el('arLcFrom').value.trim(), to: el('arLcTo').value.trim() }); });
      btn(d, 457, 140, 80, 60, 20, () => hide(d));
    }
    el('arLcFrom').value = el('arLcTo').value = ''; show(d);
  }
  // ---- 권한 (0x737 → ia-z16-ba 210×284, 0x1005c750): 부관 이름칸 (80,25), 찾기 ia-z6-bu (181,22), 권한 여섯 0/0/0x105~0x10a (20, 74+약 28.6k),
  //   칸마다 두 단추 ia-z6s-bu (126,y)(160,y) = 줌·뺌, OK (53,253), CANCEL (103,253). 비트 1 모집, 2 용병, 4 아이템, 8 돈, 16 구매, 32 홀 (RMS_ARMY_CHANGEPERMISSION)
  const PERM_Y = [74, 103, 131, 159, 188, 217];
  let perm = 0;
  function permWin() {
    const d = win('arPerm', 488, 210, 284);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      text(d, 20, 25, 58, 14, M0(0x104));
      const n = input(d, 82, 25, 92, 14, 14); n.id = 'arPermName';
      btn(d, 520, 181, 22, 19, 19, () => { if (n.value.trim()) A({ a: 'getperm', name: n.value.trim() }); });
      PERM_Y.forEach((y, k) => {
        text(d, 20, y, 100, 18, M0(0x105 + k));
        btn(d, 521, 126, y, 18, 17, () => { perm |= 1 << k; drawPerm(); }).id = 'arPermOn' + k;
        btn(d, 521, 160, y, 18, 17, () => { perm &= ~(1 << k); drawPerm(); }).id = 'arPermOff' + k;
      });
      btn(d, 560, 53, 253, 47, 20, () => { if (n.value.trim()) A({ a: 'setperm', name: n.value.trim(), perm }); });
      btn(d, 457, 103, 253, 60, 20, () => hide(d));
    }
    perm = 0; drawPerm(); el('arPermName').value = ''; show(d);
  }
  function drawPerm() { if (!el('arPermOn0')) return; for (let k = 0; k < 6; k++) { const on = !!(perm & (1 << k)); el('arPermOn' + k).style.backgroundPosition = on ? '0 100%' : '0 0'; el('arPermOff' + k).style.backgroundPosition = on ? '0 0' : '0 100%'; } }
  // ---- 비밀번호 (ia-z23-ba 227×141, 0x1004b440): ENTER PW 0/0/0x10d (20,27), CONFIRM PW 0/0/0x10e (20,70), OK (61,105), CANCEL (109,105)
  //   군단장 비밀번호(0x756), 부관 비밀번호(0x73e), 군단장을 넘겨받을 때·부관이 바뀔 때의 새 비밀번호에 쓴다
  let pwThen = null;
  function pwWin(kind, then) {
    pwThen = then || (pw => A({ a: kind, password: pw }));
    const d = win('arPw', 497, 227, 141);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      text(d, 20, 27, 90, 15, M0(0x10d)); text(d, 20, 70, 90, 18, M0(0x10e));
      input(d, 122, 27, 73, 15, 10, 'pw').id = 'arPw1'; input(d, 122, 70, 73, 18, 10, 'pw').id = 'arPw2';
      btn(d, 560, 61, 105, 47, 20, () => { const a = el('arPw1').value; if (!a || a !== el('arPw2').value) { UI.msgBox(M0(0x153), ['ok']); return; } hide(d); pwThen(a); });
      btn(d, 457, 109, 105, 60, 20, () => { hide(d); if (pwThen.cancel) pwThen.cancel(); });
    }
    el('arPw1').value = el('arPw2').value = ''; show(d);
  }
  // ---- 부관으로 임명될 때 (0/0/0x195, 0x197 → ia-z13-ba 220×195, 0x10045c10): 부대 이름 0/0/0x100, 비밀번호 0x101, 확인 0x10e, OK (57,165), CANCEL (106,165)
  let ltAsk = null;
  function ltWin(m) {
    ltAsk = m; const d = win('arLtNew', 485, 220, 195);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      text(d, 18, 16, 186, 12, M0(0x100)); text(d, 18, 64, 186, 12, M0(0x101)); text(d, 18, 112, 186, 12, M0(0x10e));
      input(d, 66, 31, 88, 16, 10).id = 'arLtUnit'; input(d, 66, 81, 88, 16, 10, 'pw').id = 'arLtPw'; input(d, 66, 131, 88, 16, 10, 'pw').id = 'arLtPw2';
      btn(d, 560, 57, 165, 47, 20, () => {
        const u = el('arLtUnit').value.trim(), pw = el('arLtPw').value; if (!u) { UI.msgBox(M0(0x100), ['ok']); return; }
        if (!pw || pw !== el('arLtPw2').value) { UI.msgBox(M0(0x153), ['ok']); return; }
        A({ a: 'appointans', commander: ltAsk.commander, ok: 1, unit: u, password: pw }); hide(d);
      });
      btn(d, 457, 106, 165, 60, 20, () => { A({ a: 'appointans', commander: ltAsk.commander, ok: 0 }); hide(d); });
    }
    for (const id of ['arLtUnit', 'arLtPw', 'arLtPw2']) el(id).value = '';
    UI.sysLine(fmt(M0(0x195), m.commander, m.army)); UI.sysLine(M0(0x197)); show(d);
  }
  // ---- 동맹 (ia-z7-ba 129×105, 0x10055540): Form 0/0/0x10f (18,16) → 0x740, Dissolve 0x110 (18,42) → 0x78e, 닫기 (34,72)
  function allyMenu() {
    const d = win('arAlly', 522, 129, 105);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      btn(d, 523, 18, 16, 93, 23, () => A({ a: 'allyclick' }), 0x10f);
      btn(d, 523, 18, 42, 93, 23, () => A({ a: 'allybreakclick' }), 0x110);
      btn(d, 553, 34, 72, 60, 20, () => hide(d));
    }
    show(d);
  }
  // 동맹 신청 (0x741 → ia-z23-ba, 0x10046c00): Army Name: 0/0/0x111 (12,27), Amount: 0x112 (12,70), OK (61,105), CANCEL (109,105)
  function allyAsk() {
    const d = win('arAllyAsk', 497, 227, 141);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      text(d, 12, 27, 98, 15, M0(0x111)); text(d, 12, 70, 98, 18, M0(0x112));
      input(d, 122, 27, 73, 15, 10).id = 'arAaName'; input(d, 122, 70, 73, 18, 10).id = 'arAaAmt';
      btn(d, 560, 61, 105, 47, 20, () => { const n = el('arAaName').value.trim(); if (n) { A({ a: 'ally', name: n, amount: parseInt(el('arAaAmt').value, 10) || 0 }); hide(d); } });
      btn(d, 457, 109, 105, 60, 20, () => hide(d));
    }
    el('arAaName').value = ''; el('arAaAmt').value = '0'; show(d);
  }
  // 동맹 깨기 (0x78f → ia-z14-ba 230×108, 0x10049d60): Army Name 0/0/0x113, 이름칸 (74,47)~(170,64), OK (64,77), CANCEL (113,77)
  function allyBreak() {
    const d = win('arAllyBrk', 486, 230, 108);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      text(d, 17, 30, 198, 14, M0(0x113));
      input(d, 74, 47, 96, 17, 10).id = 'arAbName';
      btn(d, 560, 64, 77, 47, 20, () => { const n = el('arAbName').value.trim(); if (n) { A({ a: 'allybreak', name: n }); hide(d); } });
      btn(d, 457, 113, 77, 60, 20, () => hide(d));
    }
    el('arAbName').value = ''; show(d);
  }
  // ---- 아지트 고르기 (0x787 → ia-z3-ba 251×276, 0x100426a0): 층 단추 is-id-bu 15×15 스무 개, 기지 단추 B2.
  //   빈 층을 누르면 0x788, 빌린 층은 단추를 끄고 정보만 보인다 (0x160, 기지 0x168). '자유군 활동비 납부' 는 0x78c
  let agSel = 0, agInfo = [];
  function selectAgit(m) {
    const d = win('arAgit', 502, 251, 276);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      text(d, 90, 77, 110, 12, M0(0xe1)); text(d, 85, 153, 115, 14, M0(0xe2));
      const ds = text(d, 23, 24, 207, 46, ''); ds.id = 'arAgDesc'; ds.style.whiteSpace = 'pre-line';
      const b0 = btn(d, 561, 116, 107, 15, 15, () => {}, 'B2'); b0.id = 'arAgB0'; b0.onmouseenter = () => { ds.textContent = agInfo[0]; };
      for (let k = 1; k <= 20; k++) {
        const b = btn(d, 561, 48 + 15 * ((k - 1) % 10), 170 + 16 * Math.floor((k - 1) / 10), 15, 15, () => { if (!b.dataset.off) A({ a: 'agitclick', n: k }); }, String(k));
        b.id = 'arAg' + k; b.style.fontSize = '9px'; b.onmouseenter = () => { ds.textContent = agInfo[k]; };
      }
      btn(d, 503, 61, 216, 130, 23, () => A({ a: 'payactivity' }), 0xe3);
      btn(d, 553, 98, 245, 60, 20, () => hide(d));
      d.onmouseleave = () => { ds.textContent = M0(0x165); };
    }
    const war = s => s === 1 ? M0(0x162) : s === 2 ? M0(0x163) : s === 3 ? M0(0x164) : M0(0x161);
    el('arAgDesc').textContent = M0(0x165);
    agInfo[0] = m.base ? fmt(M0(0x168), m.base.name, m.base.commander, M0(0x164)) : M0(0x166);
    el('arAgB0').dataset.off = m.base ? 1 : ''; el('arAgB0').style.opacity = m.base ? .5 : 1;
    for (const r of m.list) {
      const b = el('arAg' + r.n); agInfo[r.n] = r.name ? fmt(M0(0x160), r.n, r.name, r.commander, M0(0x164)) : fmt(M0(0x9c), r.n);
      b.dataset.off = r.name ? 1 : ''; b.style.opacity = r.name ? .5 : 1;
    }
    void war; show(d);
  }
  // ---- 빌리는 비용 (0x789 → ia-z23-ba 227×141, 0x10044260): 보증금·임대료 칸, 확인 → 0x78a
  function agitRent(m) {
    const d = win('arAgRent', 497, 227, 141);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      const a = input(d, 122, 27, 73, 18, 12); a.id = 'arAgDep'; a.readOnly = true;
      const b = input(d, 122, 70, 73, 18, 12); b.id = 'arAgRnt'; b.readOnly = true;
      btn(d, 560, 59, 105, 47, 20, () => { A({ a: 'agitrent', n: +d.dataset.n }); hide(d); });
      btn(d, 553, 109, 105, 60, 20, () => hide(d));
    }
    d.dataset.n = m.n; el('arAgDep').value = m.deposit.toLocaleString(); el('arAgRnt').value = m.rent.toLocaleString(); show(d);
  }
  // ---- 금고 (0x767 → ia-z28-ba 137×104, 0x10067b10): 금고(0x768) · 창고(0x76a)
  function safe() {
    const d = win('arSafe', 501, 137, 104);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      btn(d, 481, 20, 18, 97, 23, () => A({ a: 'safemoney' }), 0x13e);
      btn(d, 481, 20, 44, 97, 23, () => A({ a: 'safeitems' }), 0x13f);
      btn(d, 553, 38, 75, 60, 20, () => hide(d));
    }
    show(d);
  }
  // ---- 자금 관리 (0x769 → ia-z40-ba 186×186, 0x100450d0): 세 칸. 돈을 칸에 끌어 놓으면 0/0/0x43 → 0x76c, 칸을 누르면 0/0/0x45 → 0x76e
  let sMoney = [0, 0, 0];
  // 기지는 열 칸 (0x7ab → ia-z5-ba 186×500, 0x10047b10): 이름 (30, 16+약 44k), 금액 (87, 36+약 44k), 닫기 (63,470)
  const SM10_L = [16, 59, 104, 147, 192, 237, 279, 323, 368, 411], SM10_V = [36, 79, 124, 167, 212, 257, 299, 343, 388, 431];
  function safeMoney(m) {
    if ((m.money && m.money.length === 10) || (m.slot > 3) || (!m.money && el('arSafeM10') && el('arSafeM10').style.display === 'block')) return safeMoney10(m);
    const d = win('arSafeM', 516, 186, 186);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      [16, 59, 104].forEach((y, i) => {
        text(d, 30, y, 129, 12, fmt(M0(0x140), i + 1));
        const v = text(d, 87, y + 20, 72, 16, '0'); v.id = 'arSm' + i; v.style.cursor = 'pointer'; v.style.textAlign = 'right'; v.dataset.slot = i + 1;
        v.onclick = () => { if (sMoney[i] > 0) UI.askNum(M0(0x45), sMoney[i], n => A({ a: 'safemoneymove', slot: i + 1, n, put: 0 })); };
      });
      btn(d, 553, 63, 156, 60, 20, () => hide(d));
    }
    if (m.money) sMoney = m.money.slice();
    if (m.slot) sMoney[m.slot - 1] = m.money1;
    sMoney.forEach((v, i) => { el('arSm' + i).textContent = v.toLocaleString(); }); show(d);
  }
  let sMoney10 = Array(10).fill(0);
  function safeMoney10(m) {
    const d = win('arSafeM10', 517, 186, 500);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      SM10_L.forEach((y, i) => {
        text(d, 30, y, 129, 12, fmt(M0(0x140), i + 1));
        const v = text(d, 87, SM10_V[i], 72, 16, '0'); v.id = 'arSm10_' + i; v.style.cursor = 'pointer'; v.style.textAlign = 'right';
        v.onclick = () => { if (sMoney10[i] > 0) UI.askNum(M0(0x45), sMoney10[i], n => A({ a: 'safemoneymove', slot: i + 1, n, put: 0 })); };
      });
      btn(d, 553, 63, 470, 60, 20, () => hide(d));
    }
    if (m.money) sMoney10 = m.money.slice();
    if (m.slot) sMoney10[m.slot - 1] = m.money1;
    sMoney10.forEach((v, i) => { el('arSm10_' + i).textContent = v.toLocaleString(); }); show(d);
  }
  // ---- 물품 관리 (0x76b → ia-z27-ba 442×461, 0x10063010): 10×10 칸 (35×35, 40 간격). 끌어 놓으면 0/0/0x44 → 0x770, 두 번 누르면 꺼내기
  let sItems = [];
  function safeItems(m) {
    const d = win('arSafeI', 500, 442, 461);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      const g = document.createElement('div'); g.id = 'arSiGrid'; g.style.cssText = 'position:absolute;left:23px;top:25px;width:395px;height:395px'; d.appendChild(g);
      btn(d, 553, 190, 431, 60, 20, () => hide(d));
    }
    sItems = m.items; const g = el('arSiGrid'); g.innerHTML = '';
    for (const it of sItems) {
      const c = UI.cell(it, 40 * (it.slot % 10), 40 * Math.floor(it.slot / 10)); c.title = it.name + (it.desc ? '\n' + it.desc : '');
      c.ondblclick = ev => A({ a: 'safeget', slot: it.slot, n: ev.shiftKey ? it.n : 1 }); g.appendChild(c);
    }
    show(d);
  }
  // 아이템 창에서 끌어 놓기 (원작 0x1001cac0~: 돈 → 자금 칸 0/0/0x43, 아이템 → 창고 0/0/0x44)
  window.safeDrop = (under, dr) => {
    const sm = el('arSafeM'), si = el('arSafeI');
    if (sm && sm.style.display === 'block' && sm.contains(under) && dr.slot === 'money') {
      const r = sm.getBoundingClientRect(), y = (under.getBoundingClientRect().top - r.top) / window.stageK(), slot = y < 59 ? 1 : y < 104 ? 2 : 3;
      UI.askNum(M0(0x43), window.myMoney ? window.myMoney() : 4000000000, n => A({ a: 'safemoneymove', slot, n, put: 1 })); return true;
    }
    const s10 = el('arSafeM10');
    if (s10 && s10.style.display === 'block' && s10.contains(under) && dr.slot === 'money') {
      const y = (under.getBoundingClientRect().top - s10.getBoundingClientRect().top) / window.stageK(); let slot = 1; SM10_L.forEach((t, i) => { if (y >= t) slot = i + 1; });
      UI.askNum(M0(0x43), 4000000000, n => A({ a: 'safemoneymove', slot, n, put: 1 })); return true;
    }
    if (si && si.style.display === 'block' && si.contains(under) && typeof dr.slot === 'number') {
      UI.askNum(M0(0x44), dr.it.n || 1, n => A({ a: 'safeput', slot: dr.slot, n })); return true;
    }
    return false;
  };
  // ---- 아지트 관리 (0x75d → ia-z32-ba 160×130, 0x10054b90): ia-z32-bu 셋 (17,18/44/70) 세율 조정 0x75e · 임대료 납부 0x762 · 반납 0/0/0x14e → 0x764
  function agitManage() {
    const d = win('arAgMng', 505, 160, 130);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      btn(d, 506, 17, 18, 128, 23, () => A({ a: 'shoptax' }), 299);
      btn(d, 506, 17, 44, 128, 23, () => A({ a: 'payrent' }), 300);
      btn(d, 506, 17, 70, 128, 23, () => UI.msgBox(M0(0x14e), ['yes', 'no'], y => { if (y) { A({ a: 'restoreagit' }); hide(d); } }), 0x12d);
      btn(d, 553, 49, 99, 60, 20, () => hide(d));
    }
    show(d);
  }
  // ---- 상점 세율 (0x75f → ia-z33-ba 240×159, 0x10065210): 상점명·현재 세율, 목록 (24,37 174×73), 줄을 누르면 세율 창
  function shopTax(m) {
    const d = win('arShopTax', 507, 240, 159);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      text(d, 32, 19, 88, 14, M0(0x12e)); text(d, 152, 19, 58, 14, M0(0x12f));
      const l = document.createElement('div'); l.id = 'arShopList'; l.style.cssText = 'position:absolute;left:24px;top:37px;width:174px;height:73px;overflow-y:auto;color:#fff;font:12px var(--uf)'; d.appendChild(l);
      btn(d, 553, 136, 126, 60, 20, () => hide(d));
    }
    const l = el('arShopList'); l.innerHTML = '';
    for (const r of m.list) {
      const row = document.createElement('div'); row.style.cssText = 'display:flex;justify-content:space-between;height:14px;cursor:pointer';
      row.innerHTML = `<span></span><span>${r.tax}</span>`; row.firstChild.textContent = M0(0x173 + r.n);
      row.onclick = () => taxRate({ shop: r.n, rate: r.tax }); l.appendChild(row);
    }
    show(d);
  }
  // ---- 세율 바꾸기 (ia-z31-ba 201×125, 0x100646b0): 현재 세율 / 변경할 세율 칸, 확인 → 0x760 (상점, 세율)
  function taxRate(m) {
    const d = win('arTax', 504, 201, 125);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      text(d, 20, 26, 90, 16, M0(0x12f)); const v = text(d, 120, 26, 40, 16, ''); v.id = 'arTaxCur';
      text(d, 20, 62, 90, 15, M0(0x130)); const e = input(d, 120, 62, 40, 16, 2); e.id = 'arTaxNew';
      btn(d, 560, 43, 94, 47, 20, () => { const r = Math.floor(Number(el('arTaxNew').value)); if (r >= 0 && r <= 50) A({ a: 'changetax', shop: +d.dataset.shop, rate: r }); hide(d); });
      btn(d, 457, 93, 94, 60, 20, () => hide(d));
    }
    d.dataset.shop = m.shop; el('arTaxCur').textContent = m.rate; el('arTaxNew').value = ''; show(d);
  }
  // ---- 기지 관리 (0x79d → ia-z9-ba 190×170, 0x10055d00): ia-z9-bu (23, 28/54/80/106) 아지트 세율조정 0x7ae · 방어 시스템 (ia-z10) · 내부 수리 0x7a2 · 반납 0/0/0x150 → 0x7a6
  function baseManage() {
    const d = win('arBase', 526, 190, 170);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      btn(d, 527, 23, 28, 148, 23, () => A({ a: 'agittax' }), 0x1ae);
      btn(d, 527, 23, 54, 148, 23, () => guardMenu(), 0x131);
      btn(d, 527, 23, 80, 148, 23, () => A({ a: 'repairclick' }), 0x132);
      btn(d, 527, 23, 106, 148, 23, () => UI.msgBox(M0(0x150), ['yes', 'no'], y => { if (y) { A({ a: 'baserestore' }); hide(d); } }), 0x133);
      btn(d, 457, 67, 140, 60, 20, () => hide(d));
    }
    show(d);
  }
  // 방어 시스템 고르기 (ia-z10-ba 137×130, 0x100568b0): 기관총 1 · 지뢰 2 · 독가스 3 → 0x79e
  function guardMenu() {
    const d = win('arGuardK', 480, 137, 130);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      [0x137, 0x138, 0x139].forEach((t, i) => btn(d, 481, 19, 18 + 26 * i, 97, 23, () => { A({ a: 'guardclick', kind: i + 1 }); hide(d); }, t));
      btn(d, 553, 38, 101, 60, 20, () => hide(d));
    }
    show(d);
  }
  // 방어물 놓기 (0x79f → ia-z34-ba 223×159, 0x1004d450): 현재수량 n/25, 비용 0/0/0x13b, 좌표 X·Y, 확인 → 0x7a0
  function addGuard(m) {
    const d = win('arGuardAdd', 508, 223, 159);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      text(d, 25, 23, 75, 17, M0(0x13a)); const n = text(d, 140, 23, 50, 17, ''); n.id = 'arGaN';
      const c = text(d, 25, 50, 160, 40, ''); c.id = 'arGaCost'; c.style.whiteSpace = 'pre-line';
      text(d, 23, 95, 60, 14, M0(0x13c));
      const x = input(d, 105, 95, 30, 14, 3); x.id = 'arGaX'; const y = input(d, 156, 95, 30, 14, 3); y.id = 'arGaY';
      btn(d, 560, 58, 126, 47, 20, () => { A({ a: 'guardadd', kind: +d.dataset.kind, x: +el('arGaX').value, y: +el('arGaY').value }); hide(d); });
      btn(d, 457, 111, 126, 60, 20, () => hide(d));
    }
    d.dataset.kind = m.kind; el('arGaN').textContent = `${m.n}/${m.max}`;
    el('arGaCost').textContent = fmt(M0(0x13b), m.cost / 10000, 1); el('arGaX').value = ''; el('arGaY').value = ''; show(d); el('arGaX').focus();
  }
  // 내부 수리 (0x7a3 → ia-z39-ba 321×274, 0x1004e010): 문 묶음 여덟 (손상 %), 누르면 0/0/0x14f (비용) → 0x7a4
  const RP_POS = [[38, 24], [252, 24], [67, 70], [223, 70], [67, 160], [223, 160], [38, 204], [252, 204]];
  function repair(m) {
    const d = win('arRepair', 513, 321, 274);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      RP_POS.forEach(([x, y], i) => { const b = btn(d, 561, x, y, 29, 16, () => { const pct = +b.dataset.p || 0; if (!pct) return; UI.msgBox(fmt(M0(0x14f), Math.floor(pct * (+d.dataset.unit) / 100)), ['yes', 'no'], ok => { if (ok) A({ a: 'repair', grp: i + 1 }); }); }, '0'); b.id = 'arRp' + i; b.style.fontSize = '10px'; });
      text(d, 110, 130, 110, 14, M0(0x13d));
      btn(d, 553, 131, 241, 60, 20, () => hide(d));
    }
    d.dataset.unit = m.unit;
    m.groups.forEach((v, i) => { const b = el('arRp' + i); b.dataset.p = v; b.textContent = String(v); });
    show(d);
  }
  // ---- 기지 금고 (0x7a7 → ia-z1-ba 131×191, 0x10048fd0): ia-z1-bu (17, 19/45/71/97/122) 물품 보관/인출 0x76a · 무기·방어구·장신구·회복제 구입 0x7a8 (1~4)
  function baseSafe() {
    const d = win('arBaseSafe', 478, 131, 191);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      btn(d, 479, 17, 19, 97, 23, () => A({ a: 'safeitems' }), 0x143);
      [45, 71, 97, 122].forEach((y, i) => btn(d, 479, 17, y, 97, 23, () => A({ a: 'baseshop', n: i + 1 }), 0x144 + i));
      btn(d, 553, 34, 154, 60, 20, () => hide(d));
    }
    show(d);
  }
  // ---- 전쟁 관리 (0x749 → ia-z10-ba 137×130, 0x10058de0): 선전포고 0x7b0 · 종전협정 0x74e · 항복 0/0/0x14d → 0x752
  function warManage(m) {
    const d = win('arWar', 480, 137, 130);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      const b1 = btn(d, 481, 19, 18, 97, 23, () => { if (!b1.dataset.off) { A({ a: 'wartargets' }); hide(d); } }, 0x114); b1.id = 'arWarDecl';
      const b2 = btn(d, 481, 19, 44, 97, 23, () => { if (!b2.dataset.off) A({ a: 'waragree' }); }, 0x115); b2.id = 'arWarAgree';
      const b3 = btn(d, 481, 19, 70, 97, 23, () => { if (!b3.dataset.off) UI.msgBox(M0(0x14d), ['yes', 'no'], y => { if (y) { A({ a: 'warsurrender' }); hide(d); } }); }, 0x116); b3.id = 'arWarSur';
      btn(d, 553, 38, 101, 60, 20, () => hide(d));
    }
    // FUN_10059600: 전쟁 중이면 선전포고를 끄고, 아니면 종전협정·항복을 끈다
    const set = (id, off) => { const b = el(id); b.dataset.off = off ? 1 : ''; b.style.opacity = off ? .5 : 1; };
    set('arWarDecl', m.inWar); set('arWarAgree', !m.inWar); set('arWarSur', !m.inWar); show(d);
  }
  // ---- 목록 창 (ia-z25-ba 214×184, 0x10068320 / 0x10069450): 제목, 목록, 확인·취소
  function pickList(id, title, rows, cb) {
    const d = win(id, 499, 214, 184);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      const t = text(d, 30, 23, 153, 14, ''); t.className += ' arPlT';
      const l = document.createElement('div'); l.className = 'arPl'; l.style.cssText = 'position:absolute;left:34px;top:60px;width:132px;height:88px;overflow-y:auto;color:#fff;font:12px var(--uf)'; d.appendChild(l);
      btn(d, 560, 50, 157, 47, 20, () => { if (d._sel !== undefined) { const f = d._cb, v = d._sel; hide(d); f(v); } });
      btn(d, 457, 99, 157, 60, 20, () => hide(d));
    }
    d.querySelector('.arPlT').textContent = title; d._cb = cb; d._sel = undefined;
    const l = d.querySelector('.arPl'); l.innerHTML = '';
    rows.forEach(([label, v]) => { const r = document.createElement('div'); r.textContent = label; r.style.cssText = 'height:14px;cursor:pointer'; r.onclick = () => { for (const o of l.children) o.style.background = ''; r.style.background = 'rgba(255,255,255,.25)'; d._sel = v; }; r.ondblclick = () => { d._sel = v; const f = d._cb; hide(d); f(v); }; l.appendChild(r); });
    show(d);
  }
  // ---- 선포 (0x74b → 장소 고르기 0x9cc4c, 선포 창 ia-z6-ba 215×201, 0x1006a830): 시작까지 시간, 전쟁 기간 (ia-z6-bu 로 늘이고 줄인다) → 0x74c
  const PLACE_NAME = p => p.k === 1 ? `${M0(0xd9)} ${p.n > 20 ? p.n - 20 : p.n}` : p.k === 2 ? M0(0x173 + p.n) : p.k === 3 ? M0(0x173) : '';
  function warDeclareWin(name, place) {
    const d = win('arWarDecl2', 519, 215, 201);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      text(d, 15, 23, 60, 14, M0(0x142)); const n = text(d, 80, 23, 120, 14, ''); n.id = 'arWdName';
      text(d, 15, 59, 60, 14, M0(0x119)); const pl = text(d, 80, 59, 120, 14, ''); pl.id = 'arWdPlace';
      text(d, 15, 95, 90, 14, M0(0x11a)); const s = input(d, 111, 95, 30, 14, 3); s.id = 'arWdStart'; text(d, 145, 95, 50, 14, M0(0x11b));
      text(d, 15, 122, 90, 14, M0(0x11c)); const du = text(d, 96, 142, 42, 14, ''); du.id = 'arWdDur'; du.style.textAlign = 'center';
      btn(d, 520, 75, 140, 19, 19, () => { d._dur = Math.max(1, d._dur - 1); el('arWdDur').textContent = fmt(M0(0x11d), d._dur); });
      btn(d, 520, 140, 140, 19, 19, () => { d._dur = Math.min(255, d._dur + 1); el('arWdDur').textContent = fmt(M0(0x11d), d._dur); });
      btn(d, 560, 54, 167, 47, 20, () => { A({ a: 'wardeclare', name: d._name, kind: d._place.k, place: d._place.n, start: +el('arWdStart').value | 0, dur: d._dur }); hide(d); });
      btn(d, 457, 105, 167, 60, 20, () => hide(d));
    }
    d._name = name; d._place = place; d._dur = d._dur || 1;
    el('arWdName').textContent = name; el('arWdPlace').textContent = PLACE_NAME(place); el('arWdStart').value = '24'; el('arWdDur').textContent = fmt(M0(0x11d), d._dur); show(d);
  }
  // ---- 아지트 전쟁 코드 (0x799 → bl-sb-ba 136×153, 0x10066300): 0 출입코드 / 1 점령코드. 글자판 bl-sb-bu 20×20 → 0x79a (종류, 코드)
  const KEYS = [['E', '7', '8', '9'], ['M', '4', '5', '6'], ['W', '1', '2', '3'], ['B', '0', '!', '@']];
  function codeWin(m) {
    const d = win('arCode', 646, 136, 153);
    if (!d.dataset.ok) {
      d.dataset.ok = 1;
      const t = text(d, 13, 5, 108, 13, ''); t.id = 'arCodeT';
      const v = text(d, 13, 18, 108, 13, ''); v.id = 'arCodeV';
      KEYS.forEach((row, r) => row.forEach((k, c) => btn(d, 647, 27 + 20 * c, 32 + 20 * r, 20, 20, () => { if (d._code.length < 9) { d._code += k; el('arCodeV').textContent = d._code; } }, k)));
      btn(d, 560, 13, 120, 47, 20, () => { A({ a: 'code', kind: +d.dataset.kind, code: d._code }); hide(d); });
      btn(d, 457, 60, 120, 60, 20, () => hide(d));
    }
    d.dataset.kind = m.kind; d._code = ''; el('arCodeT').textContent = M0(m.kind ? 0x1d0 : 0x1cf); el('arCodeV').textContent = ''; show(d);
  }
  function handle(m) {
    switch (m.w) {
      case 'computer': computer(); break;
      case 'selectagit': selectAgit(m); break;
      case 'agitrent': agitRent(m); break;
      case 'safe': safe(); break;
      case 'agitmanage': agitManage(); break;
      case 'warmanage': warManage(m); break;
      case 'ltmenu': ltMenu(m.kind | 0); break;
      case 'permwin': permWin(); break;
      case 'ltpwwin': pwWin('ltpw'); break;
      case 'code': codeWin(m); break;
      case 'wartargets': pickList('arWarList', M0(0x142), m.names.map(n => [n, n]), n => A({ a: 'warstart', name: n })); break;
      case 'warplaces': if (!m.places.length) warDeclareWin(m.name, { k: 0, n: 0 }); else pickList('arWarPlace', M0(0x118), m.places.map(p => [PLACE_NAME(p), p]), p => warDeclareWin(m.name, p)); break;
      case 'wardeclared': UI.msgBox(M0(0x1a3), ['ok']); break;
      case 'askagree': UI.msgBox(m.name + '\n' + M0(0x14c), ['yes', 'no'], y => A({ a: 'waranswer', yes: y ? 1 : 0 })); break;   // 0x74f
      case 'basesafe': baseSafe(); break;
      case 'basemanage': baseManage(); break;
      case 'addguard': addGuard(m); break;
      case 'repair': repair(m); break;
      case 'shoptax': shopTax(m); break;
      case 'taxrate': taxRate(m); break;
      case 'safemoney': safeMoney(m); break;
      case 'safemoneyset': safeMoney({ slot: m.slot, money1: m.money }); break;
      case 'safeitems': safeItems(m); break;
      case 'agitcomputer': UI.msgBox(M0(0x101), ['ok', 'cancel'], (y, v) => { if (y) A({ a: 'login', password: v }); }, true); break;   // 0x725 (종류 0x19)
      case 'goagit': UI.msgBox(M0(0x67), ['ok', 'cancel'], (y, v) => { const n = /^b2$/i.test(String(v).trim()) ? 0 : Math.floor(Number(v)); if (y && n >= 0 && n <= 20) A({ a: 'goagit', n }); }, true); break;   // 0x797 (종류 0x26): B2/b2 는 기지
      case 'reserves': reserves(m); break;
      case 'reservenew': reserveNew(); break;
      case 'reservemade': hide(el('arResNew')); UI.sysLine(M0(0x199)); break;
      case 'reserveinfo': reserveInfo(m); break;
      case 'reservegone': UI.sysLine(M0(0x1a8)); break;
      case 'joined': UI.sysLine(M0(0x19d)); break;
      case 'create': create(m); break;
      case 'core': coreWin(m); break;
      case 'coreadd': core.push(m.name); drawCore(); UI.sysLine(M0(0x19a)); break;
      case 'coredel': core = core.filter(n => n !== m.name); drawCore(); UI.sysLine(M0(0x19b)); break;
      case 'formed': hide(el('arCore')); hide(el('arComp') || document.createElement('div')); UI.sysLine(M0(0x19c)); break;
      case 'askcore': UI.msgBox(fmt(M0(0x157), m.army, m.commander), ['yes', 'no'], y => A({ a: 'inviteans', commander: m.commander, ok: y ? 1 : 0 })); break;
      case 'askhire': UI.msgBox(fmt(M0(0x15a), m.army, m.commander, m.pay), ['yes', 'no'], y => A({ a: 'soldierans', commander: m.commander, ok: y ? 1 : 0 })); break;
      case 'askjoin': UI.msgBox(fmt(M0(0x158), m.army, m.commander), ['yes', 'no'], y => A({ a: 'hireans', commander: m.commander, ok: y ? 1 : 0 })); break;
      case 'info': info(m); break;
      case 'members': members(m); break;
      case 'manage': manage(m.kind); break;
      case 'notice': noticeWin(m.text, m.kind); break;
      case 'noticed': UI.sysLine(M0(0x19e)); break;
      case 'badge': UI.armyName = m.name; break;
      case 'perm': perm = m.perm; drawPerm(); break;
      case 'allyask': allyAsk(); break;
      case 'allybreak': allyBreak(); break;
      case 'allybroken': UI.sysLine(M0(0x1a2)); break;
      case 'askally': UI.msgBox(fmt(M0(0x15b), m.commander, m.army, m.amount), ['yes', 'no'], y => A({ a: 'allyans', commander: m.commander, ok: y ? 1 : 0 })); break;
      case 'permdone': UI.sysLine(M0(0x1a1)); break;
      case 'pwchanged': UI.sysLine(M0(0x198)); break;
      case 'unit': el('arMemUnit').textContent = m.members.join('\n'); break;
      case 'asklt': ltWin(m); break;
      case 'ltdone': UI.sysLine(M0(0x19f)); break;
      case 'askltchange': UI.msgBox(fmt(M0(0x196), m.unit, m.from), ['yes', 'no'], y => {
        if (!y) { A({ a: 'changeltans', commander: m.commander, ok: 0 }); return; }
        const f = pw => A({ a: 'changeltans', commander: m.commander, ok: 1, password: pw }); f.cancel = () => A({ a: 'changeltans', commander: m.commander, ok: 0 }); pwWin('', f); }); break;
      case 'askcmd': UI.msgBox(fmt(M0(0x15c), m.commander, m.army), ['yes', 'no'], y => {
        if (!y) { A({ a: 'transferans', commander: m.commander, ok: 0 }); return; }
        const f = pw => A({ a: 'transferans', commander: m.commander, ok: 1, password: pw }); f.cancel = () => A({ a: 'transferans', commander: m.commander, ok: 0 }); pwWin('', f); }); break;
      case 'askunit': UI.msgBox(fmt(M0(0x159), m.unit, m.army), ['yes', 'no'], y => A({ a: 'unitans', ok: y ? 1 : 0 })); break;
    }
  }
  const fmt = (t, ...a) => { let k = 0; return t.replace(/%[sud]/g, () => String(a[k++] ?? '')); };
  return { handle, open: () => A({ a: 'info' }) };
})();
