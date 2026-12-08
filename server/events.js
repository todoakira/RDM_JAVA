'use strict';
// 이벤트 대본: NPC 대사, 초보 안내, 퀘스트 흐름.
// 원본: 서버 Data/Event/EventScript.res (원본 표 Data/Event/work/EventScript.txt) → tools/event_script.py → data/event_script.json
//   이벤트마다 [맵 번호(60000 = 어느 맵이나), 랜덤, 단계들], 단계마다 [S/C, 발생조건, 클라이언트 행동, 서버 행동]
//
// 서버 동작 (svMapServer.exe):
//  - 단계 진행: 서버 행동을 하고 다음 단계로. "Jmp n" 이면 n 칸 뒤로. 끝을 넘으면 0 단계로 돌아가 다시 시작할 수 있다 (CMapServerClient::EventStepDone 0x425000)
//  - 다음 단계 조건이 "Timeout n" 이면 n × 1000ms 뒤에 저절로 진행 (0x4250f8, CExtraServer::EventStepDone 0x406af2)
//  - 그 밖의 조건은 그 일이 일어날 때 확인: AppearAt(맵에 들어올 때 그 네모 안, ProcessRegisterUser 0x424646), BuyItem, KillMonster, 퀘스트 이름 등
//  - C 단계(Key, Walk, Run, Turn, Chat)는 클라이언트가 알린다
//  - 선택지: GetUserResponseByCode a b … 를 보여 주고, 고른 번호 k(1부터)에 따라 지금 단계 + (k−1) 의 UserResponse 단계로 간다 (ProcessInformUserSelection 0x428c90)
//  - 랜덤 이벤트(랜덤=1)는 맵 쪽(CExtraServer)이 돌린다. 단계를 차례대로가 아니라 무작위로 고르고, 그 단계의 Timeout 뒤에 그 줄을 말한다 (0x406a16~0x406a3f)
//  - 대사 번호는 Message.ctf 의 0/7 묶음. ChatOneByCode 는 그 사람에게만, ChatAllByCode 는 NPC 주변 모두에게 (SendRectChatByCodePacket)
const fs = require('fs');
const path = require('path');

const ANY_MAP = 60000;
const read = (...p) => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8')); } catch { return null; } };
const SCRIPT = (read('data', 'event_script.json') || { events: [] }).events;
const MSG = read('assets', 'messages.json') || {};
const line = code => (MSG[0] && MSG[0][7] && MSG[0][7][code]) || '';

const words = s => String(s || '').trim().split(/\s+/).filter(Boolean);
const acts = s => String(s || '').split('&').map(x => x.trim()).filter(Boolean);
const firstWord = s => words(s)[0] || '';

class Events {
  constructor(world) {
    this.w = world;
    // 이 맵의 랜덤 이벤트 (CExtraServer)
    this.ambient = SCRIPT.map((e, i) => ({ e, i })).filter(x => x.e.random === 1 && x.e.map === world.mapId).map(x => ({ ...x, step: 0, at: 0 }));
  }
  // 이 맵에서 그 사람에게 걸릴 수 있는 이벤트 번호들
  personal() { return SCRIPT.map((e, i) => i).filter(i => SCRIPT[i].random !== 1 && (SCRIPT[i].map === this.w.mapId || SCRIPT[i].map === ANY_MAP)); }
  stepOf(p, i) { return (p.ev ||= {})[i] || 0; }
  cond(i, k) { const s = SCRIPT[i].steps[k]; return s ? s.cond : ''; }

  // ---------- 맵 쪽 랜덤 대사 ----------
  tickAmbient(now) {
    if (!this.w.players.size) return;
    for (const a of this.ambient) {
      if (a.at === 0) { this.ambientNext(a, now); continue; }
      if (now < a.at) continue;
      const s = a.e.steps[a.step];
      if (s && s.s) this.serverActions(null, a.i, s.server, null);
      this.ambientNext(a, now);
    }
  }
  ambientNext(a, now) {
    a.step = Math.floor(Math.random() * a.e.steps.length);   // rand() % 단계 수
    const c = words(a.e.steps[a.step].cond);
    a.at = now + (c[0] === 'Timeout' ? Number(c[1]) * 1000 : 1000);
  }

