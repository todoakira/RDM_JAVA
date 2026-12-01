'use strict';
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

  // 전쟁 관리 (0x748 → 0x749): 군단장만. 전쟁 중인지 알린다
  warManage(p) {
    const id = this.idOf(p.name, true), a = this.db.armies[id];
    if (!a || a.commander !== p.name) { this.msg(p, 0x1e); return; }
    p.send({ t: 'army', w: 'warmanage', inWar: this.inWar(id) ? 1 : 0 });
  },
  // 선포할 군단 목록 (0x7b0 → 0x7b1, GetAllArmyName: 내 군단 말고)
  warTargets(p) {
    const id = this.idOf(p.name, true); if (!(id > 0)) return;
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
    // 공격 쪽을 첫째로 (0x4021a0~: 종류 2·4·6 이 앞이면 뒤바꾼다)
    let [x, y] = [a, b]; const kx = this.warOf(x).kind; if (kx === 2 || kx === 4 || kx === 6) [x, y] = [b, a];
    const kind = this.warOf(x).kind;
    if (kind === 0) this.resultNormal(x, y, loser); else if (kind === 1) this.resultAgit(x, y, loser);
    else if (kind === 3) this.resultShop(x, y, loser); else if (kind === 5) this.resultBase(x, y, loser);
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
};
