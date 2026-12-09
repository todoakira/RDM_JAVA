'use strict';
// 레드문 JS 서버: 정적 파일 제공(HTTP) + 실시간 통신(WebSocket)
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const { Game, CFG } = require('./world');

const PORT = Number(process.env.PORT) || 3000;
const ROOT = path.join(__dirname, '..');
const MIME = { '.wav': 'audio/wav', '.mid': 'audio/midi', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png' };

const server = http.createServer((req, res) => {
  let u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (u === '/') u = '/index.html';
  const base = u.startsWith('/assets/') || u === '/data/skills.json' || u === '/data/dye.json' ? ROOT : path.join(ROOT, 'public');   // 기술 정보는 클라이언트도 쓴다 (원작 클라이언트도 skill00.rmi 를 읽는다). 염색 색표도 클라이언트 것 (0x1009a6e0)
  const file = path.normalize(path.join(base, u));
  if (!file.startsWith(base + path.sep)) { res.writeHead(403).end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404).end('not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': u.startsWith('/assets/') ? 'public, max-age=86400' : 'no-cache' });
    res.end(data);
  });
});

const game = new Game();
const wss = new WebSocketServer({ server, maxPayload: 2048 });

wss.on('connection', ws => {
  let player = null, acct = null, msgCount = 0, windowStart = Date.now();
  const pending = {};   // 이번 연결에서 만든 새 캐릭터의 직업·시작 위치
  const send = m => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
  ws.on('message', raw => {
    // 과도한 전송 차단: 1초에 20개까지
    const now = Date.now();
    if (now - windowStart > 1000) { windowStart = now; msgCount = 0; }
    if (++msgCount > 20) return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (!player) {
      // 로그인 → 캐릭터 세 칸 → 고르기 (server/account.js, 원작 svIP.exe CIPClient)
      const A = game.accounts, err = (code, args) => send({ t: 'lerr', code, args: args || [] });
      if (m.t === 'login') {
        const r = A.login(m.id, m.pw, !!m.create); if (r.code !== undefined) { err(r.code); return; }
        acct = r.id; send({ t: 'chars', list: A.list(acct) }); return;
      }
      if (!acct) return;
      if (m.t === 'newchar') {
        const r = A.newChar(acct, m.slot | 0, m.name); if (r.code !== undefined) { err(r.code); return; }
        const col = v => Number.isInteger(v) && v >= 0 && v < 30 ? v : 255;
        pending[A.db[acct].chars[r.slot]] = { chr: Number.isInteger(m.chr) && m.chr >= 0 && m.chr <= 8 ? m.chr : 1, beginner: !!m.beginner, hair: col(m.hair), cloth: col(m.cloth) };
        send({ t: 'chars', list: A.list(acct) }); return;
      }
      if (m.t === 'chpw') { const r = A.changePw(acct, m.old, m.pw); if (r.code !== undefined) { err(r.code, r.args); return; } send({ t: 'chpwok' }); return; }
      if (m.t === 'delchar') { const r = A.delChar(acct, m.slot | 0, m.pw); if (r.code !== undefined) { err(r.code, r.args); return; } send({ t: 'chars', list: A.list(acct) }); return; }
      if (m.t !== 'select') return;
      const name = A.db[acct] && A.db[acct].chars[m.slot | 0]; if (!name) return;
      if (game.isOnline(name)) { err(8); return; }
      if (game.gm.sanctioned(name)) { err(27); return; }   // 캐릭터 사용 제재 (CUserSanctionList, 0/1/27)
      const fresh = !A.oldSave(name), pd = pending[name] || { chr: 1, beginner: true };
      player = game.join(name, send, A.db[acct].auth, fresh ? pd.chr : 1, fresh && pd.beginner, fresh && pd.hair !== undefined ? { hair: pd.hair, cloth: pd.cloth } : null); game.save(player);
      game.mail.login(player); game.army.sendBadge(player); game.sendQuickSkill(player); game.story.sendInfo(player, false); game.story.checkAndStart(player);
      console.log(`[입장] ${name} (#${player.id}) 계정 ${acct}, 접속자 ${game.online}명`);
      return;
    }
    const world = player.world;
    player.pktAt = Date.now(); player.idle = 0;                        // 쉬는 시계·상태를 푼다 (RequestPacket 0x40b747)
    // 거래 중에는 아이템을 쓰거나 옮길 수 없다 (0/2/0xa0, ProcessMoveItem 0x42f660 등)
    if (player.trade && ['use', 'unequip', 'qput', 'qget', 'quse', 'buy', 'sell', 'pickup', 'bankput', 'bankget', 'bankmoney', 'exchsell', 'exchbuy', 'talk'].includes(m.t)) { game.story.msg(player, 0xa0); return; }
    if (m.t === 'leave') { world.askLeave(player); return; }        // 나가기 (ProcessAskLeaveMap 0x7c)
    if (m.t === 'move') world.moveTo(player, m.x, m.y, m.z, m.run);
    else if (m.t === 'turn') world.turn(player, m.x | 0, m.y | 0, m.z ? 1 : 0);
    else if (m.t === 'attack') world.attackCmd(player, m.id, m.run, !!m.stay);
    else if (m.t === 'pkmode') game.pk.change(player, !!m.on);         // TAB (ProcessChangePKMode)
    else if (m.t === 'jail') game.pk.moveJail(player, !!m.leave);      // 교도관 (ProcessMoveJail)
    else if (m.t === 'evsel' && m.ev === -20) world.exchPick(player, Math.floor(Number(m.k)));   // 거래소주인 갈림길 (우리가 덧붙임)
    else if (m.t === 'evsel') world.script.choose(player, m.ev, m.k);                    // 이벤트 선택지
    else if (m.t === 'evc') world.script.client(player, String(m.name), m.arg);         // 클라이언트가 알리는 이벤트 조건
    else if (m.t === 'revive') world.reviveAnswer(player, !!m.yes);
    else if (m.t === 'mvskill') world.moveSkillAnswer(player, Number(m.kind), m.text);
    else if (m.t === 'recall') world.recallAnswer(player, !!m.yes);
    else if (m.t === 'board') game.board.handle(player, m);
    else if (m.t === 'regskill') game.registerSkill(player, m.kind | 0, Number(m.id));   // 빠른 창 기술 칸 (ProcessRegisterSkill)
    else if (m.t === 'skill' && m.x !== undefined) world.warpCmd(player, Number(m.sk), Number(m.x), Number(m.y), Number(m.z));
    else if (m.t === 'skill') { if (m.id) world.skillCmd(player, Number(m.sk), m.id, m.run); else world.selfSkillCmd(player, Number(m.sk)); }
    else if (m.t === 'gcreate') game.groups.create(player);
    else if (m.t === 'ginvite') game.groups.invite(player, m.name);
    else if (m.t === 'gjoin') game.groups.join(player, String(m.leader || ''), !!m.ok);
    else if (m.t === 'gleave') game.groups.leave(player, m.name ? String(m.name) : null);
    else if ((m.t === 'gchat' || m.t === 'whisper' || (m.t === 'chat' && !String(m.text || '').trim().startsWith('`')) || m.t === 'wchat' || (m.t === 'army' && (m.a === 'chat' || m.a === 'achat'))) && !game.gm.canChat(player)) return;   // 벙어리·모두 벙어리 (ProcessChat 0x441070)
    else if (m.t === 'gchat') game.groups.chat(player, m.text);
    else if (m.t === 'qput') game.quickPut(player, m.slot | 0);
    else if (m.t === 'qget') game.quickGet(player, m.q | 0);
    else if (m.t === 'quse') game.quickUse(player, m.q | 0);
    else if (m.t === 'shout') world.shout(player, m.text);
    else if (m.t === 'wchat') game.army.wchat(player, m.text);
    else if (m.t === 'whisper') world.whisper(player, m.to, m.text);
    else if (m.t === 'whisperfail') { const q = game.findOnline(String(m.from || '')); if (q && q !== player) q.send({ t: 'whisperfail', name: player.name }); }   // 받는 쪽이 거부함 (ProcessWhisperFailed)
    else if (m.t === 'tradeask') game.trades.ask(player, m.name);
    else if (m.t === 'tradeans') game.trades.answer(player, String(m.from || ''), !!m.ok);
    else if (m.t === 'tradeadd') game.trades.add(player, String(m.where || ''), m.slot | 0, m.n);
    else if (m.t === 'tradeok') game.trades.ok(player);
    else if (m.t === 'tradecancel') game.trades.cancel(player);
    else if (m.t === 'army') {                                                         // 군단 (패킷 0x70a~0x796)
      const A = game.army, a = String(m.a || '');
      if (a === 'reserves') A.reserveList(player, m.like); else if (a === 'reservetry') A.reserveTry(player);
      else if (a === 'reservenew') A.reserveCreate(player, m.name, m.notice); else if (a === 'reserveinfo') A.reserveInfo(player, m.name);
      else if (a === 'reservejoin') A.reserveJoin(player, m.commander); else if (a === 'reservebreak') A.reserveBreak(player, m.commander);
      else if (a === 'try') A.armyTry(player); else if (a === 'create') A.armyInfo(player, m.name, m.password, m.mark);
      else if (a === 'invite') A.invite(player, m.name); else if (a === 'inviteans') A.inviteAnswer(player, m.commander, !!m.ok);
      else if (a === 'uninvite') A.removeInit(player, m.name); else if (a === 'form') A.armyForm(player); else if (a === 'cancel') A.armyCancel(player);
      else if (a === 'info') A.info(player); else if (a === 'members') A.memberList(player); else if (a === 'login') A.login(player, m.password);
      else if (a === 'agitclick') A.agitClick(player, m.n | 0); else if (a === 'agitrent') A.agitRent(player, m.n | 0);
      else if (a === 'safemoney') A.safeMoney(player); else if (a === 'safeitems') A.safeItems(player);
      else if (a === 'safemoneymove') A.safeMoneyMove(player, m.slot, m.n, !!m.put);
      else if (a === 'safeput') A.safeItemPut(player, m.slot, m.n); else if (a === 'safeget') A.safeItemGet(player, m.slot, m.n);
      else if (a === 'payrent') A.payRent(player); else if (a === 'restoreagit') A.restoreAgit(player); else if (a === 'goagit') A.goAgit(player, m.n); else if (a === 'payactivity') A.payActivity(player);
      else if (a === 'agitmanage') A.agitManage(player); else if (a === 'shoptax') A.shopTax(player); else if (a === 'changetax') A.changeTax(player, m.shop, m.rate);
      else if (a === 'agittax') A.agitTaxClick(player); else if (a === 'returnagit') A.returnAgit(player);
      else if (a === 'basemanage') A.baseManage(player); else if (a === 'guardclick') A.baseGuardClick(player, m.kind); else if (a === 'guardadd') A.baseGuardAdd(player, m.kind, m.x, m.y);
      else if (a === 'repairclick') A.baseRepairClick(player); else if (a === 'repair') A.baseRepair(player, m.grp); else if (a === 'baserestore') A.baseRestore(player); else if (a === 'baseshop') A.baseShop(player, m.n);
      else if (a === 'warmanage') A.warManage(player); else if (a === 'wartargets') A.warTargets(player); else if (a === 'warstart') A.warStart(player, m.name);
      else if (a === 'wardeclare') A.warDeclare(player, m); else if (a === 'waragree') A.warAgree(player); else if (a === 'waranswer') A.warAgreeAnswer(player, !!m.yes); else if (a === 'warsurrender') A.warSurrender(player); else if (a === 'code') A.submitCode(player, m.kind | 0, m.code); else if (a === 'warpmember') A.warpToMember(player, m.name);
      else if (a === 'notice') A.notice(player, m.text, m.kind | 0); else if (a === 'hire') A.hire(player, m.name, !!m.fire); else if (a === 'hireans') A.hireAnswer(player, m.commander, !!m.ok);
      else if (a === 'soldier') A.hireSoldier(player, m.name, m.pay, !!m.fire); else if (a === 'soldierans') A.hireSoldierAnswer(player, m.commander, !!m.ok);
      else if (a === 'cmdpw') A.cmdPassword(player, m.password); else if (a === 'transfer') A.transfer(player, m.name);
      else if (a === 'transferans') A.transferAnswer(player, m.commander, !!m.ok, m.password); else if (a === 'appoint') A.appoint(player, m.name, !!m.on);
      else if (a === 'appointans') A.appointAnswer(player, m.commander, !!m.ok, m.unit, m.password); else if (a === 'changelt') A.changeLt(player, m.from, m.to);
      else if (a === 'changeltans') A.changeLtAnswer(player, m.commander, !!m.ok, m.password); else if (a === 'getperm') A.getPerm(player, m.name);
      else if (a === 'ltmenu') A.ltMenu(player); else if (a === 'permclick') A.permClick(player); else if (a === 'ltpwclick') A.ltPwClick(player);
      else if (a === 'setperm') A.setPerm(player, m.name, m.perm); else if (a === 'ltpw') A.ltPassword(player, m.password);
      else if (a === 'unithire') A.unitHire(player, m.name, !!m.fire); else if (a === 'unitans') A.unitAnswer(player, !!m.ok);
      else if (a === 'unitquit') A.unitQuit(player); else if (a === 'unit') A.unitList(player, m.name);
      else if (a === 'allyclick') A.allyClick(player); else if (a === 'ally') A.allyRequest(player, m.name, m.amount);
      else if (a === 'allyans') A.allyAnswer(player, m.commander, !!m.ok); else if (a === 'allybreakclick') A.allyBreakClick(player);
      else if (a === 'allybreak') A.allyBreak(player, m.name);
      else if (a === 'withdraw') A.withdraw(player); else if (a === 'breakup') A.breakUp(player); else if (a === 'chat') A.chat(player, m.text); else if (a === 'achat') A.achat(player, m.text);
    }
    else if (m.t === 'inform') game.mail.inform(player, m.ev | 0);                      // 맵 클릭 영역의 이벤트 번호 (ProcessInformEvent)
    else if (m.t === 'maillist') game.mail.sendList(player, m.from | 0);
    else if (m.t === 'mailread') game.mail.read(player, m.i | 0);
    else if (m.t === 'maildel') game.mail.del(player, m.i | 0);
    else if (m.t === 'mailstart') game.mail.startWrite(player, m.to);
    else if (m.t === 'mailsend') game.mail.send(player, m.title, m.text, m.att);
    else if (m.t === 'mailget') game.mail.getItem(player, m.i | 0, m.slot | 0);
    else if (m.t === 'bonus') game.useBonus(player, m.stat);
    else if (m.t === 'cure') game.processCure(player);                     // 0x1d6 ProcessCure
    else if (m.t === 'wd') game.wedding.handle(player, m);
    else if (m.t === 'pw') game.passHandle(player, m);                               // 은행·우편 비밀번호 (0x5b6~0x5ba, 0x1c6~0x1ca)
    else if (m.t === 'warpkey') game.warpKeyUse(player, m.slot | 0);               // 0x4c6                            // 결혼 (패킷 0x836~0x86c)
    else if (m.t === 'pickup') world.pickupCmd(player, m.id, m.run);
    else if (m.t === 'drop') world.dropCmd(player, m.what, m.n, { x: m.x, y: m.y, z: m.z });
    else if (m.t === 'give') world.giveCmd(player, m.name, m.what, m.n);
    else if (m.t === 'use') game.useItem(player, m.slot | 0);
    else if (m.t === 'unequip') game.unequip(player, m.slot | 0);
    else if (m.t === 'equipdrag') game.equipDrag(player, m.slot | 0);
    else if (m.t === 'talk') world.talkCmd(player, m.id, m.run);
    else if (m.t === 'restart') game.restart(player);
    else if (m.t === 'buy') game.buy(player, m.idx | 0, m.n);
    else if (m.t === 'sell') game.sell(player, m.slot | 0, m.n);
    else if (m.t === 'shopclose') player.shop = null;
    else if (m.t === 'bankmoney') game.bankMoney(player, m.n, !!m.put);
    else if (m.t === 'bankput') game.bankPut(player, m.slot | 0, m.n);
    else if (m.t === 'growthput' && player.growing) game.growthPut(player, m.slot | 0);
    else if (m.t === 'growthtry' && player.growing) game.growthTry(player, m.slot | 0);
    else if (m.t === 'growthcancel' && player.growing) game.growthCancel(player);
    else if (m.t === 'bankget') game.bankGet(player, m.slot | 0, m.n);
    else if (m.t === 'bankclose') player.bankNpc = 0;
    else if (m.t === 'exchlist') game.exchList(player, m.from);
    else if (m.t === 'exchsell') game.exchSell(player, m.slot | 0, m.n, m.price, m.buyer);
    else if (m.t === 'exchbuy') game.exchBuy(player, m.id | 0, m.n);
    else if (m.t === 'exchrepay') game.exchRepay(player);
    else if (m.t === 'exchcancel') game.exchCancel(player);
    else if (m.t === 'exchclose') player.exchAt = null;
    else if (m.t === 'chat') {
      if (game.gm.command(player, String(m.text || '').trim())) return;   // 운영자 '`' 명령 (server/gm.js)
      // 시험용 명령: "/맵 3" 으로 해당 맵에 바로 이동 ("/맵 1 75 100" 처럼 칸을 줄 수도 있다)
      const g = /^\/(?:맵|map)\s+(\d+)(?:\s+(\d+)\s+(\d+))?$/.exec(String(m.text || '').trim());
      const it = /^\/(?:아이템|item)\s+(\d+)\s+(\d+)(?:\s+(\d+))?$/.exec(String(m.text || '').trim());
      const lv = /^\/(?:레벨|level)\s+(\d+)$/.exec(String(m.text || '').trim());
      const mo = /^\/(?:돈|money)\s+(\d+)$/.exec(String(m.text || '').trim());
      // 시험용: "/문 2" → 지금 맵의 바뀌는 문(이벤트 0x27) 열린 곳을 바로 정한다 (원작은 10분마다 1/6, World.xCheck)
      const xd = /^\/(?:문|door)\s+(\d+)$/.exec(String(m.text || '').trim());
      if (xd && player.world.xCount) { player.world.xIdx = Math.min(+xd[1], player.world.xCount); player.world.broadcast({ t: 'xmap', i: player.world.xIdx }); return; }
      // `교환 / `trade 이름 → 패킷 0x3ca 에 이름을 그대로 실어 보낸다 (Main.dll 0x10076c38 → 0x1002e0c0). 이름이 없으면 서버가 버린다 (ProcessTryTrade 0x40e910: 길이 1~16)
      const tm = /^`(?:trade|교환)(?:\s+(\S+))?$/i.exec(String(m.text || '').trim());
      if (tm) { game.trades.ask(player, tm[1] || ''); return; }
      const op = /^\/(?:권한|op)\s+(\d+)$/.exec(String(m.text || '').trim());   // 시험용: 운영 권한 비트 (+0x4168)
      if (op) { game.gm.db.ops[player.name] = +op[1]; return; }
      const ag = /^\/(?:아지트|agit)\s+(\d+)$/.exec(String(m.text || '').trim());   // 시험용: 내 군단(없으면 만듦)이 아지트 N 의 주인이 된다
      if (ag) { const A = game.army, n = +ag[1]; let id = A.idOf(player.name, true);
        if (!(id > 0)) { id = ++A.db.seq; A.db.armies[id] = { mark: 0, state: 1, camp: n > 20 ? 2 : 1, name: 'T' + id, commander: player.name, password: '', created: Date.now(), activity: Date.now() + 30 * 864e5, notice: '' }; A.db.members[player.name] = { army: id, joined: Date.now() }; }
        A.db.agits[n] = { army: id, begin: Date.now(), exp: Date.now() + 30 * 864e5, money: [0, 0, 0], items: {} }; A.save(); return; }
      const ef = /^\/(?:효과|fx)\s+(\d+)\s+(\d+)$/.exec(String(m.text || '').trim());   // 시험용: 내게 효과 N 을 S 초
      if (ef) { player.world.userEffect(player, +ef[1], +ef[2], Date.now()); return; }
      const fm = /^\/(?:명성|fame)\s+(-?\d+)$/.exec(String(m.text || '').trim());   // 시험용: 명성 바꾸기
      if (fm) { player.fame = Number(fm[1]); game.sendStat(player); return; }
      const sq = /^\/(?:퀘스트|story)\s+(\d+)$/.exec(String(m.text || '').trim());
      if (sq) { player.story = Number(sq[1]) >>> 0; game.story.sendInfo(player, true); } else   // 시험용: 이야기 진행 값 바꾸기
      if (/^\/(?:dp|DP)$/.test(String(m.text || '').trim())) { player.dp = player.maxDp; game.sendStat(player); }   // 시험용: DP 가득
      else if (mo) { player.money = Math.min(4000000000, Number(mo[1])); game.sendInv(player); }
      else if (lv) game.cheatLevel(player, Number(lv[1]));
      else if (it) { if (!game.cheatItem(player, Number(it[1]), Number(it[2]), Number(it[3] || 1))) send({ t: 'chat', id: 0, name: '안내', text: '그런 아이템이 없습니다.' }); }
      else if (g) { if (!game.gotoMap(player, Number(g[1]), g[2] && Number(g[2]), g[3] && Number(g[3]))) send({ t: 'chat', id: 0, name: '안내', text: '그 번호의 맵이 없습니다.' }); }
      else { const wm = /^\/(\S+)\s+(.+)$/.exec(String(m.text || '').trim()); if (wm) world.whisper(player, wm[1], wm[2]); else world.chat(player, m.text); }   // "/이름 내용" 은 귓속말 (1/1/37)
    }
  });
  ws.on('close', () => { if (player) { if (player.trade) game.trades.cancel(player); game.groups.offline(player); game.offlineSpot(player); game.save(player); player.world.leave(player); console.log(`[퇴장] ${player.name} 접속자 ${game.online}명`); } });
  ws.on('error', () => {});
});

setInterval(() => game.tick(Date.now()), 50);
// 접속 중인 캐릭터를 1분마다 저장한다
setInterval(() => { for (const w of game.worlds.values()) for (const p of w.players.values()) game.save(p); }, 60000);
server.listen(PORT, () => console.log(`레드문 JS 서버 시작: http://localhost:${PORT}  (맵 ${game.mapIndex.size}장, 캐릭터 그림 ${Object.keys(game.chrIndex).length}종)`));
