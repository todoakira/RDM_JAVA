'use strict';
// 상점 주인 이름 (RMS_ARMY_SENDARMYSHOPGAIN)
const SHOP_OWNER = ["Street 1 Shop Merchant", "Street 1 Weapon Shop Merchant", "Street 1 Runaway Girl", "Street 1 Old Lady 2", "Street 2 Store Merchant", "Street 2 Weapon Shop Merchant", "Street 2 Runaway Girl", "Street 3 Store Merchant", "Street 3 Geographer", "Street 3 Old Lady1", "Street 3 Runaway Girl", "Street 3 Old Lady 2", "Downtown 1 Archeologist", "Downtown 1 Watchman", "Downtown 2 Shop1 Merchant", "Downtown 2 Store 2 Merchant", "Downtown 2 Weapon Shop 1 Merchant", "Downtown 2 Archeologist", "Downtown 3 Weapon Shop 1 Merchant", "Downtown 3 Weapon Shop 3 Merchant", "Downtown 3 Geographer", "Downtown 4 Store Merchant", "Himalaya Shop Merchant", "Himalaya Food Shop Merchant"];
// 군단 전쟁. 원작은 셋이 나눠 맡는다:
//  - svMapServer: 선포·항복·종전협정 요청 처리 (ProcessStartDeclareWar 0x4158a0, ProcessFinishDeclareWar 0x415e00,
//    ProcessEndWarAgreement 0x416160, ProcessAnswerEndWarAgreement 0x416270, ProcessSurrenderOfWar 0x4162d0), 처치 점수 (IncreaseWarScoreIfWar 0x41b360)
//  - svMapCenter: 시간 관리 (0x401670: 시작 시각이면 BeginWar, 공격 군단 점수 1분마다 −60, 끝 시각이면 결과),
//    결과 판정 (일반 0x402310, 아지트 0x402b10, 상점 0x4030e0, 기지 0x403370)
//  - rmDB 저장 프로시저: RMS_ARMY_DECLAREWAR / BEGINWAR / ENDWAR / ENDWARRESULT / CHANGEARMYWARSCORE / FAILEDENDWARAGREEMENT
// tblArmyWarList1 한 줄 = 군단 하나: { opp, begin, end, kind, place, state, score }
//   kind: 0 일반, 1 아지트 공격 / 2 아지트 방어, 3 상점 공격 / 4 상점 방어, 5 기지 공격 / 6 기지 방어
//   state: 0 선포됨, 1 전쟁 중, 2·3 종전협정이 거절된 0·1, 4 끝남
const HOUR = 3600 * 1000;

