'use strict';
// 운영자 명령 (원작 클라이언트 대화창 FUN_10076480: '`' 로 시작하는 줄 → 패킷 0x3f8, 0x44c~0x470 → svMapServer CMapServerClient::Process*).
//  권한은 사람마다 비트 (+0x4168). 원작은 DB 에서 받는다. 여기서는 save/gm.json 의 ops { 이름: 비트 } 로 둔다.
//   1 문 열기·닫기, 워프 금지 / 2 사람 옮기기 / 4 아이템 없애기 / 8 공격 / 0x20 몹 / 0x40 운영 게시판 / 0x80 벙어리·캐릭터 제한
//   0x200 용병군 / 0x400 PK 제재 / 0x800 운영 상점 / 0x1000 근처로 가기 / 0x2000 살아남기 / 0x8000 은신
//   0x10000 모두 벙어리(+ 자신은 말할 수 있다) / 0x20000 모두 기술 / 0x40000 모두 정지(+ 자신은 움직일 수 있다)
//  원작 함수: ProcessOperatorInvisible 0x40e8a0, ProcessCloseMap, ProcessPreserveItem 0x41ba30, ProcessMobRegen 0x41bcb0, ProcessChangeMoveSkillMode 0x41bd90,
//   ProcessChangeChatMode 0x41be60, ProcessChangeSkillMode 0x41bf30, ProcessChangeMoveMode 0x41c000, ProcessManageDumbUser 0x41c290, ProcessManageUserSanction 0x41c990,
//   ProcessManageOPArmy 0x41cd20, ProcessManageSurvivalEvent 0x41d090, ProcessOpenOPShop 0x41da80 (상점 1000 + n), ProcessWarpToUser 0x41dac0 (기록 종류는 각 함수의 InsertLog 값)
//  명령 기록 (CGMCommandLog::InsertLog) 은 save/gm.json 의 log 에 남긴다.
const fs = require('fs'), path = require('path');
const { hospitalMap } = require('./spaceship');

const W = (...a) => new Set(a);
const ON = W('켜기', 'on'), OFF = W('끄기', 'off');
const DAY = 86400000;
const FAR = 8.64e15;   // 끝을 정하지 않은 효과 (DoSkillEffect 만, 지우기 전까지)

