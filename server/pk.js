'use strict';
// PK (사람끼리 싸우기)와 PK 벌칙. 근거는 docs/pk_notes.md
//  - PK 모드: 꺼짐 0 → 켜는 중 1 (5초) → 켜짐 2 (사용자 +0x37d0, 효과 비트 37 = +0x4028 & 0x20)
//    ProcessChangePKMode 0x41bb10, OnPKModeTimerExpired 0x42e6b0, SetPKModeOff 0x440090, SendChangePKMode 0x43a710
//  - 타일·맵 (IsPKOffTile 0x472c10, IsFightTile 0x472cf0, IsUserSafeTile 0x472ca0): 맵의 기본 이벤트(지역 이벤트 0)와 그 칸의 이벤트 종류
//  - 공격 (CMapServerServer::DoAttack 0x469dd0 의 사람 쪽): 정당방위 (CLegalDefenseManager, 5분)
//  - 죽음 (CMapServerClient::Dead 0x43b010): 기본 이벤트 종류 30 맵에서 벌칙 없는 사람을 정당방위 없이 죽이면 DoPKPenaltyAction 0x42d840
//  - 벌칙 시간 (OnTimer 0x43e131~0x43e26c)

const ARM_MS = 5000;                  // +0x40c4 = 5000
const LEGAL_MS = 300000;              // CExMapStringToPtr::Add(…, 0x493e0)
const OFF_KINDS = [7, 5, 0x12, 0x13];
const SAFE_KINDS = [5, 0x12];
const FIGHT_KIND = 0xa;
const PENALTY_KIND = 0x1e;            // 맵 기본 이벤트 [30, 벌칙 한 번의 시간 ms] (CMapServerServer 0x446375)
const JAIL = 0x4e;                    // 맵 78 감옥 (DungeonPrison)
const JAIL_FEE = 100000000;           // ProcessMoveJail 0x41c190
const MIN_LEVEL = 15;                 // 레벨 15 이하는 싸울 수 없다 (Lang 2·3·4 는 20. 여기 Lang=1)
// 벌칙 시간이 흐르지 않는 맵 (0x30~0x43, 0x6e~0x81, 0x82~0x83) 과 절반만 흐르는 감옥
const noTick = m => (m >= 0x30 && m <= 0x43) || (m >= 0x6e && m <= 0x81) || (m >= 0x82 && m <= 0x83);

class PK {
  constructor(game) { this.game = game; }
  msg(p, code, ...args) { this.game.story.msg(p, code, ...args); }

  // ---------- 맵·타일 ----------
  defaultKind(w) { const e = w.events && w.events[0]; return e ? e[0] : -1; }
  tileKind(w, x, y) { const e = w.eventAt(x, y); return e ? e[0] : -1; }
  // 맵 PK 설정 (+0x35d0): 기본 이벤트 종류 10 이면 2 (싸움터), 그 밖은 −1 (GM 이 바꿀 수 있다)
  mapMode(w) { return w.pkMode !== undefined ? w.pkMode : this.defaultKind(w) === FIGHT_KIND ? 2 : -1; }
  pkOff(w, x, y) {
    const k = this.tileKind(w, x, y);
    if (OFF_KINDS.includes(k)) return true;
    if (k === FIGHT_KIND) return false;
    const m = this.mapMode(w);
    if (m === 0) return true;
    if (m > 0 && m <= 2) return false;
    return OFF_KINDS.includes(this.defaultKind(w));
  }
  fight(w, x, y) { return this.tileKind(w, x, y) === FIGHT_KIND || this.mapMode(w) === 2 || this.defaultKind(w) === FIGHT_KIND; }
  safe(w, x, y) { const k = this.tileKind(w, x, y); return SAFE_KINDS.includes(k) || SAFE_KINDS.includes(this.defaultKind(w)); }
  penaltyMs(w) { const e = w.events && w.events[0]; return e && e[0] === PENALTY_KIND ? e[1] || 0 : 0; }
  // 맵에 들어올 때 안내 (0x42452c): 0x161 싸울 수 없음, 0x162 벌칙 있음, 0x163 벌칙 없음
  enterNotice(p, w) {
    if (!w.mobs.size && !w.pendingSpawn.length) return;
    let m = this.mapMode(w);
    if (m === -1) { const k = this.defaultKind(w); m = k === 7 ? 0 : k === FIGHT_KIND ? 2 : 1; }
    if (m === 0) this.msg(p, 0x161); else if (m === 1) this.msg(p, 0x162); else if (m === 2) this.msg(p, 0x163);
  }