module.exports = {
  wars() { return (this.db.wars ||= {}); },
  warOf(id) { return this.wars()[id] || null; },
  // 동맹까지 한 편 (CArmyManager 목록 +0x18: 동맹 군단 다섯)
  allied(a, b) { const x = this.db.alliance[a], y = this.db.alliance[b]; return !!(x && y && x.aid === y.aid); },
  warSide(id) { const al = this.allyMembers(id); return al.length ? al : [id]; },
  // CArmyManager::IsWar(a, b, 싸우는 중만): a 편 누군가와 b 가 맞선 전쟁
  isWarBetween(a, b, fighting) {
    for (const x of this.warSide(a)) for (const y of this.warSide(b)) {
      const w = this.warOf(x); if (w && w.opp === y && (!fighting || w.state === 1 || w.state === 3)) return true;
    }
    return false;
  },
  // CMapServerServer::IsWar(id, 0): 이 군단 편에 전쟁 기록이 있는가
  inWar(id) { return this.warSide(id).some(x => this.warOf(x)); },
  mainWar(id) { return this.warOf(id) ? id : 0; },                                   // CArmy::GetMainWarID
  // IsWarScoreAvailable 0x4023d0: 싸우는 중이고 기지 전쟁(5·6)이 아닐 때
  scoreAvailable(a, b) {
    for (const x of this.warSide(a)) { const w = this.warOf(x); if (!w || !(w.state === 1 || w.state === 3) || w.kind === 5 || w.kind === 6) continue; if (this.warSide(b).includes(w.opp)) return true; }
    return false;
  },
  // IsAgitAttackingArmy 0x402700 / IsBaseAttackingArmy 0x402860
  agitAttacking(id, n) { return this.warSide(id).some(x => { const w = this.warOf(x); return w && (w.state === 1 || w.state === 3) && w.kind === 1 && w.place === n; }); },
  baseAttacking(id) { return this.warSide(id).some(x => { const w = this.warOf(x); return w && (w.state === 1 || w.state === 3) && w.kind === 5 && w.place === 100; }); },
  isBaseWar() { return Object.values(this.wars()).some(w => (w.kind === 5 || w.kind === 6) && (w.state === 1 || w.state === 3)); },
  // GetArmyGrade 0x1001caf0: 기지 3, 아지트와 상점 2, 아지트만 1, 그 밖 0
  grade(id) {
    if (this.isBaseOwner(id)) return 3;
    const ag = this.agitCount(id), sh = Object.values(this.db.shops).filter(s => s.army === id).length;
    return ag > 0 ? (sh > 0 ? 2 : 1) : 0;
  },
  // 최근 전쟁 (GetRecentWarHour 0x1001c160 / 0x1001c630): 혼자는 48 시간, 두 군단 사이는 120 시간. 남은 시간, 없으면 −1
  recentHour(id, opp) {
    const log = (this.db.warLog ||= {}), win = opp ? 120 : 48, t = opp ? log[[id, opp].sort().join('-')] : log[id];
    if (!t) return -1; const left = Math.floor((t + win * HOUR - Date.now()) / HOUR); return left < 0 ? -1 : left;
  },

  // 전쟁 관리 (ProcessClickManageArmyWar 0x4156c0 → 0x749): 군단장이 아니면 0x1e. IsWar(군단, 0) 을 바이트로 알린다
  warManage(p) {
    const id = this.idOf(p.name, true), a = this.db.armies[id];
    if (!a || a.commander !== p.name) { this.msg(p, 0x1e); return; }
    p.send({ t: 'army', w: 'warmanage', inWar: this.inWar(id) ? 1 : 0 });
  },
  // 선포할 군단 목록 (ProcessClickDeclareWar 0x4157b0 → 0x7b1, GetAllArmyName: 내 군단 말고). 군단 확인은 하지 않는다
  warTargets(p) {
    const id = this.idOf(p.name, true);
    p.send({ t: 'army', w: 'wartargets', names: Object.entries(this.db.armies).filter(([k, a]) => +k !== id && a.state > 0).map(([, a]) => a.name) });
  },
  // 선포 시작 (0x74a → 0x74b: 상대가 가진 아지트·상점·기지)
  warStart(p, name) {
    const id = this.idOf(p.name, true); name = String(name || '').slice(0, 10);
    const [tid] = this.byName(name);
    if (!(tid > 0)) { this.msg(p, 0x3a, name); return; }
    if (tid === id) return;
    if (this.allied && this.allied(id, tid)) { this.msg(p, 0xfb, name); return; }
    if (this.mainWar(id) > 0) { this.msg(p, 0x3e); return; }
    if (this.mainWar(tid) > 0) { this.msg(p, 0xe8, name); return; }
    if (this.recentHour(id) >= 0 || this.recentHour(tid) >= 0) { this.msg(p, 0xe7); return; }
    if (this.recentHour(id, tid) >= 0) { this.msg(p, 0xe9); return; }
    // 만든 지 168 시간 (7 일) 이 지나야 (GetArmyCreatedTime): 0x167 우리, 0x168 상대
    const age = x => (Date.now() - (this.db.armies[x].created || 0)) / HOUR;
    if (age(id) < 168) { this.msg(p, 0x167); return; }
    if (age(tid) < 168) { this.msg(p, 0x168); return; }
    // 진영이 다른 군단끼리는 2001-08-31 19:00 (서버 +0x31cc = CTime(2001,8,31,19,0,0), 0x442b7b) 전에는 선포할 수 없다 (0x166)
    const OPEN = new Date(2001, 7, 31, 19, 0, 0).getTime();
    if (Date.now() < OPEN && this.db.armies[id].camp !== this.db.armies[tid].camp) { this.msg(p, 0x166, Math.floor(OPEN / 1000)); return; }
    const places = [];
    for (const [n, g] of Object.entries(this.db.agits)) if (g.army === tid) places.push({ k: 1, n: +n });
    for (const [n, s] of Object.entries(this.db.shops)) if (s.army === tid) places.push({ k: 2, n: +n });
    if (this.isBaseOwner(tid)) places.push({ k: 3, n: 0 });
    p.send({ t: 'army', w: 'warplaces', name, places });
  },
  // 선포 끝 (0x74c): 시작까지 24~100 시간 (아니면 0xea), 장소가 맞아야 (IsVaildWarPlace, 0xfc), 등급 (0x135 / 0x134)
  warDeclare(p, m) {
    const id = this.idOf(p.name, true), name = String(m.name || '').slice(0, 10);
    const kind = m.kind | 0, start = m.start | 0, dur = m.dur | 0; let place = m.place | 0;
    if (start < 24 || start > 100) { this.msg(p, 0xea); return; }
    const [tid] = this.byName(name); if (!(tid > 0)) { this.msg(p, 0x3a, name); return; }
    const valid = kind === 0 ? true : kind === 1 ? this.isAgitOwner(tid, place) : kind === 2 ? (this.db.shops[place] || {}).army === tid : kind === 3 ? this.isBaseOwner(tid) : false;
    if (!valid) { this.msg(p, 0xfc); return; }
    const g = this.grade(id);
    if (kind === 3) { if (g === 0) { this.msg(p, 0x135); return; } place = 100; }
    else if (kind === 2) { if (g === 0) { this.msg(p, 0x135); return; } if (g === 3) { this.msg(p, 0x134); return; } }
    else if (place === 0 && this.agitCount(tid) > 0) { this.msg(p, 0xfc); return; }
    if (this.allied && this.allied(id, tid)) { this.msg(p, 0xfb, name); return; }
    if (this.mainWar(id) > 0) { this.msg(p, 0x3e); return; }
    if (this.mainWar(tid) > 0 || !this.declare(id, tid, kind, place, start, dur)) { this.msg(p, 0xe8, name); return; }
    // BroadcastWarDeclared 0x4665c0: 맵센터로 0x710 → 맵 서버 0x711 (전쟁 목록만 고친다, 알림 없음)
    p.send({ t: 'army', w: 'wardeclared' });
  },
  // RMS_ARMY_DECLAREWAR: 동맹까지 어느 쪽도 전쟁 기록이 없고, 서버 시각 20~21 시일 때만. 점수는 1000 (기지 전쟁은 0)
  declare(a, b, kind, place, start, dur) {
    for (const x of [...this.warSide(a), ...this.warSide(b)]) if (this.warOf(x)) return false;
    const h = new Date().getHours(); if (h < 20 || h > 21) return false;
    const [k1, k2] = [[0, 0], [1, 2], [3, 4], [5, 6]][kind];
    const begin = Date.now() + start * HOUR, end = begin + dur * HOUR, score = kind === 3 ? 0 : 1000;
    this.wars()[a] = { opp: b, begin, end, kind: k1, place, state: 0, score };
    this.wars()[b] = { opp: a, begin, end, kind: k2, place, state: 0, score };
    // 선포 우편: 가진 SP(v2.1)의 글은 중국어로 바뀌어 있어 옮기지 않는다 (docs/unsourced.md)
    this.save(); return true;
  },
  // 점수 (RMS_ARMY_CHANGEARMYWARSCORE: 싸우는 중일 때만, 0 아래로 내려가지 않는다)
  changeScore(id, diff) { const w = this.warOf(id); if (!w || !(w.state === 1 || w.state === 3)) return; w.score = Math.max(0, w.score + diff); this.saveSoon(); },
  // 처치 점수 (IncreaseWarScoreIfWar 0x41b360): 나보다 500 이상 낮으면 1, 낮으면 4 − min(3, 차이/170), 높으면 min(100, 차이/5 + 5)
  killScore(killer, victim) {
    const a = this.idOf(killer.name, true), b = this.idOf(victim.name, true);
    if (!(a > 0) || !(b > 0) || !this.scoreAvailable(a, b)) return;
    const u = killer.level, v = victim.level;
    const s = u >= v + 500 ? 1 : v < u ? 4 - Math.min(3, Math.floor((u - v) / 170)) : Math.min(100, Math.floor((v - u) / 5) + 5);
    const main = this.warSide(a).find(x => this.warOf(x)); if (main) this.changeScore(main, s);
  },
  // 종전협정 (0x74e): 상태 0·1 일 때 군단장이 상대 군단장에게 묻는다 (0x74f). 상대 군단장이 없으면 0xf7. 2·3·없음은 0xfd
  warAgree(p) {
    const id = this.idOf(p.name, true), w = this.warOf(id);
    if (!w || w.state > 1) { this.msg(p, 0xfd); return; }
    if (this.db.armies[id].commander !== p.name) { this.msg(p, 0x1e); return; }
    const oc = this.db.armies[w.opp] && this.db.armies[w.opp].commander, q = oc && this.game.findOnline(oc);
    if (!q) { this.msg(p, 0xf7, oc || ''); return; }
    q.send({ t: 'army', w: 'askagree', name: this.db.armies[id].name });
  },
  // 대답 (0x750 → BroadcastEndWarAgreement 0x4667e0): 거절이면 두 줄 상태 +2 (FAILEDENDWARAGREEMENT) 하고 물은 군단장에게 0x103.
  //   받아들이면 맵센터로 0x714 를 보내지만 맵센터(0x406aa0)는 0x715 를 돌려줄 뿐이고 맵 서버는 0x715 를 받지 않는다 → 아무 일 없음
  warAgreeAnswer(p, yes) {
    const id = this.idOf(p.name, true), a = this.db.armies[id]; if (!a) return;
    if (a.commander !== p.name) { this.msg(p, 0x1e); return; }
    const w = this.warOf(id); if (!w) return; const o = this.warOf(w.opp); if (!o || o.state !== w.state || w.state === 2 || w.state === 3) return;
    if (yes) return;
    for (const x of [id, w.opp]) { const r = this.warOf(x); if (r.state === 0 || r.state === 1) r.state += 2; }
    this.save();
    const oa = this.db.armies[w.opp], q = oa && this.game.findOnline(oa.commander);
    if (q) this.msg(q, 0x103, a.name, a.commander);
  },
  // 항복 (0x752 → 0x716 → 맵센터 0x4036f0): 진 군단 = 항복한 군단
  warSurrender(p) {
    const id = this.idOf(p.name, true), a = this.db.armies[id]; if (!a) return;
    if (a.commander !== p.name) { this.msg(p, 0x1e); return; }
    const w = this.warOf(id); if (!w) return;
    this.endWar(id, w.opp, id);
  },

  // 맵센터 시간 관리 (0x401670). 1초마다 부른다
  warTick(now) {
    const ws = this.wars(), done = new Set(), minute = now - (this._wm || 0) >= 60000;
    if (minute) this._wm = now;
    for (const [k, w] of Object.entries(ws)) {
      const id = +k; if (done.has(id)) continue;
      if ((w.state === 0 || w.state === 2) && now >= w.begin) {                     // RMS_ARMY_BEGINWAR → 0x713 → 맵 서버 0x4d
        for (const x of [id, w.opp]) { const r = ws[x]; if (r && (r.state === 0 || r.state === 2)) r.state++; }
        for (const x of [id, w.opp]) for (const y of this.warSide(x)) for (const q of this.online(y)) this.msg(q, 0x4d);
        // ProcessWarBegin 0x466610: 아지트 전쟁이고 공격 쪽이 관리소장을 아직 못 잡았으면 그 아지트 맵의 몬스터를 다시 낸다 (RegenSpecificMop)
        const att = w.kind === 1 ? id : ws[w.opp] && ws[w.opp].kind === 1 ? w.opp : 0;
        if (att && !this.codeInput(att, 0x10)) { const m = this.agitMap(ws[att].place); if (m > 0) this.game.world(m).setRegen(true); }
        this.save(); done.add(w.opp); continue;
      }
      if (w.state === 1 || w.state === 3) {
        if (now < w.end) { if (minute && w.kind === 1) this.changeScore(id, -60); continue; }
        w.state = 4;
      }
      if (w.state === 4) { done.add(id); done.add(w.opp); this.endWar(id, w.opp, 0); }
    }
  },
  // 전쟁 끝 (맵센터 0x402020 → RMS_ARMY_ENDWAR, 0x717 → 맵 서버 0x4e), 결과 판정
  endWar(a, b, loser) {
    const A = this.warOf(a), B = this.warOf(b); if (!A || !B) return;
    for (const x of [a, b]) for (const y of this.warSide(x)) for (const q of this.online(y)) this.msg(q, 0x4e);
    // ProcessEndWar 0x466a70: 아지트 맵이면 몬스터를 모두 없앤다 (ClearAllMop)
    for (const r of [A, B]) if ((r.kind === 1 || r.kind === 2) && r.place > 0) { const m = this.agitMap(r.place); const wd = m > 0 && this.game.worlds.get(m); if (wd) { wd.clearMobs(); wd.regenOn = false; } }
    // 공격 쪽을 첫째로 (0x4021a0~: 종류 2·4·6 이 앞이면 뒤바꾼다)
    let [x, y] = [a, b]; const kx = this.warOf(x).kind; if (kx === 2 || kx === 4 || kx === 6) [x, y] = [b, a];
    const kind = this.warOf(x).kind;
    if (kind === 0) this.resultNormal(x, y, loser); else if (kind === 1) this.resultAgit(x, y, loser);
    else if (kind === 3) this.resultShop(x, y, loser); else if (kind === 5) this.resultBase(x, y, loser);
    // RMS_ARMY_ENDWAR: 두 편(동맹 포함)의 용병을 지운다 (맵 서버 ProcessEndWarResult 에서 군단 번호도 0)
    const sides = [...this.warSide(a), ...this.warSide(b)];
    for (const n of Object.keys(this.db.hired || {})) if (sides.includes(this.db.hired[n])) { delete this.db.hired[n]; const q = this.game.findOnline(n); if (q) this.sendBadge(q); }
    const log = (this.db.warLog ||= {}), now = Date.now();
    log[a] = now; log[b] = now; log[[a, b].sort().join('-')] = now;
    delete this.wars()[a]; delete this.wars()[b]; this.save();
  },
  // RMS_ARMY_ENDWARRESULT + 0x719 → 맵 서버 ProcessEndWarResult 0x466d80: 비김 0x106, 이김 0x105 (이긴 이름, 진 이름).
  //   기지 맵에서는 기지 주인 군단 말고 모두 맵 130 으로
  announce(flag, win, lose, kind) {
    const W = this.db.armies[win], L = this.db.armies[lose];
    for (const id of [win, lose]) for (const y of this.warSide(id)) for (const q of this.online(y)) {
      if (flag === 0) this.msg(q, 0x106, W ? W.name : '', L ? L.name : ''); else this.msg(q, 0x105, W ? W.name : '', L ? L.name : '');
    }
    const bw = this.game.worlds.get(131);
    if (bw) for (const q of [...bw.players.values()]) { const qi = this.idOf(q.name, true); if (qi > 0 && qi === this.db.base.owner) continue; if (qi === win || qi === lose) { const d = this.defPos(130); if (d) this.game.gotoMap(q, 130, d[0], d[1]); } }
    void kind;
  },
  // 진 군단 처리: 같은 진영이거나 등급 0 이면 해산 (BreakUpArmy 3), 아니면 아지트를 모두 잃는다 (RemoveArmyAgit)
  loseArmy(win, lose, surrendered, sameSide) {
    if (sameSide || this.grade(lose) < 1) { this.announce(1, win, lose, surrendered ? 11 : 1); this.dissolve(lose); return; }
    this.announce(1, win, lose, surrendered ? 13 : 3); this.removeArmyAgits(lose);
  },
  // 일반 전쟁 (0x402310): 점수가 상대보다 100 이상 많거나 상대가 항복하면 이긴다. 둘 다 아니면 비김
  resultNormal(a, b, loser) {
    const sa = this.warOf(a).score, sb = this.warOf(b).score, same = this.db.armies[a].camp === this.db.armies[b].camp;
    if ((sa >= sb + 100 && loser !== a) || loser === b) { this.loseArmy(a, b, loser === b, same); return; }
    if (sb < sa + 100 && loser !== a) { this.announce(0, b, a, 0); return; }
    this.loseArmy(b, a, loser === a, same);
  },
  // 아지트 전쟁 (0x402b10): 공격 쪽이 이기면 그 아지트를 넘겨받는다 (ChangeAgitOwner). 진 쪽이 아지트가 없으면 상점도 잃는다
  resultAgit(a, b, loser) {
    const sa = this.warOf(a).score, sb = this.warOf(b).score, place = this.warOf(b).place, same = this.db.armies[a].camp === this.db.armies[b].camp;
    if ((sa >= sb + 100 && loser !== a) || loser === b) {
      this.announce(1, a, b, loser === b ? 12 : 2);
      if (place > 0 && this.db.agits[place]) {
        this.db.agits[place].army = a;
        if (!this.agitCount(b)) for (const n of Object.keys(this.db.shops)) if (this.db.shops[n].army === b) delete this.db.shops[n];
      }
      return;
    }
    if (sb < sa + 100 && loser !== a) { this.announce(0, b, a, 0); return; }
    // 막아 낸 쪽이 이김: 같은 진영이거나 공격 쪽 등급이 0 이면 공격 쪽 해산, 아니면 공격 쪽 아지트를 모두 잃는다
    if (same || this.grade(a) < 1) { this.announce(1, b, a, loser === a ? 11 : 1); this.dissolve(a); return; }
    this.announce(1, b, a, loser === a ? 13 : 3); this.removeArmyAgits(a);
  },
  // 상점 전쟁 (0x4030e0): 공격 쪽이 이기면 상점을 넘겨받는다 (ChangeArmyShopOwner). 막아 내면 아무 것도 잃지 않는다
  resultShop(a, b, loser) {
    const sa = this.warOf(a).score, sb = this.warOf(b).score, place = this.warOf(b).place;
    if ((sa >= sb + 100 && loser !== a) || loser === b) {
      this.announce(1, a, b, loser === b ? 14 : 4);
      if (place >= 1 && place <= 24 && this.db.shops[place]) this.db.shops[place].army = a;
      return;
    }
    if (sb < sa + 100 && loser !== a) { this.announce(0, b, a, 0); return; }
    this.announce(1, b, a, loser === a ? 15 : 5);
  },
  // 기지 전쟁 (0x403370): 점수가 아니라 기지를 빼앗았는지(또는 항복)로. 빼앗으면 기지 주인이 바뀐다.
  //   같은 진영이면 진 쪽은 아지트·상점까지 잃는다. 막아 내면 공격 쪽이 아지트·상점을 잃는다
  resultBase(a, b, loser) {
    const same = this.db.armies[a].camp === this.db.armies[b].camp;
    const dropShops = id => { for (const n of Object.keys(this.db.shops)) if (this.db.shops[n].army === id) delete this.db.shops[n]; };
    if (loser === b) {
      this.announce(1, a, b, same ? 17 : 20);
      this.changeBaseOwner(b, a);
      if (same) { this.removeArmyAgits(b); dropShops(b); } else if (!this.agitCount(b)) dropShops(b);
      return;
    }
    this.announce(1, b, a, loser === a ? 19 : 9);
    this.removeArmyAgits(a); dropShops(a);
  },
  // RMS_ARMY_REMOVEARMYAGIT: 군단의 아지트를 모두 지우고 '전쟁에 져서 아지트를 모두 잃음' 기록 (하루 동안 빌릴 수 없다)
  removeArmyAgits(id) {
    for (const n of Object.keys(this.db.agits)) if (this.db.agits[n].army === id) delete this.db.agits[n];
    this.db.agitLost[id] = Date.now();
  },
  // BreakUpArmy(id, 3): 전쟁에 져서 해산. 기지 주인이었으면 기지를 처음으로 (0x723)
  dissolve(id) {
    const a = this.db.armies[id]; if (!a) return;
    const base = this.isBaseOwner(id), on = this.online(id);
    for (const n of [...this.members(id), a.commander]) this.addSanction(n);
    this.remove(id);
    for (const n of Object.keys(this.db.agits)) if (this.db.agits[n].army === id) delete this.db.agits[n];
    for (const n of Object.keys(this.db.shops)) if (this.db.shops[n].army === id) delete this.db.shops[n];
    if (base) { this.db.base.owner = 0; this.initBase(); }
    for (const w of this.game.worlds.values()) for (const q of w.players.values()) this.msg(q, 0x2b, a.name);
    for (const q of on) this.sendBadge(q);
  },
  // ---- 아지트 전쟁 코드 (tblArmyWarList1 EntranceCode·ManagementCode·WarehouseCode·BulletinCode, InputCodeState 비트 1·2·4·8, 0x10 관리소장)
  codeBits(id) { const w = this.warOf(id); return w ? (w.codeIn || 0) : 0; },
  codeInput(id, mask) { return (this.codeBits(id) & mask) === mask; },                    // IsAgitWarCodeInput ("InputCodeState&%d=%d")
  agitAttackAvailable(id, w) { if (w && w.mapId >= 0xb4 && w.mapId <= 0xbc) return false; const r = this.warOf(id); return !!(r && (r.state === 1 || r.state === 3) && r.kind === 1); }
  ,
  // DoGenerateAgitWarCode 0x41a6a0: 'E'·'M'·'W'·'B' 다음에 0~9·!·@ 여덟 자. 이미 있으면 있는 코드를 다시 우편으로 (RMS_ARMY_INSERTAGITWARCODE)
  agitCodes(p) {
    const id = this.idOf(p.name, true), w = this.warOf(id); if (!w || w.kind !== 1 || !(w.state === 1 || w.state === 3)) return false;
    if (!w.codes) {
      const ch = () => { const c = Math.floor(Math.random() * 12); return c < 10 ? String(c) : c === 10 ? '!' : '@'; };
      const mk = h => h + Array.from({ length: 8 }, ch).join('');
      w.codes = { E: mk('E'), M: mk('M'), W: mk('W'), B: mk('B') }; this.save();
    }
    const fl = w.place > 20 ? w.place - 20 : w.place;
    this.mail(p.name, 'Army Hall Capture Codes', `As requested by Kasham, here are the codes to\ncapture the ${fl}F:\nArmy Hall Entry code:         ${w.codes.E}\nArmy Management code:         ${w.codes.M}\nWarehouse Managment code:     ${w.codes.W}\nBulletin Board Computer code: ${w.codes.B}\nFight bravely and with honor!`);
    return true;
  },
  // 코드 넣기 (ProcessSubmitEnteredCode 0x41a420, 0x79a): 종류 0 = 출입 (E), 1 = 점령 (M·W·B). 맞으면 0x118, 틀리면 0x119
  submitCode(p, kind, code) {
    const id = this.idOf(p.name, true), w = this.warOf(id); if (!w || p.dead) return;
    code = String(code || '').slice(0, 11).toUpperCase(); const h = code[0], bit = { E: 1, M: 2, W: 4, B: 8 }[h];
    if (!bit || (bit === 1 ? kind !== 0 : kind !== 1) || this.codeInput(id, bit)) { this.msg(p, 0x119); return; }
    if (w.kind !== 1 || !w.codes || w.codes[h] !== code) { this.msg(p, 0x119); return; }
    w.codeIn = (w.codeIn || 0) | bit; this.save();
    this.codeEntered(id, bit); if (bit !== 1) this.checkAgitAttack(id);
    this.msg(p, 0x118);
  },
  // BroadcastAgitCodeEntered → 0x71c → ProcessAgitCodeEntered 0x467320: 두 편 모두에게 0x114 (출입)·0x115 (관리)·0x116 (창고)·0x117 (게시판)
  codeEntered(id, bit) {
    const w = this.warOf(id); if (!w) return; const code = { 1: 0x114, 2: 0x115, 4: 0x116, 8: 0x117 }[bit]; if (!code) return;
    for (const x of [id, w.opp]) for (const y of this.warSide(x)) for (const q of this.online(y)) this.msg(q, code);
  },
  // CheckAgitAttackCondition 0x464c10: 코드 넷과 관리소장 (0x1f) 이 다 되면 0x71e → 맵센터 ProcessEndWarAgitAttackSuccess: 막는 쪽이 진다
  checkAgitAttack(id) {
    if (!this.codeInput(id, 0x1f)) return; const w = this.warOf(id); if (!w) return;
    this.endWar(id, w.opp, w.opp);
  },
  // 아지트 맵의 관리소장이 죽음 (CMopServer::Dead 0x478850~): 그 아지트를 공격하는 군단에 0x10
  agitBossDead(mapId) {
    const n = this.agitNo(mapId); if (n <= 0) return; const owner = this.agitOwner(n); if (!owner) return;
    const ow = this.warOf(owner); if (!ow) return; const att = ow.opp, aw = this.warOf(att); if (!aw || aw.kind !== 1 || aw.place !== n) return;
    aw.codeIn = (aw.codeIn || 0) | 0x10; this.save(); this.checkAgitAttack(att);
  },
  // CanEnterAgit 0x403640: 주인 (동맹 포함) 1. 전쟁 중 그곳을 노리는 쪽: 아지트 전쟁은 출입 코드를 넣었으면 2, 기지 전쟁은 2
  canEnter(id, n) {
    if (!(id > 0)) return 0;
    const owner = n === 100 ? this.db.base.owner : this.agitOwner(n);
    if (n === 100 && !(owner > 0)) return (this.db.base.begin || 0) <= Date.now() ? 2 : 3;   // 열린 전쟁 기간이면 맵 130 으로, 아니면 3 (299: 시작 날짜)
    if (!(owner > 0)) return 0;
    if (this.warSide(id).includes(owner)) return 1;
    for (const x of this.warSide(id)) {
      const w = this.warOf(x); if (!w || !(w.state === 1 || w.state === 3) || w.place !== n) continue;
      if (w.kind === 1 || w.kind === 2) return this.codeInput(x, 1) ? 2 : 0;
      if (w.kind === 5 || w.kind === 6) return 2;
    }
    return 0;
  },
  // ---- 기지 점령 (CMapServerServer::ProcessArmyBaseScore 0x445bd0, OnTimer 0x444620 에서 기지 맵일 때)
  //   점수 자리 (GetArmyBaseWarScorePositionKind 0x402170): (48,87,0) (52,87,1) (48,83,0) (53,83,0)
  //   주인이 없을 때 (열린 전쟁, IsArmyBaseAttackingPeriod: ArmyID=0 이고 ControlBeginDate ≤ 지금): 네 자리를 한 군단이 모두 차지하면 그 군단 기지 점수 +1,
  //     180 이상이고 아지트가 있으면 점령 (BroadcastBaseAttackSuccess 0x4672f0 → 0x720 → 맵센터 ProcessEndWarBaseAttackSuccess)
  //   주인이 있을 때: 기지 전쟁 공격 쪽이 네 자리를 모두 차지하면 공격 쪽 전쟁 점수 +1, 180 이상이면 점령 → 막는 쪽이 진다
  baseSpot(p) { const x = p.x, y = p.y, z = p.z | 0; return x === 0x30 && y === 0x57 && z === 0 ? 1 : x === 0x34 && y === 0x57 && z === 1 ? 2 : x === 0x30 && y === 0x53 && z === 0 ? 3 : x === 0x35 && y === 0x53 && z === 0 ? 4 : 0; },
  baseAttacker(id) { const owner = this.db.base.owner; return owner > 0 ? (id !== owner && this.baseAttacking(id)) : (this.db.base.begin || 0) <= Date.now(); },
  baseScoreTick() {
    const w = this.game.worlds.get(131); if (!w) return;
    const owner = this.db.base.owner, held = [0, 0, 0, 0, 0], on = [0, 0, 0, 0, 0], now = Date.now();
    for (const p of w.players.values()) {
      const id = this.idOf(p.name, true); if (!(id > 0) || id === owner || p.dead) continue;
      if (!this.baseAttacker(id)) continue;
      if (w.fxOn(p, 19, now) || w.fxOn(p, 26, now) || w.fxOn(p, 35, now)) continue;
      const k = this.baseSpot(p); if (k < 1) continue;
      if (owner < 1) held[k] = id; else on[k] = 1;
    }
    if (owner < 1) {
      const a = held[1]; if (!(a > 0) || held[2] !== a || held[3] !== a || held[4] !== a) return;
      const r = this.db.armies[a]; if (!r) return; r.baseScore = (r.baseScore || 0) + 1; this.saveSoon();
      if (r.baseScore >= 180 && this.agitCount(a) > 0) this.baseCaptured(a, true);
      return;
    }
    if (!(on[1] && on[2] && on[3] && on[4])) return;
    const att = this.warOf(owner) && this.warOf(owner).opp; if (!(att > 0)) return;
    this.changeScore(att, 1); const aw = this.warOf(att);
    if (aw && aw.score >= 180) this.baseCaptured(att, false);
  },
  // 점령: 열린 전쟁이면 주인이 바뀌고 (ChangeArmyBaseOwner 0 → 군단) 모두에게 0x12a (ProcessEndOpenWarResult 0x466c00, 기지 맵의 다른 사람은 맵 130 으로),
  //   기지 전쟁이면 막는 쪽이 진다
  baseCaptured(id, open) {
    if (!open) { const w = this.warOf(id); if (w) this.endWar(id, w.opp, w.opp); return; }
    this.changeBaseOwner(0, id); const name = this.db.armies[id].name;
    for (const wd of this.game.worlds.values()) for (const q of wd.players.values()) if (this.idOf(q.name, true) > 0) this.msg(q, 0x12a, name);
    const bw = this.game.worlds.get(131), d = this.defPos(130);
    if (bw && d) for (const q of [...bw.players.values()]) if (this.idOf(q.name, true) !== id) this.game.gotoMap(q, 130, d[0], d[1]);
  },
  // 지뢰·독가스 (ProcessBaseDefenseSystem 0x402070, 이동 0x468aaf): 기지를 공격하는 군단원이 그 칸을 밟으면 터지고 없어진다.
  //   지뢰(0x3e) 는 둘레 4 칸에 100만, 독가스(0x3f) 는 8 칸에 50만 (GetAttack 0x4101f0) — 그 안의 사람에게
  baseStep(p) {
    const w = p.world; if (!w || w.mapId !== 131) return;
    const id = this.idOf(p.name, true); if (!(id > 0) || !this.baseAttacker(id)) return;
    const G = this.baseGuards(), g = Object.values(G).find(o => (o.kind === 0x3e || o.kind === 0x3f) && o.x === p.x && o.y === p.y); if (!g) return;
    delete G[g.no]; this.saveSoon();
    const r = g.kind === 0x3e ? 4 : 8, dmg = g.kind === 0x3e ? 1000000 : 500000;
    for (const q of [...w.players.values()]) {
      if (q.dead || Math.abs(q.x - g.x) > r || Math.abs(q.y - g.y) > r) continue;
      q.hp = Math.max(0, q.hp - dmg); w.near(q, { t: 'hp', id: q.id, hp: q.hp }); this.game.sendStat(q);
      if (q.hp <= 0) w.killPlayer(q);
    }
  },
  // 멤버에게 가기 (ProcessWarpToMember 0x41a010, 0x784): 군단장은 아무 군단원에게, 부대장은 자기 부대원에게만 (아니면 0xdd).
  //   지금 맵이 못 쓰는 맵이면 0xc3. 상대 쪽 (0x278 → 0x470e5b): 상대 맵이 못 쓰는 맵이거나 맵 묶음이 다르면 0xc1, 아니면 그 자리로 (0x279)
  warpToMember(p, name) {
    name = String(name || '').trim().slice(0, 16);
    const id = this.idOf(p.name, true); if (!(id > 0)) { this.msg(p, 0xf1); return; }
    if (!name || name === p.name) return;
    const cmd = this.db.armies[id].commander === p.name, lt = this.db.subs[p.name] && this.db.subs[p.name].army === id;
    if (!cmd && !lt) { this.msg(p, 0xf1); return; }
    if (this.idOf(name, true) !== id) { this.msg(p, 0xdb); return; }
    const NO = m => [0x29, 0x2a, 0x4e, 0x44, 0xb3].includes(m) || (m > 0x2f && m < 0x44) || (m > 0x6d && m < 0x82) || (m > 0x81 && m < 0x84) || (m > 0x57 && m < 0x5d);
    if (p.world.moveSkillOff || NO(p.world.mapId)) { this.msg(p, 0xc3); return; }   // +0x3548 (운영자 워프 금지)
    if (!cmd) { const mm = this.db.members[name]; if (!mm || mm.sub !== p.name) { this.msg(p, 0xdd); return; } }
    const q = this.game.findOnline(name); if (!q) return;
    const grp = m => (m < 0x6d || (m > 0x88 && m < 0xb1)) ? 1 : 0;
    if (NO(q.world.mapId) || grp(q.world.mapId) !== grp(p.world.mapId)) { this.msg(p, 0xc1); return; }
    this.game.gotoMap(p, q.world.mapId, q.x, q.y);
  },
  // ---- 군단 상점 (tblArmyShopList1: 상점 1~24, 군단, 세율, 세율 바꾼 때, 모인 돈)
  canBeShopOwner(p, n) {
    const id = this.idOf(p.name, true); if (!(id > 0) || n < 1 || n > 24 || this.db.shops[n]) return false;
    if (this.db.armies[id].commander !== p.name) return false;
    if (Object.values(this.db.shops).some(s => s.army === id)) return false;
    return this.agitCount(id) > 0 && !this.isBaseOwner(id);
  },
  // BeShopOwner → RMS_ARMY_BEGINCONTROLARMYSHOP: 빈 상점이고 군단장이면 그 군단 것 (세율 0, 세율은 바로 바꿀 수 있게 2001-1-1) → 0x11d (상점 번호)
  beShopOwner(p, npc) {
    const n = npc ? npc.event - 50 : 0; if (n < 1 || n > 24 || this.db.shops[n]) return;
    const id = this.idOf(p.name, true); if (!(id > 0) || this.db.armies[id].commander !== p.name) return;
    this.db.shops[n] = { army: id, tax: 0, gain: 0, begin: Date.now(), changed: new Date(2001, 0, 1).getTime() }; this.save();
    this.msg(p, 0x11d, n);
  },
  shopOfNpc(npc) { return npc && npc.event >= 51 && npc.event <= 74 ? npc.event - 50 : 0; },
  shopTaxRate(n) { const s = n && this.db.shops[n]; return s && this.db.armies[s.army] ? s.tax : 0; },   // GetArmyShopTax (주인이 없으면 0)
  // 사는 사람에게 붙는 세율 (0x4292c2~0x429353): 주인 군단이면 0, 같은 진영 군단이면 절반, 다른 진영 군단이면 두 배, 군단이 없으면 그대로
  shopTaxFor(p, n) {
    let tax = this.shopTaxRate(n); if (!(tax > 0) || tax > 100) return 0;
    const me = this.idOf(p.name, true); if (!(me > 0)) return tax;
    const owner = this.db.shops[n].army; if (owner === me) return 0;
    return (this.db.armies[me] || {}).camp === (this.db.armies[owner] || {}).camp ? Math.trunc(tax / 2) : tax * 2;
  },
  // 세금 몫 (0x429d96~0x429f1f): 기지 주인이 없으면 모두 상점 몫, 상점 주인이 기지 주인과 같은 진영이면 10%, 다르면 30% 를 기지 몫으로 (AddArmyBaseGain), 나머지는 상점 몫 (AddArmyShopGain)
  shopGain(n, amount) {
    const s = this.db.shops[n]; if (!s || !(amount > 0)) return;
    const base = this.db.armies[this.db.base.owner], camp = base ? base.camp : 0;
    if (camp) { const cut = Math.floor(amount * (camp === (this.db.armies[s.army] || {}).camp ? 10 : 30) / 100); amount -= cut; this.addBaseGain(cut); }
    // RMS_ARMY_ADDARMYSHOPGAIN: 100만을 넘으면 SENDARMYSHOPGAIN 을 100만이 안 될 때까지
    s.gain = (s.gain || 0) + amount;
    if (s.gain > 1000000) while (s.gain >= 1000000 && this.sendShopGain(n));
    this.saveSoon();
  },
  // RMS_ARMY_SENDARMYSHOPGAIN: 군단장에게 'ShopOwner' 의 'Pay Shop Tax' 우편 (돈 100만), 1000분의 1 로 특수 아이템 하나 더
  sendShopGain(n) {
    const s = this.db.shops[n], a = s && this.db.armies[s.army]; if (!a || s.gain < 1000000) return false;
    const text = `Hello.  I am the ${SHOP_OWNER[n - 1]}\nI have sent you the earnings from the shop\nfor protecting it.  Please continue use your\nstrength to protect the shop.`;
    const items = [{ k: 5, i: 0, n: 1000000 }]; if (Math.floor(Math.random() * 1000) >= 999) items.push(this.gainBonusItem());
    this.game.mail.deliver(a.commander, 'ShopOwner', 'Pay Shop Tax', text, items);
    s.gain -= 1000000; return true;
  },
  // RMS_ARMY_ADDARMYBASEGAIN / SENDARMYBASEGAIN: 기지 주인이 있을 때만 쌓이고, 1000만 마다 'Shop and Army hall tax payment' (1000분의 2 로 특수 아이템)
  addBaseGain(amount) {
    const b = this.db.base; if (!(b.owner > 0) || !(amount > 0)) return;
    b.gain = (b.gain || 0) + amount;
    if (b.gain > 1000000) while (b.gain >= 1000000 && this.sendBaseGain());
    this.saveSoon();
  },
  sendBaseGain() {
    const b = this.db.base, a = this.db.armies[b.owner]; if (!a || b.gain < 10000000) return false;
    const items = [{ k: 5, i: 0, n: 10000000 }]; if (Math.floor(Math.random() * 1000) >= 998) items.push(this.gainBonusItem());
    this.game.mail.deliver(a.commander, 'ArmyAdmin', 'Shop and Army hall tax payment', 'Hello, I am the Army Administrator. \nI am sending  you a portion of the tax from your\nArmy hall and shop rent.', items);
    b.gain -= 10000000; return true;
  },
  gainBonusItem() { return { k: 6, i: [1, 2, 10, 11, 15, 24, 26, 28][Math.floor(Math.random() * 8)], n: 4 }; },   // tblSpecialItem1 (종류 6, 내구 4) 을 그 우편에
  // 상점 전쟁 점수와 떠돌이 전쟁 점수 (CUser::OnTimer 0x43df1c~0x43dffb): 기지 점수와 같은 효과 19·26·35 가 없을 때,
  //   상점 전쟁(종류 3·4, 상태 1·3) 중인 군단(동맹 포함) 사람이 그 상점 NPC 곁 (IsShopArmyWarPointPos 0x401b00: 칸 거리 + 층 보정 < 5) 에 있으면 1초마다 +5,
  //   아니면 보통 전쟁(종류 0) 중이고 진영 맵(47·109) 에 있으면 30초마다 +1. 대전장 맵(0xb4~0xbc) 은 빼고
  pointTick(ms) {
    const now = Date.now();
    for (const w of this.game.worlds.values()) {
      if (w.mapId >= 0xb4 && w.mapId <= 0xbc) continue;
      for (const p of w.players.values()) {
        const id = this.idOf(p.name, true); if (!(id > 0) || p.dead) continue;
        if (w.fxOn(p, 19, now) || w.fxOn(p, 26, now) || w.fxOn(p, 35, now)) continue;
        const side = this.warSide(id);
        if (this.atShopPoint(p, side)) {
          p.warAcc = (p.warAcc || 0) + ms; if (p.warAcc < 1000) continue;
          const k = Math.floor(p.warAcc / 1000); p.warAcc %= 1000; this.changeScore(id, k * 5);
        } else if ((w.mapId === 47 || w.mapId === 109) && side.some(x => { const r = this.warOf(x); return r && r.kind === 0 && (r.state === 1 || r.state === 3); })) {
          p.warAcc = (p.warAcc || 0) + ms; if (p.warAcc < 30000) continue;
          const k = Math.floor(p.warAcc / 30000); p.warAcc %= 30000; this.changeScore(id, k);
        }
      }
    }
  },
  atShopPoint(p, side) {
    let n = 0;
    for (const x of side) { const r = this.warOf(x); if (r && (r.kind === 3 || r.kind === 4) && (r.state === 1 || r.state === 3)) { n = r.place; break; } }
    if (!(n > 0 && n < 25)) return false;
    const npc = p.world.npcs.find(q => q.event === 50 + n); if (!npc) return false;   // 상점 NPC 의 지금 자리 (SetNPCPos, 그 NPC 가 있는 맵에서)
    const pz = p.z | 0, nz = npc.z | 0, d = Math.max(Math.abs(npc.x - p.x), Math.abs(npc.y - p.y));
    const pen = nz !== pz && ((nz === 0 && p.x > npc.x && p.y > npc.y) || (pz === 0 && npc.x > p.x && npc.y > p.y)) ? 1 : 0;
    return d + pen < 5;
  },
};