  // ---------- 사람 쪽 ----------
  // 지금 단계의 조건 첫 낱말이 name 이고 check(나머지 낱말)가 맞으면 진행한다
  trigger(p, name, check = () => true, fromClient = false, after = null, npc = null) {
    for (const i of this.personal()) {
      const k = this.stepOf(p, i), st = SCRIPT[i].steps[k]; if (!st) continue;
      if ((st.s === 1) === fromClient) continue;               // S 단계는 서버가, C 단계는 클라이언트가 알린다
      const c = words(st.cond); if (c[0] !== name || !check(c.slice(1))) continue;
      if (npc) (p.evNpc ||= {})[i] = npc;
      this.run(p, i, k);
      if (after) after();
    }
  }
  // 한 단계 실행: 클라이언트 행동과 서버 행동을 하고 다음 단계로
  run(p, i, k, npc) {
    const st = SCRIPT[i].steps[k]; if (!st) return;
    for (const a of acts(st.client)) p.send({ t: 'evui', act: a });
    const jump = this.serverActions(p, i, st.server, npc || (p.evNpc && p.evNpc[i]));
    this.stepDone(p, i, jump);
  }
  stepDone(p, i, jump = 1, now = Date.now()) {
    const n = SCRIPT[i].steps.length;
    let k = this.stepOf(p, i) + (jump > 0 ? jump : 1);
    if (k >= n) k = 0;
    p.ev[i] = k;
    (p.evAt ||= {}); delete p.evAt[i];
    if (k === 0) { if (p.evNpc) delete p.evNpc[i]; return; }
    const c = words(this.cond(i, k));
    if (c[0] === 'Timeout') p.evAt[i] = now + Number(c[1]) * 1000;
  }
  // 시간 조건이 찬 사람 단계 진행 (CMapServerClient::OnTimer)
  tickPlayer(p, now) {
    if (!p.evAt) return;
    for (const i in p.evAt) if (now >= p.evAt[i]) { const k = this.stepOf(p, i); delete p.evAt[i]; if (SCRIPT[i] && SCRIPT[i].steps[k] && SCRIPT[i].steps[k].s) this.run(p, Number(i), k); }
  }
  // 선택지 고름 (ProcessInformUserSelection)
  choose(p, i, choice) {
    i = Number(i); choice = Math.floor(Number(choice));
    if (!SCRIPT[i] || !(choice >= 1)) return;
    const k = this.stepOf(p, i) + choice - 1;
    if (firstWord(this.cond(i, k)) !== 'UserResponse') return;
    p.ev[i] = k; this.run(p, i, k);
  }
  // 맵에 들어왔을 때만: AppearAt x1 y1 x2 y2 (ProcessRegisterUser 0x424646~0x4247ba). 원작에서 이 낱말을 보는 곳은 여기 하나뿐이라 걷는 동안에는 보지 않는다.
  //   네모는 RECT(x1,y1,x2,y2) 로 PtInRect: x1 ≤ x < x2, y1 ≤ y < y2
  entered(p) { this.trigger(p, 'AppearAt', ([x1, y1, x2, y2]) => p.x >= +x1 && p.x < +x2 && p.y >= +y1 && p.y < +y2); }
  bought(p, k, i, n) { this.trigger(p, 'BuyItem', ([a, b]) => +a === k && +b === i); }
  // 몬스터 이름표는 "+이름_n" (n 은 맵의 몬스터를 불러온 순서, CMopServer::LoadMop 0x4772f3).
  // 에스퍼·첩보대장은 그 퀘스트 차례일 때만 진행되고, 진행한 뒤 이야기 퀘스트 시작 조건을 다시 본다 (CMopServer::Dead 0x479140~0x4792e1)
  killed(p, sid, mob) {
    const S = this.w.game.story, R = require('./story').ready, G = this.w.game.groups;
    // 첩보대장은 그룹으로 잡으면 근처 멤버 모두가 진행한다 (GroupShareCaptainQuest 0x4620b0)
    const who = sid.includes('첩보대장') && p.group && mob ? G.players(G.of(p)).filter(q => q.world === this.w && !q.dead && this.w.inMgmt(mob, q)) : [p];
    for (const q of who) this.trigger(q, 'KillMonster', ([nm]) => {
      if (nm !== sid) return false;
      if (sid.includes('첩보대장')) return R.captain(q);
      if (sid.includes('에스퍼')) return R.esper(q);
      return true;
    }, false, () => S.checkAndStart(q));
  }
  // 이름 붙은 조건(GoGoQuest, KasamQuest1 …)을 지금 단계로 가진 이벤트를 모두 진행 (DoProperEvent 0x410410)
  named(p, name, npc) { this.trigger(p, name, () => true, false, null, npc); }
  // 지금 단계(서버 쪽)의 조건 첫 낱말이 name 인 이벤트가 있는지 (ProcessUseBonus 0x43886b~0x438930)
  waiting(p, name) { return this.personal().some(i => { const st = SCRIPT[i].steps[this.stepOf(p, i)]; return st && st.s === 1 && words(st.cond)[0] === name; }); }
  line(c) { return line(c); }
  // 종류 41 NPC: 그 이벤트를 처음 단계로 되돌리고, 첫 조건이 EventTriggered 면 바로 진행 (ProcessEvent 0x421e60)
  startAt(p, i, npc) {
    if (!SCRIPT[i] || !(SCRIPT[i].map === this.w.mapId || SCRIPT[i].map === ANY_MAP)) return;
    (p.ev ||= {})[i] = 0;
    if (firstWord(this.cond(i, 0)) === 'EventTriggered') { (p.evNpc ||= {})[i] = npc; this.run(p, i, 0); }
  }
  // 클라이언트가 알리는 C 조건 (Key 코드, Walk, Run, Turn, Chat)
  client(p, name, arg) { if (['Key', 'Walk', 'Run', 'Turn', 'Chat'].includes(name)) this.trigger(p, name, a => name !== 'Key' || +a[0] === +arg, true); }