  // ---------- PK 모드 ----------
  isOn(p) { return p.pkState === 2; }
  send(p) { p.send({ t: 'pkmode', on: p.pkState === 2 ? 1 : 0, arming: p.pkState === 1 ? 1 : 0 }); p.world.near(p, { t: 'pk', id: p.id, s: p.pkState || 0, pen: p.pkPen > 0 ? 1 : 0 }); }
  change(p, on) {
    if (!on) { p.pkState = 0; p.pkArmAt = 0; this.send(p); return; }
    if (p.pkState) return;                                              // 이미 켜는 중이거나 켜짐 (효과 37)
    p.pkState = 1; p.pkArmAt = Date.now() + ARM_MS; this.send(p);
  }
  // SendChangePKMode(3): 공격받은 사람의 PK 모드를 바로 켠다. 벌칙 중이면 안 켠다
  force(p) { if (p.pkPen > 0 || p.pkState === 2) return; p.pkState = 2; p.pkArmAt = 0; this.send(p); }

  // ---------- 정당방위 ----------
  // 투기장(0x84~0x88)·대전장(0xb4~0xbc) 맵에서는 정당방위를 보지도 만들지도 않는다 (IsLegalProtection 0x473630, SetLegalProtection 0x473680)
  legalMap(p) { const m = p.world ? p.world.mapId : 0; return !((m >= 0x84 && m <= 0x88) || (m >= 0xb4 && m <= 0xbc)); }
  isLegal(holder, other) { return this.legalMap(holder) && !!(holder.legal && holder.legal[other.name] > 0); }
  setLegal(holder, other) {
    if (!this.legalMap(holder)) return;
    holder.legal ||= {};
    if (holder.legal[other.name] > 0) return;
    holder.legal[other.name] = LEGAL_MS; this.msg(holder, 0xcc, other.name);
  }
  // 들어올 때 남아 있는 정당방위 이름을 다섯씩 알린다 (EnterMap 0x408e70, 0/2/0xce)
  legalNotice(p) {
    const names = Object.keys(p.legal || {}).filter(n => p.legal[n] > 0);
    for (let i = 0; i < names.length; i += 5) this.msg(p, 0xce, names.slice(i, i + 5).join(' '));
  }

  // ---------- 전쟁 (CMapServerServer::IsWar 0x4644b0 한 군단, 0x464360 두 군단) ----------
  //   맵 0xb4~0xbc: 군단 번호 1·2 가 두 편 (한 군단: 1 이나 2 면 전쟁 중, 두 군단: 1 과 2 면 맞섬).
  //   맵 0x5d~0x6c·0x89~0xb0·0x12c 이상(0x137 은 됨)은 전쟁이 아니다 (rm3944 NewMapFix7 0x100039fb).
  //   기지 맵(131)에 주인이 없고 열린 기간이면 전쟁 (두 군단이면 서로 다를 때). 그 밖은 싸우는 중인 전쟁 기록 (CArmyManager::IsWar)
  armyOf(p) { const A = this.game.army; return A ? (A.idOf(p.name, true) || 0) : 0; }
  noWarMap(m) { return m !== 0x137 && (m >= 0x12c || (m >= 0x5d && m <= 0x6c) || (m >= 0x89 && m <= 0xb0)); }
  openBase(w) { const A = this.game.army; return w.mapId === 131 && A && !(A.db.base.owner > 0) && (A.db.base.begin || 0) <= Date.now(); }
  warOne(w, id) {
    const m = w.mapId; if (m >= 0xb4 && m <= 0xbc) return id === 1 || id === 2;
    if (this.noWarMap(m) || !(id >= 1)) return false;
    if (this.openBase(w)) return true;
    const A = this.game.army; return !!A && A.warSide(id).some(x => { const r = A.warOf(x); return r && (r.state === 1 || r.state === 3); });
  }
  warPair(w, a, b) {
    const m = w.mapId; if (m >= 0xb4 && m <= 0xbc) return (a === 1 && b === 2) || (a === 2 && b === 1);
    if (this.noWarMap(m) || !(a >= 1) || !(b >= 1)) return false;
    if (this.openBase(w) && a !== b) return true;
    const A = this.game.army; return !!A && A.isWarBetween(a, b, true);
  }