class GM {
  constructor(game, root) {
    this.game = game; this.file = path.join(root, 'save', 'gm.json');
    try { this.db = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch (e) { this.db = {}; }
    for (const k of ['ops', 'dumb', 'sanction', 'opArmy', 'survival']) this.db[k] ||= {};
    this.db.log ||= [];
  }
  save() { try { fs.mkdirSync(path.dirname(this.file), { recursive: true }); fs.writeFileSync(this.file, JSON.stringify(this.db)); } catch (e) { console.log('운영 저장 실패', e.message); } }
  flags(p) { return (this.db.ops[p.name] | 0) >>> 0; }
  log(p, target, kind, a = -1, b = -1, c = -1) { this.db.log.push([Date.now(), p.name, target, kind, a, b, c]); if (this.db.log.length > 5000) this.db.log.splice(0, 1000); this.save(); }
  msg(p, code, ...args) { this.game.story.msg(p, code, ...args); }
  // 원작 클라이언트가 0x66·0x6a·0xd0 의 시각을 CTime::Format("%Y/%m/%d %H:%M") 으로 적는다 (0x10025525)
  when(t) { const d = new Date(t), z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}/${z(d.getMonth() + 1)}/${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`; }
  exists(name) { return !!this.game.findOnline(name) || fs.existsSync(this.game.saveFile(name)); }
  // 접속하지 않은 사람은 저장 파일을 고친다 (CUserDB)
  editSaved(name, fn) {
    const q = this.game.findOnline(name); if (q) { fn(q); this.game.save(q); return true; }
    const f = this.game.saveFile(name); if (!fs.existsSync(f)) return false;
    try { const d = JSON.parse(fs.readFileSync(f, 'utf8')); fn(d); fs.writeFileSync(f, JSON.stringify(d)); return true; } catch (e) { return false; }
  }

  // ---- 들어올 때 (ProcessRegisterUser 0x4239a1~, 0x424985~)
  onEnter(p) {
    p.op = this.flags(p);
    const dd = this.db.dumb[p.name]; if (dd) { if (dd > Date.now()) p.dumb = 1; else { delete this.db.dumb[p.name]; this.save(); } }
    const w = p.world; if (w.moveOff && !(p.op & 0x40000)) p.send({ t: 'movemode', on: 0 });
    const now = Date.now(); p.fx ||= {};
    if (this.db.opArmy[p.name]) p.fx[28] = FAR; else delete p.fx[28];                       // UpdateOPArmyState: +0x4026 의 0x1000 (효과 28)
    if (this.db.survival[p.name] && this.db.survival[p.name].on) p.fx[29] = FAR; else delete p.fx[29];   // UpdateSurvivalEventState: 0x2000 (효과 29)
    if (p.fx[28] || p.fx[29]) w.sendFx(p);
    void now;
  }
  // 닫힌 맵 (+0x3544 = 0): 허락받은 사람(AddAllowedUser)이나 권한 1 이 아니면 0x1c 와 함께 다른 곳으로 (0x4239e6~0x423ab4)
  redirect(p, w) {
    if (!w.closed || (p.op & 1) || (w.allowed && w.allowed.has(p.name))) return null;
    this.msg(p, 0x1c);
    const m = w.mapId;
    if (m === 0x2b) return [0x2b, 4, 13]; if (m === 0x2c) return [0x2b, 15, 12]; if (m === 0x2d) return [0x2b, 25, 10]; if (m === 0x2e) return [0x1d, 122, 88];
    return [hospitalMap(p, m), 8, 14];
  }
  // 대화 (ProcessChat 0x441070): 벙어리면 0x6b, 맵이 말 못하는 상태(+0x3554 = 0)면 권한 0x10000 이 아닐 때 그냥 버린다
  canChat(p) {
    if (p.dumb) { if ((this.db.dumb[p.name] || 0) > Date.now()) { this.msg(p, 0x6b, p.name); return false; } p.dumb = 0; }
    return !(p.world.chatOff && !(p.op & 0x10000));
  }
  canSkill(p) { return !(p.world.skillOff && !(p.op & 0x20000)); }   // UseSkill 0x45e469
  // 살아남기: 효과 29 동안 1분마다 시간을 더한다 (OnTimer 0x43e34f~), 죽으면 끝 (ProcessDead 0x43ab74)
  tick(p, ms) {
    if (!(p.fx && p.fx[29])) return;
    const s = this.db.survival[p.name]; if (!s || !s.on) return;
    p.survAcc = (p.survAcc || 0) + ms; if (p.survAcc >= 60000) { s.ms = (s.ms || 0) + p.survAcc; p.survAcc = 0; this.save(); }
  }
  dead(p) {
    const s = this.db.survival[p.name]; if (!s || !s.on) return;
    s.ms = (s.ms || 0) + (p.survAcc || 0); p.survAcc = 0; s.on = 0; this.save();
    if (p.fx) { delete p.fx[29]; p.world.sendFx(p); }
  }
  sanctioned(name) { const t = this.db.sanction[name]; return t && t > Date.now() ? t : 0; }

  // ---- '`' 명령 (FUN_10076480). 처리했으면 true
  command(p, text) {
    if (text[0] !== '`') return false;
    const a = text.slice(1).trim().split(/\s+/), c = a[0] || '', x = a[1] || '';
    const f = this.flags(p); p.op = f;
    const w = p.world, G = this.game;
    const is = (s, ...k) => k.includes(s);
    if (is(c, '문', 'gate')) {   // 0x44c CloseMap (권한 1): 열기 1, 닫기 0
      if (!(f & 1)) return true; const v = is(x, '열기', 'open', 'on') ? 1 : is(x, '닫기', 'close', 'off') ? 0 : -1; if (v < 0) return true;
      w.closed = !v; this.log(p, '', 1, v); return true;
    }
    if (is(c, '은신', 'hide')) {   // 0x3f8 (권한 0x8000): 효과 26
      if (!(f & 0x8000)) return true; const v = is(x, '시작', 'start', 'on') ? 1 : is(x, '끝', 'end', 'off') ? 0 : -1; if (v < 0) return true;
      p.fx ||= {}; if (v) { p.fx[26] = FAR; w.sendFx(p); } else w.fxOff(p, 26);
      this.log(p, p.name, 0x13, v); return true;
    }
    if (is(c, '이동', 'move')) {
      if (is(x, '여기로', 'here')) {   // 0x370 → 0x44e: 이 사람을 내 자리로 (권한 2)
        const name = a[2]; if (!(f & 2) || !name) return true; this.moveUser(p, name, w.mapId, p.x, p.y); return true;
      }
      if (is(x, '근처로', 'nearby')) { const name = a[2]; if (name) this.warpToUser(p, name); return true; }   // 0x462
      const name = a[4]; if (!(f & 2) || !name) return true;   // 이동 맵 x y 이름 (0x44e)
      this.moveUser(p, name, Number(a[1]) | 0, Number(a[2]) | 0, Number(a[3]) | 0); return true;
    }
    if (is(c, '아이템', 'item')) {   // 0x450 (권한 4): 없애기 0 → 땅의 아이템을 치운다, 안없애기 1 → 남긴다 (+0xa4 = 값==0)
      if (!(f & 4)) return true; const v = is(x, '없애기', 'clean', 'off') ? 0 : is(x, '안없애기', 'pile', 'on') ? 1 : -1; if (v < 0) return true;
      w.keepItems = !!v; this.log(p, '', 4, v ? 0 : 1); return true;
    }
    if (is(c, '공격', 'attack')) {   // 0x452 (권한 8): 못하게 0, 하게 1, 결투장 2 → 맵 PK 상태 (+0x35d0)
      if (!(f & 8)) return true; const v = is(x, '못하게', 'off') ? 0 : is(x, '하게', 'on') ? 1 : is(x, '결투장', 'semi') ? 2 : -1; if (v < 0) return true;
      w.pkMode = v; this.log(p, '', 5, v); return true;
    }
    if (is(c, '몹', 'mob')) {   // 0x456 (권한 0x20): SetMopRegen
      if (!(f & 0x20)) return true; const v = is(x, '나오기', 'regen', 'on') ? 1 : is(x, '안나오기', 'noregen', 'off') ? 0 : -1; if (v < 0) return true;
      w.setRegen(!!v); this.log(p, '', 7, v); return true;
    }
    if (is(c, '게시판', 'bulletin')) {   // 0x458 (권한 0x40): 게시판 999
      if (!(f & 0x40) || !is(x, '운영', 'op')) return true; G.board.open(p, 999); this.log(p, '', 8); return true;
    }
    if (is(c, '벙어리', 'dumb')) return this.listCmd(p, f & 0x80, x, a, 'dumb'), true;           // 0x45a
    if (is(c, '용병군', 'oparmy')) return this.listCmd(p, f & 0x200, x, a, 'opArmy'), true;     // 0x45c
    if (is(c, '살해제제', 'depk')) return this.listCmd(p, f & 0x400, x, a, 'pk'), true;         // 0x45e
    if (is(c, '캐릭터제한', 'charlimit')) return this.listCmd(p, f & 0x80, x, a, 'sanction'), true;   // 0x470
    if (is(c, '살아남기', 'survival')) return this.listCmd(p, f & 0x2000, x, a, 'survival'), true;   // 0x466
    if (is(c, '상점', 'shop')) {   // 0x460 (권한 0x800): 운영 무기 1, 방어구 2, 장신구 3, 회복제 4, 특수 5 → 상점 1000+n
      if (!(f & 0x800) || !is(x, '운영', 'op')) return true;
      const k = a[2], n = is(k, '무기', 'weapon') ? 1 : is(k, '방어구', 'protector') ? 2 : is(k, '장신구', 'accessory') ? 3 : is(k, '회복제', 'medicine') ? 4 : is(k, '특수', 'special') ? 5 : 0;
      if (n && G.shops[1000 + n]) G.openShop(p, 1000 + n, { id: -1, name: '' }); return true;
    }
    if (is(c, '워프', 'warp')) {   // 0x468 (권한 1): 금지 → 이동 기술 못 씀 (+0x3548 = 0), 해제 → 씀
      if (!(f & 1)) return true; const v = is(x, '금지', 'disabled', 'off') ? 1 : is(x, '해제', 'enabled', 'on') ? 0 : -1; if (v < 0) return true;
      w.moveSkillOff = !!v; this.log(p, '', 2, v ? 0 : 1); return true;
    }
    if (is(c, '모두', 'all')) {
      if (is(x, '벙어리', 'dumb')) {   // 0x46a (권한 0x10000): 만들기 0 (말 못함), 해제 1
        if (!(f & 0x10000)) return true; const y = a[2], v = is(y, '만들기', 'make', 'on') ? 0 : is(y, '해제', 'release', 'off') ? 1 : -1; if (v < 0) return true;
        w.chatOff = !v; this.log(p, '', 0x14, v); return true;
      }
      if (is(x, '기술', 'skill')) {   // 0x46c (권한 0x20000): 금지 0, 사용 1
        if (!(f & 0x20000)) return true; const y = a[2], v = is(y, '금지', 'disabled', 'off') ? 0 : is(y, '사용', 'enabled', 'on') ? 1 : -1; if (v < 0) return true;
        w.skillOff = !v; this.log(p, '', 0x15, v); return true;
      }
      if (is(x, '정지', 'stop')) {   // 0x46e (권한 0x40000): 정지 0, 정지 해제 1 → SetMoveMode: 권한 없는 사람에게 0x46f
        if (!(f & 0x40000)) return true; const v = is(a[2], '해제', 'disabled', 'on') ? 1 : 0;
        w.moveOff = !v; for (const q of w.players.values()) if (!((q.op | 0) & 0x40000)) q.send({ t: 'movemode', on: v });
        this.log(p, '', 0x16, v); return true;
      }
      return true;
    }
    return false;
  }
  // 0x44e MoveUser: 허락 명단에 넣고 그 사람을 그 맵·칸으로
  moveUser(p, name, map, x, y) {
    const q = this.game.findOnline(name); this.log(p, name, 3, map, x, y);
    const w = this.game.world(map); if (!w) return;
    (w.allowed ||= new Set()).add(name);
    if (q) this.game.gotoMap(q, map, x, y);
  }
  // 0x462 WarpToUser (권한 0x1000): 그 사람의 자리로. 접속하지 않았으면 0x11
  warpToUser(p, name) {
    if (!(this.flags(p) & 0x1000)) return;
    const q = this.game.findOnline(name); if (!q) { this.msg(p, 0x11, name); return; }
    this.log(p, name, 0x11, q.world.mapId, q.x, q.y);
    this.game.gotoMap(p, q.world.mapId, q.x, q.y);
  }
  // 만들기 / 해제 / 조회 (0x45a, 0x45c, 0x45e, 0x466, 0x470). 원작 클라이언트 꼴: "`벙어리 만들기 날수 이름", "`살해제제 만들기 분 이름", "`벙어리 해제 이름", "`벙어리 조회 이름"
  listCmd(p, ok, x, a, kind) {
    if (!ok) return;
    const op = ['만들기', 'make', 'on'].includes(x) ? 'make' : ['해제', 'release', 'off'].includes(x) ? 'release' : ['조회', 'list', 'show'].includes(x) ? 'list' : ''; if (!op) return;
    const num = op === 'make' && (kind === 'dumb' || kind === 'sanction' || kind === 'pk') ? Number(a[2]) | 0 : 0;
    const name = op === 'make' && num ? a[3] : a[2];
    const now = Date.now(), db = this.db;
    if (kind === 'dumb') {   // ManageDumbUser: 0x6a(이름, 끝), 0x65 이미, 0x68 해제, 0x67/0x69 아님
      if (!name) return;
      if (op === 'make') { if (!(num > 0)) return; if ((db.dumb[name] || 0) > now) { this.msg(p, 0x65, name); return; } db.dumb[name] = now + num * DAY; const q = this.game.findOnline(name); if (q) q.dumb = 1; this.msg(p, 0x6a, name, this.when(db.dumb[name])); this.log(p, name, 9, 0, num); }
      else if (op === 'release') { if (!db.dumb[name]) { this.msg(p, 0x67, name); return; } delete db.dumb[name]; const q = this.game.findOnline(name); if (q) q.dumb = 0; this.msg(p, 0x68, name); this.log(p, name, 9, 1); }
      else { if (!((db.dumb[name] || 0) > now)) { this.msg(p, 0x69, name); return; } this.msg(p, 0x6a, name, this.when(db.dumb[name])); this.log(p, name, 9, 2); }
      this.save(); return;
    }
    if (kind === 'sanction') {   // ManageUserSanction: 0xd0(이름, 끝) / 0xd1
      if (!name) return;
      if (op === 'make') { if (!(num > 0)) return; db.sanction[name] = now + num * DAY; this.msg(p, 0xd0, name, this.when(db.sanction[name])); this.log(p, name, 10, 1, num); }
      else if (op === 'release') { delete db.sanction[name]; this.msg(p, 0xd1, name); this.log(p, name, 10, 0); }
      else { if (this.sanctioned(name)) this.msg(p, 0xd0, name, this.when(db.sanction[name])); else this.msg(p, 0xd1, name); this.log(p, name, 10, 2); }
      this.save(); return;
    }
    // 아래는 사람이 있어야 한다 (FindUser). 조회에서 이름이 없으면 명단을 다섯씩 (SendMessageStringPacket)
    if (op === 'list' && !name && (kind === 'opArmy' || kind === 'pk' || kind === 'survival')) { this.sendList(p, kind); return; }
    if (!name) return;
    if (!this.exists(name)) { if (kind === 'survival') this.msg(p, 0x39, name); return; }
    if (kind === 'opArmy') {   // ManageOPArmy: 0x80 이미, 0x81 됨, 0x83 탈퇴, 0x82 아님. 효과 28
      this.log(p, name, 0xb, op === 'make' ? 0 : op === 'release' ? 1 : 2);
      const set = v => { if (v) db.opArmy[name] = 1; else delete db.opArmy[name]; this.save(); const q = this.game.findOnline(name); if (q) { q.fx ||= {}; if (v) q.fx[28] = FAR; else delete q.fx[28]; q.world.sendFx(q); } };
      if (op === 'make') { if (db.opArmy[name]) this.msg(p, 0x80, name); else { set(1); this.msg(p, 0x81, name); } }
      else if (op === 'release') { if (db.opArmy[name]) { set(0); this.msg(p, 0x83, name); } else this.msg(p, 0x82, name); }
      else this.msg(p, db.opArmy[name] ? 0x80 : 0x82, name);
      return;
    }
    if (kind === 'pk') {   // ManageOPPKTimer: 분 × 60000 을 PK 벌칙 시간(+0x4214)으로. 0x85 됨, 0x87 해제, 0x84(이름, 남은 분) / 0x86
      const K = this.game.pk;
      if (op === 'make') { if (!(num >= 0)) return; this.editSaved(name, d => { d.pkPen = num * 60000; if (d.world) K.send(d); }); this.msg(p, 0x85, name); this.log(p, name, 0xc, 0, num); }
      else if (op === 'release') { this.editSaved(name, d => { d.pkPen = 0; if (d.world) K.send(d); }); this.msg(p, 0x87, name); this.log(p, name, 0xc, 1); }
      else { let left = 0; this.editSaved(name, d => { left = d.pkPen || 0; }); if (left > 0) { this.msg(p, 0x84, name, Math.floor(left / 60000)); this.log(p, name, 0xc, 2); } else this.msg(p, 0x86, name); }
      return;
    }
    if (kind === 'survival') {   // ManageSurvivalEvent: 0x8b 시작, 0x8d 해제, 0x8a(이름, 분), 0x8c 아님. 효과 29
      const s = db.survival[name] ||= { on: 0, ms: 0 }; this.log(p, name, 0x12, op === 'make' ? 0 : op === 'release' ? 1 : 2);
      const fx = v => { const q = this.game.findOnline(name); if (q) { q.fx ||= {}; if (v) q.fx[29] = FAR; else delete q.fx[29]; q.survAcc = 0; q.world.sendFx(q); } };
      if (op === 'make') { if (!s.on) { s.on = 1; s.ms = 0; fx(1); this.msg(p, 0x8b, name); } else this.msg(p, 0x8a, name, Math.floor((s.ms || 0) / 60000)); }
      else if (op === 'release') { if (s.on) { s.on = 0; fx(0); this.msg(p, 0x8d, name); } }
      else { if (s.on) this.msg(p, 0x8a, name, Math.floor((s.ms || 0) / 60000)); else this.msg(p, 0x8c, name); }
      this.save();
    }
  }
  // 명단 (GetOPArmyList / GetOPPKList / GetSurvivalEventInfo): 한 줄에 다섯 이름 (살아남기는 셋, "이름(분)")
  sendList(p, kind) {
    let names;
    if (kind === 'opArmy') names = Object.keys(this.db.opArmy);
    else if (kind === 'survival') names = Object.entries(this.db.survival).filter(([, s]) => s.on).map(([n, s]) => `${n}(${Math.floor((s.ms || 0) / 60000)})`);
    else { names = []; for (const w of this.game.worlds.values()) for (const q of w.players.values()) if (q.pkPen > 0) names.push(q.name); }
    const per = kind === 'survival' ? 3 : 5;
    for (let i = 0; i < names.length; i += per) p.send({ t: 'sysstr', text: names.slice(i, i + per).join(' ') });
  }
}
module.exports = { GM };