  // 서버 행동. 돌려주는 값은 다음 단계까지 건너뛸 칸 수
  serverActions(p, i, text, npc) {
    let jump = 0;
    for (const a of acts(text)) {
      const w = words(a), cmd = w[0];
      if (cmd === 'Jmp') { if (Number(w[1]) > 0) jump += Number(w[1]); }   // 여러 번이면 더한다, 0 이하면 1 (0x42639b, 0x4280cc)
      else if (cmd === 'ChatOneByCode' || cmd === 'ChatAllByCode') {
        let text = line(w[2]);
        // 보조 퀘스트 특수 대사: 목표·보상을 정하고 %s 를 채운다 (0x88 0x8c 0x8d 0x8f 0x91 0x95 0x96)
        if (cmd === 'ChatOneByCode' && p && this.w.game.subq.isSpecial(Number(w[2]))) {
          const r = this.w.game.subq.chatText(p, Number(w[2]));
          if (r && r.end) { jump += 100; continue; }                   // 0x95 에서 NPC 를 못 고르면 대본을 끝낸다
          if (r === null) continue;
          text = r;
        }
        const who = this.npcByRef(w[1], npc); if (!text) continue;
        const msg = { t: 'chat', id: who ? who.id : 0, name: who ? who.name : (w[1] || '').replace(/^\+/, '').replace(/_\d+$/, ''), text, npc: 1 };
        if (cmd === 'ChatOneByCode' && p) p.send(msg); else if (who) this.w.near(who, msg); else if (p) p.send(msg);
      } else if (cmd === 'GetUserResponseByCode' && p) {
        let codes = w.slice(1, 6).map(Number);
        // 보기 281·282·283 은 이야기 진행에 따라 줄어든다: 0x8 전이면 하나, 0x400 전이면 둘 (0x426300)
        if (codes.length === 3 && codes[0] === 0x119 && codes[1] === 0x11a && codes[2] === 0x11b) {
          if (!((p.story || 0) & 8)) codes = codes.slice(0, 1); else if (!((p.story || 0) & 0x400)) codes = codes.slice(0, 2);
        }
        // 보기가 하나이고 그것이 665(지구행 우주선)·682~687(귀환·천공도시 이동) 이면, 맵에 종류 0x54 몬스터가 살아 있을 때
        //   보기를 띄우지 않고 0xcf 를 보낸 뒤 이 줄의 나머지 동작을 그만둔다 (0x4267ff~0x42682f, 0x428103~0x42814c, 0x476e20)
        if (codes.length === 1 && (codes[0] === 0x299 || (codes[0] >= 0x2aa && codes[0] <= 0x2af)) && [...this.w.mobs.values()].some(m => m.s && m.s.kind === 0x54)) {
          this.w.game.story.msg(p, 0xcf); return 1;
        }
        p.send({ t: 'ask', ev: i, options: codes.map(c => line(c)) });
      } else if (cmd === 'Move' && p) {
        const dst = this.w.game.world(Number(w[1]));
        if (dst && require('./world').mapQuestOk(this.w.game, p, p.world.mapId, dst.mapId)) { const from = p.world; from.leave(p); dst.enter(p, Number(w[2]), Number(w[3])); }   // SendChangeMapPacket 의 이야기 조건 (0x425800)
      }
      else if (cmd === 'BeginRandEvent' && p) {                      // 번호 중 하나를 골라, 그 이벤트의 지금 조건이 EventTriggered 면 진행 (DoEventIfProper)
        const ids = w.slice(1).map(Number).filter(x => x >= 0); if (!ids.length) continue;
        const j = ids[Math.floor(Math.random() * ids.length)];
        if (SCRIPT[j] && (SCRIPT[j].map === this.w.mapId || SCRIPT[j].map === ANY_MAP) && firstWord(this.cond(j, this.stepOf(p, j))) === 'EventTriggered') { (p.evNpc ||= {})[j] = npc; this.run(p, j, this.stepOf(p, j)); }
      }
      else if (/^BeginSubQuest[123]$/.test(cmd) && p) this.w.game.subq.begin(p, Number(cmd.slice(-1)));
      else if (cmd === 'StopSubQuestAndResume' && p) this.w.game.subq.stopAndResume(p);
      else if (cmd === 'TryMakeMysteryPill' && p) this.w.game.tryMakeMysteryPill(p);
      // 군단 상점 차지 대본 (ArmyShopQuest): OpenShop 은 그 NPC 의 상점, BeShopOwner 는 BeginCotrolEmptyArmyShop (DoEventServerAction 0x428050~ → 0x11d)
      else if (cmd === 'OpenShop' && p && npc) { const ge = this.w.game.gEvents[npc.event]; if (ge && this.w.game.shops[ge[1]]) this.w.game.openShop(p, ge[1], npc); }
      else if (cmd === 'BeShopOwner' && p) this.w.game.army.beShopOwner(p, npc);
      else if (p && this.w.game.story.action(p, cmd, w)) { /* 퀘스트 행동 */ }
      // DoEventServerAction (0x425f80): BreakGroup → ProcessLeaveGroup(0,0) 0x42671c, OpenDoctor → SendOpenDoctorPacket 0x426f7b,
      //   InitBonus → 초기화 횟수(+0x416c)가 남았으면 하나 줄이고 InitBonusPoint (0x426f11~0x426f5b). 그 횟수는 DB(GetBonusInitCount)에서 오고
      //   우리 판에는 늘리는 길이 없어 0 이다 (조건 WantToInitBonus 도 원작 서버에서 거는 곳이 없다)
      else if (cmd === 'BreakGroup' && p) this.w.game.groups.leave(p);
      else if (cmd === 'OpenDoctor' && p) p.send({ t: 'doctor' });
      else if (cmd === 'InitBonus' && p) { if ((p.bonusInit || 0) > 0) { p.bonusInit--; this.w.game.initBonusPoint(p); } }
    }
    return jump > 0 ? jump : 1;
  }
  // "+이름" 은 그 맵의 그 이름 NPC, "%NPCID" 는 이벤트를 건 NPC
  // "+첩자_0" 처럼 몬스터 이름표일 수도 있다 (대본 18: 첩자가 말한다)
  npcByRef(ref, npc) {
    if (ref === '%NPCID') return npc || null;
    const name = String(ref || '').replace(/^\+/, '');
    return this.w.npcs.find(n => n.name === name) || [...this.w.mobs.values()].find(m => m.sid === ref) || null;
  }
}
module.exports = { Events, SCRIPT, line };