  // ---------- 공격 ----------
  // 사람이 사람을 때릴 때 (DoAttack 0x469dd0, 0x46a960~0x46b0f5). 'skip' 이면 아무 일도 없고, 아니면 맞았는지 (false 면 빗나감 처리)
  //   맞선 전쟁(en)·대상 벌칙(pen) 이면 PK 모드·칸 조건을 넘는다. 숨은(19) 대상은 벌칙이 없고 때린 사람도 숨지 않았으면 못 친다
  attack(a, d) {
    const w = a.world;
    if (d.dead || d.world !== w) return 'skip';
    const aA = this.armyOf(a), aD = this.armyOf(d), en = this.warPair(w, aA, aD), wA = this.warOne(w, aA), wD = this.warOne(w, aD), pen = (d.pkPen || 0) > 0;
    if ((a.pkPen || 0) > 0 && !pen) return 'skip';
    if (w.fxOn(d, 19) && !pen && !w.fxOn(a, 19)) return 'skip';
    const offA = this.pkOff(w, a.x, a.y), offD = this.pkOff(w, d.x, d.y), fA = this.fight(w, a.x, a.y), fD = this.fight(w, d.x, d.y);
    const sA = this.safe(w, a.x, a.y), sD = this.safe(w, d.x, d.y);
    let ok = true;
    if (!en && !pen && (!this.isOn(a) || offA || offD || fA !== fD || wA !== wD)) ok = false;
    if ((!fA || !fD) && (a.level <= MIN_LEVEL || d.level <= MIN_LEVEL)) ok = false;
    if (!pen && !fA && !fD && !offD && !offA && !en && !this.isLegal(a, d)) { this.setLegal(d, a); if (!this.isOn(d)) this.force(d); }
    const go = ((!wA && !wD && ((w.mapId !== JAIL && pen) || (!offA && !offD))) || en || (fA && fD)) && ((!sA && !sD) || pen || en);
    return go ? ok : 'skip';
  }

  // 기술로 사람을 칠 수 있는지 (CMapServerServer::UseSkill 0x45eee3~0x45f08a). 안 되면 기술을 아예 쓰지 않는다 (마력도 그대로)
  //   두 사람의 전쟁 여부가 다르면 둘 다 싸움터여야 하고, 둘 다 전쟁 중인데 서로 맞서지 않으면 못 친다.
  //   대상 벌칙(+0x980)·맞선 전쟁이 아니면: 두 사람 모두 안전 칸·PK 금지 자리가 아니고 싸움터 여부가 같음, 둘 다 싸움터가 아니면 두 레벨 모두 15 초과.
  //   벌칙 중인 사람은 벌칙 중인 사람만 칠 수 있다. 시전자 PK 모드 켜짐(패킷 0xfa 마지막 바이트). 감옥(78)은 맞선 전쟁일 때만.
  //   숨은(19) 대상은 벌칙이 없고 시전자도 숨지 않았으면 못 친다. area 면 같은 그룹은 빼고 (0x454b1f). GM 벌칙(+0xa3c)은 우리 판에 없어 0
  skillGate(a, d, area) {
    const w = a.world;
    if (d.dead || d.world !== w || d === a) return false;
    if (area && a.group && a.group === d.group) return false;
    const aA = this.armyOf(a), aD = this.armyOf(d), en = this.warPair(w, aA, aD), wA = this.warOne(w, aA), wD = this.warOne(w, aD);
    const fA = this.fight(w, a.x, a.y), fD = this.fight(w, d.x, d.y), pen = (d.pkPen || 0) > 0;
    if (wA !== wD) { if (!(fA && fD)) return false; }
    else if (wA && wD && !en) return false;
    if (!pen && !en) {
      if (this.safe(w, a.x, a.y) || this.safe(w, d.x, d.y) || this.pkOff(w, a.x, a.y) || this.pkOff(w, d.x, d.y) || fA !== fD) return false;
    }
    if ((!fA || !fD) && (a.level <= MIN_LEVEL || d.level <= MIN_LEVEL)) return false;
    if ((a.pkPen || 0) > 0 && !pen) return false;
    if (!this.isOn(a)) return false;
    if (w.mapId === JAIL && !en) return false;
    if (w.fxOn(d, 19) && !pen && !w.fxOn(a, 19)) return false;
    return true;
  }
  // 기술을 치른 뒤 (UseSkillAttackSingleUser 0x448b4e~0x448be0): 싸움터가 아니고 정당방위가 없으면 대상이 정당방위를 얻고 PK 모드가 켜진다
  skillSide(a, d) {
    const w = a.world;
    if ((d.pkPen || 0) > 0) return;
    if (!this.fight(w, a.x, a.y) && !this.fight(w, d.x, d.y) && !this.isLegal(a, d)) { this.setLegal(d, a); if (!this.isOn(d)) this.force(d); }
  }

