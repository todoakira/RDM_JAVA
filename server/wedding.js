'use strict';
// 결혼 (4.4 맵 서버 CMapServerClient::*Wedding*, CMapServerServer::ProcessWeddingCeremony 0x4649e0, rmDB CWeddingReserve·CWeddingInviteList).
// 패킷 번호와 순서는 docs/wedding.md. 원작 DB 표 tblWeddingReserve1·tblWeddingInviteList1 은 save/wedding.json 하나로 둔다.
//  예약 줄 { t: 예식 시각(ms), groom, bride, off, card, fin, inv: { 초대한 이름: 축의금 } }
//  설정 (4.4 rmServer.ini [GameSetting]): WeddingTime=15.19. (예식 시각), WeddingPayment=5 (예약비)
const fs = require('fs');
const path = require('path');
const { sameIIS } = require('./iis');
const { line } = require('./events');
const ROOT = path.join(__dirname, '..');
const FILE = path.join(ROOT, 'save', 'wedding.json');
const HOURS = [15, 19], PAYMENT = 5;
const HALL = 11, HOME = 29;                                   // 결혼식장, 주택가3
const EMCEE = '+사회자';                                     // SendLoudChatByCodePacket 의 이름 (0x4950b4)
const MIN = 60000, HOUR = 60 * MIN;
const MAX_INVITE = 50;                                       // GetInviteCount 가 0x31 보다 크면 못 더한다
const bytes = s => [...String(s)].reduce((n, c) => n + (c.charCodeAt(0) > 0x7f ? 2 : 1), 0);
const fmt = (t, a) => { let i = 0; return String(t || '').replace(/%[su]/g, () => String(a[i++] ?? '')); };
const ring = p => p.inv.some(e => e && sameIIS(e, { k: 6, i: 242 }));   // 결혼반지 6/242 내구 4, 성장 바이트 0 (FindItem 0x430b70, 소지품에 있어야)