  // ---------- 죽음과 벌칙 ----------
  killed(victim, killer) {
    if (!killer || killer.mob || killer === victim) return;
    const ms = this.penaltyMs(victim.world);
    if (!ms || victim.pkPen > 0 || this.isLegal(killer, victim)) return;
    this.penalize(killer, ms);
  }
  // DoPKPenaltyAction: 횟수 +1 (최대 1000), 벌칙 시간 = 맵 값 × 횟수, 효과 39 (움직이기·공격·기술 막힘) 5초 + 횟수 × 0.2초, PK 모드 끔
  penalize(p, ms) {
    p.pkCount = Math.min(1000, (p.pkCount || 0) + 1);
    p.pkPen = ms * p.pkCount; p.pkDecay = 0;
    p.fx ||= {}; p.fx[39] = Date.now() + 5000 + p.pkCount * 200; p.world.sendFx(p);
    p.pkState = 0; p.pkArmAt = 0; this.send(p);
    this.sendPenalty(p);
  }
  sendPenalty(p) { if (p.pkPen > 0) this.msg(p, 0xad, Math.floor(p.pkPen / 60000) + 1); }

  // 접속자마다 (OnTimer)
  tick(p, now, dt) {
    if (p.pkState === 1 && now >= p.pkArmAt) { p.pkState = 2; p.pkArmAt = 0; this.send(p); }   // OnPKModeTimerExpired
    // CLegalDefenseManager::OnTimer 0x4092e0: 맵 서버 주기(10초, 기지 1초)마다, 남은 시간이 주기 이하면 끝, 아니면 주기만큼 줄인다.
    //   투기장·대전장 맵에서는 정당방위를 쓰지 않는다 (IsLegalProtection 0x473630)
    const per = p.world.svFire;
    if (per) for (const n in p.legal || {}) {
      if (p.legal[n] <= per) { delete p.legal[n]; this.msg(p, 0xcd, n); } else p.legal[n] -= per;
    }
    if (p.dead) return;
    const m = p.world.mapId; if (noTick(m)) return;
    const step = m === JAIL ? Math.floor(dt / 2) : dt;
    if (!(p.pkPen > 0) && p.pkCount > 0) {                                  // 벌칙 횟수는 15시간마다 하나씩 준다
      p.pkDecay = (p.pkDecay || 0) + step;
      if (p.pkDecay >= 54000000) { p.pkCount = Math.max(0, p.pkCount - 1); p.pkDecay = p.pkCount > 0 && p.pkDecay > 18000000 ? p.pkDecay - 18000000 : 0; }
    }
    if (p.pkPen > 0) {
      if (p.pkPen <= step) { p.pkPen = 0; this.send(p); this.game.story.checkAndStart(p); }
      else p.pkPen -= step;
    }
  }

  // ---------- 교도관 (종류 43, SendOpenJailorPacket 0x41b440 / ProcessMoveJail 0x41c190) ----------
  jailor(p) {
    if (p.world.mapId === JAIL) p.send({ t: 'jail', inJail: 1, min: p.pkPen > 0 ? Math.floor(p.pkPen / 60000) + 1 : 0 });
    else p.send({ t: 'jail', inJail: 0 });
  }
  moveJail(p, leave) {
    if (p.dead) return;
    if (leave) {
      if (p.world.mapId !== JAIL) return;
      // 벌칙이 남아 있어도 막지 않는다: ProcessMoveJail 0x41c190 에는 벌칙 검사가 없고, 0/2/0xaa 를 보내는 곳은 svMapServer·rm3944·svMapCenter 어디에도 없다 (0/0/215 도 "나가시겠습니까?")
      if (!((p.story || 0) & 0x100)) { this.game.gotoMap(p, 1); return; }
    } else if (p.world.mapId === JAIL) return;
    if (p.money < JAIL_FEE) { this.msg(p, leave ? 0xaf : 0xae); return; }
    p.money -= JAIL_FEE; this.game.sendInv(p);
    this.game.gotoMap(p, leave ? 1 : JAIL);
  }
}
module.exports = { PK, JAIL };