class Wedding {
  constructor(game) {
    this.game = game;
    this.res = []; try { if (fs.existsSync(FILE)) this.res = JSON.parse(fs.readFileSync(FILE, 'utf8')).res || []; } catch (e) { console.log('결혼 자료 읽기 실패', e.message); }
    this.cer = { stage: -1, sub: 0, t: 0, groom: '', bride: '', off: '' };   // 맵 11 서버의 +0x7ac0 단계, +0x7ac4 순서, +0x7ac8 시각, +0x7acc 신랑, +0x7add 신부, +0x7aee 주례
    setInterval(() => { try { this.ceremony(null); } catch (e) { console.error('[결혼]', e.message); } }, 1000).unref();   // OnTimer → ProcessWeddingCeremony(0)
  }
  save() { try { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE, JSON.stringify({ res: this.res })); } catch (e) { console.log('결혼 자료 저장 실패', e.message); } }
  msg(p, code, ...a) { this.game.story.msg(p, code, ...a); }
  sys(p, text) { p.send({ t: 'sysstr', text }); }             // SendSystemMessage
  online(name) { return name ? this.game.findOnline(name) : null; }
  exists(name) { return !!this.online(name) || fs.existsSync(this.game.saveFile(name)); }   // CUserDB::FindUser
  // 예약 (IsReserved / GetReservedWeddingTime): 끝나지 않았고 지금 이후이며 신랑·신부인 줄
  reserved(name, now = Date.now()) { return this.res.find(r => !r.fin && r.t >= now && (r.groom === name || r.bride === name)); }
  // 지금 예식 (GetCurrentWeddingTime): 지금 −2시간 < 시각 ≤ 지금 + 1시간, 끝나지 않음
  current(now = Date.now()) { return this.res.find(r => !r.fin && r.t > now - 2 * HOUR && r.t <= now + HOUR); }
  // 예약 가능한 시각 (GetAvailableWeddingTime): 내일부터 6일 동안 설정 시각, 이미 잡힌 것은 뺀다
  available(now = Date.now()) {
    const out = [], d = new Date(now);
    for (let day = 1; day <= 6; day++) for (const h of HOURS) {
      const t = new Date(d.getFullYear(), d.getMonth(), d.getDate() + day, h).getTime();
      if (!this.res.some(r => r.t === t)) out.push(t);
    }
    return out;
  }
  reset(p) { p.wd = null; }
  // NPC (EventInfo 종류 91 화동, 92 사회자, 93 예약 확인)
  npc(p, kind) {
    if (kind === 91) { if (p.spouse || !ring(p)) return; p.send({ t: 'wd', a: 'menu' }); return; }   // 0x421651~: 배우자가 없고 반지가 소지품에 있어야 0x835
    if (kind === 92) { if (p.world.mapId === HALL && p.wdRole === 3) this.ceremony(p); return; }      // 0x4216a1: 결혼식장에서 주례(역할 3)가 누르면 진행
    if (kind === 93) { const now = Date.now(); p.send({ t: 'wd', a: 'confirm', list: this.res.filter(r => !r.fin && r.t >= now).map(r => ({ t: r.t, groom: r.groom, bride: r.bride, off: r.off })) }); }   // 0x839
  }
  // 클라이언트 → 서버
  handle(p, m) {
    const a = m.a, name = String(m.name ?? '').slice(0, 16);
    if (a === 'menu') return this.menu(p, m.v | 0);
    if (a === 'groom') return this.groom(p, name);
    if (a === 'bride') return this.bride(p, name);
    if (a === 'spouse') return this.spouseAnswer(p, !!m.yes, m.from === undefined ? null : String(m.from).slice(0, 16));
    if (a === 'off') return this.officiator(p, name);
    if (a === 'offans') return this.officiatorAnswer(p, !!m.yes, String(m.from ?? '').slice(0, 16));
    if (a === 'pay') return this.payment(p, !!m.yes);
    if (a === 'reserve') return this.reserve(p, Number(m.time));
    if (a === 'invite') return this.editInvite(p, m.op | 0, name);
    if (a === 'mail') return this.inviteMail(p, String(m.text ?? ''));
    if (a === 'gift') return this.gift(p, Math.max(0, Math.floor(Number(m.n) || 0)));
    if (a === 'state') return this.stateAnswer(p, !!m.yes);
    if (a === 'love') return this.love(p);
  }
  // 0x836 ProcessSelectWeddingMenu: 0 예약, 1 청첩장
  menu(p, v) {
    if (p.spouse || v < 0 || v > 1) return;
    if (v === 0) {
      if (this.reserved(p.name)) return this.msg(p, 0x1ef);
      if (!this.available().length) return this.msg(p, 0x1f0);
      p.wd = { groom: '', bride: '', off: '' }; p.send({ t: 'wd', a: 'askGroom' }); return;   // 0x83f
    }
    if (!this.reserved(p.name)) return this.msg(p, 0x1f1);
    this.openInvitation(p);
  }
  // 0x840 신랑 이름 (ProcessResultWeddingGroom 0x440380)
  groom(p, name) {
    if (!p.wd) return;
    if (!name) { this.reset(p); return this.msg(p, 0x1f6); }
    if (name !== p.name && !this.online(name)) { this.reset(p); return this.msg(p, 0x1f3, name); }
    p.wd.groom = name; p.send({ t: 'wd', a: 'askBride' });     // 0x849
  }
  // 0x84a 신부 이름 (ProcessResultWeddingBride 0x440460)
  bride(p, name) {
    if (!p.wd || !p.wd.groom) return;
    if (!name) { this.reset(p); return this.msg(p, 0x1f6); }
    const w = p.wd;
    if ((w.groom !== p.name && name !== p.name) || name === w.groom) { this.msg(p, 0x1f7); p.wd = { groom: '', bride: '', off: '' }; p.send({ t: 'wd', a: 'askGroom' }); return; }
    w.bride = name;
    const other = name === p.name ? w.groom : name, flag = name === p.name ? 0 : 1;   // 내가 신부면 신랑에게 '신랑이 되어', 아니면 신부에게 '신부가 되어'
    const q = this.online(other);
    if (!q) { this.reset(p); return this.msg(p, 0x1f3, other); }
    if (!ring(q)) { this.reset(p); return this.msg(p, 0x1fd); }
    w.asked = other; q.wdAsk = { from: p.name, kind: 'spouse' };
    q.send({ t: 'wd', a: 'spouseReq', flag, name: p.name });   // 0x841
  }
  // 0x842 배우자 대답: 물어본 사람이 보낸다 (길이 0x12 = 대답 + 요청한 사람 이름)
  spouseAnswer(p, yes, from) {
    const ask = p.wdAsk; if (!ask || ask.kind !== 'spouse' || (from !== null && from !== ask.from)) return;
    p.wdAsk = null;
    const q = this.online(ask.from); if (!q || !q.wd || q.wd.asked !== p.name) return;
    q.wd.asked = '';
    if (!yes) { this.reset(q); return this.msg(q, 0x1f2, p.name); }
    q.send({ t: 'wd', a: 'askOff' });                           // 0x843
  }
  // 0x844 주례 이름 (ProcessResultWeddingOfficiator 0x4406c0)
  officiator(p, name) {
    const w = p.wd; if (!w || !w.bride) return;
    if (!name) { this.reset(p); return this.msg(p, 0x1f6); }
    if (name === w.groom || name === w.bride) { this.msg(p, 0x1f8); p.send({ t: 'wd', a: 'askOff' }); return; }
    const q = this.online(name);
    if (!q) { this.reset(p); return this.msg(p, 0x1f3, name); }
    w.off = name; w.asked = name; q.wdAsk = { from: p.name, kind: 'off' };
    q.send({ t: 'wd', a: 'offReq', name: p.name });            // 0x845
  }
  // 0x846 주례 대답
  officiatorAnswer(p, yes, from) {
    const ask = p.wdAsk; if (!ask || ask.kind !== 'off' || from !== ask.from) return;
    p.wdAsk = null;
    const q = this.online(ask.from); if (!q || !q.wd || q.wd.asked !== p.name) return;
    q.wd.asked = '';
    if (!yes) { this.reset(q); return this.msg(q, 0x1f2, p.name); }
    q.send({ t: 'wd', a: 'pay', n: PAYMENT });                  // 0x847
  }
  // 0x848 예약비 대답 → 예약 창 0x837
  payment(p, yes) {
    const w = p.wd; if (!w || !w.off) return;
    if (!yes) { this.reset(p); return this.msg(p, 0x1f6); }
    const times = this.available().slice(0, 56);
    if (!times.length) { this.reset(p); return this.msg(p, 0x1f0); }
    w.paid = 1; p.send({ t: 'wd', a: 'reserveWin', groom: w.groom, bride: w.bride, off: w.off, times });
  }
  // 0x838 예약 (ProcessReserveWedding 0x440eb0)
  reserve(p, t) {
    const w = p.wd; if (!w || !w.paid || !w.groom || !w.bride || !w.off || !Number.isFinite(t)) return;
    if (p.money < PAYMENT) { this.reset(p); return this.msg(p, 0x200); }
    if (this.res.some(r => r.t === t)) { this.reset(p); return this.msg(p, 0x1f0); }   // InsertWeddingTime 실패 (같은 시각)
    this.res.push({ t, groom: w.groom, bride: w.bride, off: w.off, card: '', fin: 0, inv: {} }); this.save();
    p.money -= PAYMENT; this.game.sendInv(p); this.game.save(p);
    this.reset(p); this.msg(p, 0x1f4); this.openInvitation(p);
  }
  // 0x83b 청첩장 창: 초대한 이름들과 인사말
  openInvitation(p) {
    const r = this.reserved(p.name); if (!r) return;
    p.send({ t: 'wd', a: 'invitation', names: Object.keys(r.inv).sort(), card: r.card || '' });
  }
  // 0x83c 초대 목록 고치기 (ProcessEditWeddingInviteList 0x441490): op 0 지우기, 1 더하기
  editInvite(p, op, name) {
    const r = this.reserved(p.name); if (!r) return;
    if (op === 0) { if (name in r.inv) { delete r.inv[name]; this.save(); p.send({ t: 'wd', a: 'invited', op, name }); } return; }
    if (op !== 1) return;
    if (!name || /[ \t]/.test(name) || !this.exists(name)) return this.msg(p, 0x1fc);
    if (name in r.inv) return this.msg(p, 0x201);
    if (name === r.groom || name === r.bride) return this.msg(p, 0x1ff);
    if (Object.keys(r.inv).length >= MAX_INVITE) return this.sys(p, '최대 50 명까지 초대하실 수 있습니다.');
    r.inv[name] = 0; this.save(); p.send({ t: 'wd', a: 'invited', op, name });   // 0x83d
  }
  // 0x83e 청첩장 보내기 (ProcessSendWeddingInviteMail 0x441750 → RMS_SENDWEDDINGINVITEMAIL)
  //  RemainSendCount: 4.4·4.503 DB 의 이 칸은 기본값이 없고 줄이는 SP 도 없다(값이 정해지지 않는다). 여기서는 횟수를 세지 않는다
  inviteMail(p, text) {
    const r = this.reserved(p.name); if (!r) return;
    let card = ''; for (const ch of text.replace(/\r/g, '')) { if (bytes(card + ch) > 1000) break; card += ch; }
    r.card = card; this.save();
    const names = Object.keys(r.inv).sort(); if (!names.length) return;
    const d = new Date(r.t), two = n => String(n).padStart(2, '0');
    const body = '두 시내가 합쳐 큰 강 이루듯 두 마음이 한 마음되어 \n함께 손잡고 서 있습니다. 순수하라던"그 언제까지나\n잊지 않도록 한길되어 흐르는 강에 한번 더 부어 주십\n시오. \n\n'
      + '          ' + card.replace(/\n/g, '\n          ') + '\n'
      + ` 일 시 : ${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}\n 장 소 : 주택가 3 예식장`;
    for (const n of names) this.game.mail.deliver(n, r.groom + ',' + r.bride, '청첩장', body, []);
    this.msg(p, 0x1f5);
    for (const n of names) { const q = this.online(n); if (q) this.msg(q, 0x5d, p.name); }   // SendMessagePacketIfOnline 0x5d
  }
  // 결혼식장에 들어올 수 있나 (CanEnterWeddingMap 0x441200): 운영자는 언제나
  canEnter(p) {
    if (p.gm) return true;
    const r = this.current(); if (!r) { this.msg(p, 0x1f9); return false; }
    if (r.groom === p.name || r.bride === p.name || r.off === p.name || p.name in r.inv) return true;
    this.msg(p, 0x1fa); return false;
  }
  // 맵 11 에 들어올 때 자리 (SendChangeMapPacket 0x4248e0~): 신랑 (14,7) 자리 0, 신부 (14,7) 자리 1, 주례 (2,18) (마지막 단계면 (7,20)), 운영자는 주례 역할이지만 자리는 그대로
  enterPos(p, x, y) {
    const r = this.current(); if (!r) return null;
    if (p.gm) p.wdRole = 3;
    else if (r.groom === p.name) p.wdRole = 1;
    else if (r.bride === p.name) p.wdRole = 2;
    else if (r.off === p.name) p.wdRole = 3;
    else { p.wdRole = 0; if (p.name in r.inv && !r.inv[p.name]) setImmediate(() => p.send({ t: 'wd', a: 'askGift' })); }   // 축의금을 아직 안 낸 손님 0x867
    if (p.gm) return null;
    if (p.wdRole === 1) return { x: 14, y: 7, z: 0 };
    if (p.wdRole === 2) return { x: 14, y: 7, z: 1 };
    if (p.wdRole === 3) return this.cer.stage === 70 ? { x: 7, y: 20, z: 0 } : { x: 2, y: 18, z: 0 };
    return null;
  }
  // 0x868 축의금 (ProcessResultWeddingGift 0x4412d0): 결혼식장에서 초대받은 사람만, 돈이 모자라면 아무 일 없음
  gift(p, n) {
    if (p.world.mapId !== HALL) return;
    const r = this.current(); if (!r || !(p.name in r.inv)) return;
    if (p.money < n) return;
    p.money -= n; this.game.sendInv(p); this.game.save(p);
    r.inv[p.name] = n; this.save();
    this.msg(p, 0x1fb, n);
  }
  // 0x86a 진행 대답 (ProcessResultWeddingState 0x441410 → SetWeddingState 0x465670): 신랑·신부가 결혼식장에 있어야 다음 단계
  stateAnswer(p, yes) {
    if (!yes || p.wdRole !== 3 || p.world.mapId !== HALL) return;
    const w = p.world, c = this.cer;
    const on = n => [...w.players.values()].find(q => q.name === n);
    if (!on(c.groom) || !on(c.bride)) return this.msg(p, 0x1fe);
    c.sub = 0; c.stage += 10;
  }
  hall() { return this.game.world(HALL); }
  loud(code, ...a) { const w = this.hall(); if (w) w.broadcast({ t: 'chat', id: 0, name: EMCEE, text: fmt(line(code), a), kind: 'shout' }); }   // SendLoudChatByCodePacket: 0/7 글, 맵 전체
  bgm(on) { const w = this.hall(); if (w) w.broadcast({ t: 'wd', a: 'bgm', on: on ? 1 : 0 }); }   // SendAllSetBackgroundMusic 0x86d
  wave(id) { const w = this.hall(); if (w) w.broadcast({ t: 'wave', id }); }                   // AllPlayWave
  find(name) { const w = this.hall(); return w ? [...w.players.values()].find(q => q.name === name) : null; }
  // ProcessWeddingCeremony (0x4649e0): OnTimer 는 q 없이, 주례가 사회자를 누르면 q 와 함께 부른다
  ceremony(q, now = Date.now()) {
    const c = this.cer, w = this.hall(); if (!w) return;
    if (c.stage === -1) {
      const r = this.current(now); if (!r) return;
      Object.assign(c, { stage: 0, sub: 0, t: r.t, groom: r.groom, bride: r.bride, off: r.off }); return;
    }
    const sec = Math.trunc((now - c.t) / 1000), min = Math.trunc(sec / 60);
    const ask = () => { if (q) q.send({ t: 'wd', a: 'askState', stage: c.stage + 10 }); };   // 0x869: 다음 단계 값 한 바이트
    const step = (...f) => { if (c.sub < f.length) { f[c.sub](); c.sub++; } else ask(); };
    const off = () => this.find(c.off);
    switch (c.stage) {
      case 0: if (min > -16) ask(); break;
      case 10:
        if (c.sub < 3) { [() => this.loud(0x2c1), () => this.loud(0x2c2, c.groom, c.bride), () => this.loud(0x2c3)][c.sub](); c.sub++; }
        else if (min > -1) ask();
        break;
      case 20: step(() => this.loud(0x2c4), () => this.loud(0x2c5), () => this.loud(0x2c6, c.groom, c.bride), () => this.loud(0x2c7), () => this.loud(0x2c8)); break;
      case 30: step(() => { this.bgm(0); this.wave(0x12b); this.loud(0x2c9); const o = off(); if (o) { this.msg(o, 0x1e6); this.msg(o, 0x1e7, c.off); } }); break;
      case 40: step(() => { this.bgm(0); this.wave(0x12c); this.loud(0x2ca); const o = off(); if (o) { this.msg(o, 0x1e8); this.msg(o, 0x1e9, c.off); } }); break;
      case 50: step(() => { this.bgm(1); this.loud(0x2cb); const o = off(); if (o) { this.msg(o, 0x1ea); this.msg(o, 0x1e7, c.off); } }); break;
      case 60: step(() => { this.bgm(0); this.loud(0x2cd, c.off); }, () => this.loud(0x2ce), () => this.loud(0x2cf), () => { this.wave(0x12e); this.loud(0x2d0); }, () => this.marry()); break;
      case 70: { const f = [() => { this.bgm(1); this.loud(0x2d1, c.groom, c.bride); }, () => this.loud(0x2d2), () => this.loud(0x2d3), () => this.loud(0x2d4), () => this.bless(now)]; if (c.sub < f.length) { f[c.sub](); c.sub++; } break; }   // 마지막 단계는 묻지 않는다
    }
    if (min > 0x77) {                                           // 2시간이 지나면 끝: FinishFlag, 모두 주택가3 (82,93) 으로 (MoveAllUser)
      const r = this.res.find(x => x.t === c.t); if (r) { r.fin = 1; this.save(); }
      Object.assign(c, { stage: -1, sub: 0, t: 0 });
      for (const p of [...w.players.values()]) this.game.gotoMap(p, HOME, 82, 93);
    }
  }
  // 60 단계 4: 배우자를 정하고 (결혼식장에 있는 사람만, SetWeddingSpouse) 신랑에게 축의금 편지 (SendWeddingGiftMoneyMail, RMS_SENDWEDDINGGIFTMAIL 다섯씩)
  marry() {
    const c = this.cer, g = this.find(c.groom), b = this.find(c.bride);
    if (g) { g.spouse = c.bride; this.game.save(g); }
    if (b) { b.spouse = c.groom; this.game.save(b); }
    const r = this.res.find(x => x.t === c.t);
    const gifts = r ? Object.entries(r.inv).filter(([, n]) => n && n !== -1) : [];
    for (let i = 0; i < gifts.length; i += 5) {
      const part = gifts.slice(i, i + 5);
      const text = '안녕하세요.\n두분의 결혼을 진심으로 축하드리며,\n희망찬 미래가 있길 기원합니다.\n\n' + part.map(([n, v]) => `${n} 님께서 축의금 ${v} 원을 부조하였습니다.\n`).join('') + '\n검은 머리 파뿌리 될때까지 행복하게 사세요.\n\n감사합니다.';
      this.game.mail.deliver(c.groom, '예식장', '두분의 결혼을 축하드립니다.', text, part.map(([, v]) => ({ k: 5, i: 0, n: v })));
    }
    if (g) this.msg(g, 0x1ec);
    if (b) this.msg(b, 0x1ec);
  }
  // 70 단계 4: 결혼식장 모두에게 축복 (효과 0x2a·8·0x19·0x35 3600초), 주례는 (7,20) 으로
  bless(now) {
    const w = this.hall(), c = this.cer;
    for (const p of [...w.players.values()]) {
      this.msg(p, 0x1ed);
      p.fx ||= {}; for (const e of [0x2a, 8, 0x19, 0x35]) p.fx[e] = now + 3600 * 1000;   // DoSkillEffect(e, 0xe10)
      this.game.recalc(p, false); this.game.sendStat(p); w.sendFx(p);
      this.msg(p, 0x1ee);
      if (p.name === c.off) this.game.gotoMap(p, HALL, 7, 20);
    }
  }
  // 0x86c `사랑해 (ProcessRequestLoveByMarried 0x441930): 배우자가 같은 맵 3칸 안이면 (죽었으면 살리고) 하트 0x6b, 아니면 WarpToSpouse(0x27a, Zeus 클라이언트는 받지 않는다)
  love(p) {
    if (!p.spouse) return;
    const s = [...p.world.players.values()].find(q => q.name === p.spouse); if (!s) return;
    const d = Math.max(Math.abs(p.x - s.x), Math.abs(p.y - s.y)), half = p.z !== s.z && ((p.z === 0 && s.x > p.x && s.y > p.y) || (s.z === 0 && p.x > s.x && p.y > s.y)) ? 1 : 0;
    if (d + half > 3) return;
    if (s.dead) { s.revive = { from: p.name, hp: s.maxHp }; p.world.reviveAnswer(s, true); }   // ProcessResponseRevival(1), 체력은 배우자의 최대 체력 (+0x4538)
    p.world.near(p, { t: 'cast', id: p.id, bul: 0x6b, tid: p.id });   // SendRectHitInfo 총알 0x6b
  }
}
module.exports = { Wedding, HALL };
