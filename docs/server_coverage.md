# 원작 서버 패킷 대조표 (CMapServerClient::ProcessPacket 0x40b7b0)

원작 서버가 클라이언트에게서 받는 패킷마다 처리 함수가 있다. 그 함수들을 우리 판과 하나씩 맞대 본 표다.

- 패킷 번호와 함수는 ProcessPacket 의 switch 를 Ghidra 로 풀어 뽑았다. 원본 목록은 tools/coverage/packets.txt 다.
- 상태는 이렇게 나눈다.
  - **구현**: 우리 판에 같은 기능이 있다.
  - **확인 필요**: 비슷한 것은 있지만 원작 함수를 읽고 맞춰 보지 않았다.
  - **없음**: 아직 우리 판에 없다.
- "근거" 칸의 O 는 우리 코드나 문서에 그 원작 함수 이름이 적혀 있다는 뜻이다. 그 함수를 읽고 옮겼다는 표시다.
  - 군단 쪽도 모두 원작 함수와 맞췄다 (2026-12-06). 마지막 아홉 (0x72c 0x736 0x73c 0x742 0x748 0x76a 0x77a 0x78e 0x7b0) 은 이번에 읽고 고쳤다.

## 2026-12-09 맵 번호를 보는 곳 전부 맞대 보기 (원작에서 +0x32c4 를 읽는 함수 135 개, 조건이 있는 119 개)
- 군단·배틀 리그 서버 모드(+0x31d0·+0x449c)를 뺀 나머지를 하나씩 읽었다. 이미 맞던 것: 아지트 귀환·멤버에게 가기, 이동 이벤트의 우주선·투기장·대전장·회상 퀘스트 조건, 귓속말 감옥, 그룹 만들기 맵 0x4a, 맵 들어올 때 PK 안내(0x161~0x163), 문·텔레포트 금지 맵, 출입 레벨 등.
- 빠졌던 것과 고친 것:
  - 접속 끊기 (소멸자 0x40b270): 맵 0x29 에서 끊으면 맵 0x15 기본 자리, 죽은 채면 다시 시작처럼 되살려 병원, 군단 기지면 0x82/0x83 기본 자리로 저장.
  - 같은 맵으로 맵 바꾸기 (SendChangeMapPacket 0x43f362): 다시 들어오지 않고 FindEmptyPlace2 자리로 옮기고 2초 준비 안 됨, 들어온 시간은 그대로. FindEmptyPlace2 는 종류 9 만 건너뛰고 맵 0x27 의 오른쪽 아래면 (200,3).
  - 출입 레벨·퀘스트 상태 (SendChangeMapPacket 셋째 인자 1): 불러오기 답, 우주선 그룹 옮기기에도 적용.
  - 맵 서버 주기 (+0x3308): 기지 맵 1초, 나머지 10초. 정당방위는 그 주기마다 주기만큼 준다. 투기장·대전장에서는 정당방위를 보지도 만들지도 않는다.
  - 우주선 맵에서 그룹이 없어지면 매 30분의 처음 5분, 0x10000 이 없으면 발사장(0x57)으로 (SendGroupMemberInfo 0x440680).
  - 아지트 관리소장(모습 0x56): 그 아지트 주인 군단원의 회복 기술로 고친다 (UseSkill 0x45f46d → UseSkillMopCure 0x448560).
- 시험용 명령 추가: /권한 N (운영 권한 비트), /아지트 N (내 군단이 아지트 N 주인), /효과 N 초.
- 브라우저 시험 tools/test_audit2.js (ONLY=1~9) 결과: 기술 215 두 번 모두 지금 체력의 60%, 같은 맵 옮긴 뒤 바로 나가기 됨, 맵 71 에서 죽은 채 끊으면 병원(맵 12, 8,14)에서 살아 있음, 맵 41 에서 끊으면 맵 21 (167,49),
  레벨 1 불러오기는 0/2/100 뒤 그대로·레벨 150 은 맵 35 로 옴, 관리소장: 주인 군단원 회복 체력 +100·마력 −50, 다른 사람은 그대로, 0x12 칸에서 운영 상점 사기 안 됨·맵 22 는 됨,
  맵 PK 설정 2 에서 싸움터 칸→보통 칸 건네기 됨 (전에는 0x18), 정당방위 293초에 끝남 (10초 주기, 남은 시간 ≤ 주기면 끝 → 290~300초), 22:00 에 우주선 맵 해산 → 둘 다 맵 0x57.
- 다시 돌린 시험: 튜토리얼 26/26, 문, 의사, 초보존 체력, test_audit 1~4 (폭파병 한 공격에 둘 다).

## 2026-12-09 빠진 규칙 다시 찾기 (이벤트 종류·맵 번호·OnTimer 를 원작에서 모두 뽑아 맞대 봄)
- 이벤트 종류를 보는 곳 (GetEventKind 0x447330, GetEvent·GetLocalEvent 를 부르는 곳 전부)을 하나씩 우리 코드와 맞댔다. 빠졌던 것:
  - DoExperimentUp 0x438ede: 이벤트 0x12·0x13 칸에서 레벨 3 이상은 경험치를 얻지 못한다. 투기장·대전장은 한 번에 얻는 한계가 없다.
  - ProcessUserBuyItem 0x4295cf: 이벤트 0x12 칸에서는 'BuyItem' 조건을 기다리는 이벤트가 있을 때만 산다. 성장 창이 열려 있으면 0x182.
  - GiveItemTo 0x4632c4: 맵 PK 설정 2 면 양쪽 모두 싸움터로 본다.
- CMopServer::DoAttack 0x47e231: 모습 0x3e (폭파병 등 22 종) 의 일반 공격은 AttackRange 0x47f920 — 노린 사람 둘레 4 칸의 사람을 모두 친다. 전에는 한 사람만 쳤다.
- 몬스터 범위 기술 종류 73 (0x481a0c): 지금 체력의 60% (DecreaseHP 넷째 인자 60), 효과 6 이면 마력 0. 전에는 위력 % 피해였다.
- 패킷 0x7c 는 ProcessAskLeaveMap (나가기) 이다. 위 표의 0x7c 줄은 잘못이었다 (걷기는 0xca). 우주선 0xc2, 경기 중 0x14c, 들어온 지 5초 안 0x8f.
- 쉬는 상태 (OnTimer 0x43e001): 60초 넘게 패킷이 없으면 둘레에 알리고, 원작 클라이언트는 그 사람을 동작 0x31 로 그린다 (0xcd 상태 1 → Main.dll 0x10021c75).
- 브라우저 시험 tools/test_audit.js (ONLY=1,2,3,4 로 골라 돌림): 나가기 0x8f → 6초 뒤 받음, 폭파병 한 번 공격에 둘 다 맞음, 초보존 레벨 2 는 경험치 얻고 3 은 0, 62초 뒤 쉬는 상태가 보이고 움직이면 풀림.

## 2026-12-09 초보존 체력 바닥, 독
- DecreaseHP 0x439220: 서 있는 칸의 이벤트 종류가 0x12·0x13 이면 체력이 최대의 1/5 아래로 내려가지 않는다 (이미 아래면 안 깎임). 원작 맵 중 맵 68(초보존)에만 있다 → World.hpLoss. 몬스터·사람 공격, 되살리기의 체력 절반, 독이 모두 이 함수를 지난다.
- 효과 27 (+0x4026 & 0x800) 은 독: OnTimer 0x43e865 → 1초마다 ⌊최대 체력/100⌋ × 초 × 2 (적어도 1), 0 이 되면 죽음 (DecreaseHPPoison 0x439390). 전에는 없었다.
- 브라우저 시험 tools/test_newbie.js: 맵 68 몬스터 사이 30초 (250번 맞음) → 체력 10/50 에서 멈춤, 바닥 아닌 칸(18,52) → 죽음, 독: 맵 68 에선 10 에서 멈춤, 맵 22 에선 죽음.

## 2026-12-08 다시 맞대 보기

"구현" 이라도 원작 함수의 곁가지까지 다 옮겼다는 뜻은 아니었다. 처리 함수마다 원작이 부르는 함수 목록을 뽑아 (svMapServer.exe 기호) 우리 코드에 없는 것을 하나씩 확인했다. 이번에 고친 것:

- 0x1d6 ProcessCure: 의사는 치료 창(0x1d7)만 열고, 예를 누르면 치료 + 나쁜 효과 모두 끝 (전에는 바로 치료하고 지어낸 대사를 냈다)
- 0x106 ProcessUseBonus: 안내 자리(이벤트 0x12)에서는 BonusPoint 단계를 기다릴 때만 쓸 수 있고, 쓴 뒤 'BonusPoint N' 단계가 넘어간다
- 이벤트 행동 BreakGroup·OpenDoctor·InitBonus, 이벤트 종류 0x27 (바뀌는 문, 0x38f)
- 이야기 퀘스트 준비 확인의 투기장·대전장 조건

나머지 차이는 보내는 패킷 이름이 다를 뿐 같은 일을 한다 (SendMoneyInfo → sendStat 등). 운영 도구 패킷(ProcessManagerPacket·ProcessAuthManager 갈래)은 게임 클라이언트가 보내지 않는다.

## 합계

- 구현: 157 (2026-12-06 에 표에서 빠져 있던 0x10e 0x1dc 0x384 0x3bc 0x44e 를 더함. 모두 이미 있던 기능)
- 해당 없음/옮기지 않음: 3 (0x77a 는 원작 클라이언트가 보내지 않는다)
- 운영자 명령은 원작 클라이언트처럼 대화창에 '`' 로 시작하는 줄로 쓴다. 권한은 save/gm.json 의 ops { 이름: 비트 }. 0x454 (`종료) 와 0x464 (`자유군 해체) 는 맵 서버가 처리하지 않는다 (ProcessPacket 기본 갈래).

## 표

| 패킷 | 원작 함수 | 상태 | 근거 |
|---|---|---|---|
| 0x0 | ProcessRegisterUser | 구현 | O |
| 0x1 | ProcessCancelItemGrowth | 구현 (server/world.js 성장) | O |
| 0x3 | ProcessRegisterUser | 구현 | O |
| 0x7c | ProcessAskLeaveMap | 구현 — 나가기 (2026-12-09 바로잡음. 걷기는 0xca) | O |
| 0xca | ProcessUserMoving | 구현 | O |
| 0xcc | ProcessSetUserPosition | 구현 — 클라이언트는 SHIFT+클릭 방향 바꾸기(0x1002abd0)에 쓴다. 방향만 받아 알린다 (UpdateUserDirection, 0x469a70). 자리는 서버가 정하므로 받지 않는다 (0x43dc50) | O |
| 0xd2 | ProcessUserAttack | 구현 | O |
| 0xd4 | ProcessUserAttackRange | 구현 — DoAttackRange 0x46ccc0 를 어셈블리로 읽어 옮김 (world.js rangeAttack) | O |
| 0xdc | ProcessGetItem | 구현 | O |
| 0xde | ProcessDropItem | 구현 — 땅에 아이템·돈(4)·시그(0x13) 버리기. 거래 중이면 0xa0, +0x4394 면 0x182, 이벤트 0x12 칸이면 안 됨 (0x42f210). 놓은 칸에 떨어뜨리고 거리는 보지 않으며 사람이 설 수 있는 칸이어야 한다 (AddItem 0x462380). 분류 6 은 땅에 놓이지 않는다. 화면: 끌어 빈 곳에 놓으면 (화면 y 568 이상은 무시) 수를 묻고 (0/0/17·19·436) 패킷 0xde (0x10088667) | O |
| 0xe0 | ProcessGiveItem | 구현 — 같은 맵 사람에게 아이템·돈·시그 건네기 (GiveItemTo 0x462a90: 거래 중 0xa0, 이벤트 10 칸 한쪽만 0x18, 돈 넘침 5, Tau 넘침 0x16f, 같은 아이템 40억 4, 다 못 받으면 2). 화면 조작은 원작 클라이언트와 같다: 아이템 창에서 끌어 사람 위에 놓으면 (창이 메시지 0x1710 을 보냄 0x100988ce → 0x10019fd0) 수를 묻고 (0/0/18 아이템·20 돈·437 시그, 잘못된 수 0/0/42) 패킷 0xe0 을 보낸다 (0x1008877f) | O |
| 0xe2 | ProcessMoveItem | 구현 | O |
| 0xe4 | ProcessUseItem | 구현 | O |
| 0xf2 | ProcessSelectedBattleChar | 옮기지 않음 — 대전장 전용 서버 모드 (배틀 리그) |  |
| 0xfa | ProcessUseSkill | 구현 | O |
| 0xfc | ProcessRegisterSkill | 구현 | O |
| 0xfe | ProcessUseGateSkill | 구현 | O |
| 0x100 | ProcessUseRecallSkill | 구현 | O |
| 0x102 | ProcessResponseRecall | 구현 | O |
| 0x104 | ProcessRestart | 구현 | O |
| 0x106 | ProcessUseBonus | 구현 | O |
| 0x108 | ProcessTeleportationTo | 구현 | O |
| 0x10a | ProcessResponseRevival | 구현 | O |
| 0x10e | ProcessCreateGroup | 구현 (server/group.js) | O |
| 0x110 | ProcessInviteGroup | 구현 | O |
| 0x112 | ProcessLeaveGroup | 구현 — 원작 확인: 이름이 있으면 그룹장이 그 사람을 내보내고(16자 이하), 없으면 스스로 나간다 (0x440430). group.js 와 같다 | O |
| 0x114 | ProcessJoinGroup | 구현 | O |
| 0x118 | ProcessInformEvent | 구현 | O |
| 0x12e | ProcessChat | 구현 | O |
| 0x1ae | ProcessGetMailList | 구현 | O |
| 0x1b0 | ProcessReadMail | 구현 | O |
| 0x1b4 | ProcessWriteMail | 구현 — 원작 확인: 거래 중 0xa0, 성장 창(+0x4394) 열림 0x182 (0x410b10). 0x182 는 성장 창을 만들 때 넣는다 | O |
| 0x1b6 | ProcessEndWriteMail | 구현 | O |
| 0x1b8 | ProcessDelMail | 구현 | O |
| 0x1ba | ProcessStartWritingMail | 구현 | O |
| 0x1bc | ProcessGetMailItem | 구현 | O |
| 0x1be | ProcessCancelWritingMail | 구현 — 원작 확인: 쓰던 편지를 버린다 (0x410b00) | O |
| 0x1cc | ProcessAddBankMoney | 구현 | O |
| 0x1ce | ProcessAddBankItem | 구현 | O |
| 0x1d0 | ProcessGetBankMoney | 구현 | O |
| 0x1d2 | ProcessGetBankItem | 구현 | O |
| 0x1d6 | ProcessCure | 구현 | O |
| 0x1da | ProcessMoveJail | 구현 | O |
| 0x1dc | ProcessIndependenceDayEvent | 구현 — 2002년 8월 15일에만 되는 행사라 지금은 아무 일 없음 (docs/inoc_notes.md) | O |
| 0x1f4 | ProcessGetShopSellList | 구현 — 군단 상점(1~24)이면 세금. 주인 군단 0, 같은 진영 절반, 다른 진영 두 배 (0x4292c2~0x429431, war.js shopTaxFor) | O |
| 0x1f6 | ProcessUserBuyItem | 구현 — 35 특수 상점은 생명수(6/200, 창 1·3)로 산다. 모자라면 0x1ad, 남은 수는 10000 미만일 때만 준다 (RMS_SHOP_BUYSPECIALITEM) | O |
| 0x1f8 | ProcessUserSellItem | 구현 — 35 는 내구도까지 맞는 줄만, 값>1 이면 값/4×개수, 아니면 값 그대로 생명수(내구 4) (RMS_SHOP_SELLSPECIALITEM) | O |
| 0x1fa | ProcessGetShopBuyList | 구현 — 파는 값에는 세금이 없다 (0x42a260 에 세율을 읽는 곳이 없음) | O |
| 0x384 | ProcessEventExpired | 구현 — 클라이언트가 알리는 이벤트 조건 (events.js client, 'evc') | O |
| 0x386 | ProcessInformUserSelection | 구현 | O |
| 0x3b6 | ProcessExchangeSellItem | 구현 | O |
| 0x3b8 | ProcessExchangeRequestItemList | 구현 — 남은 수 > 0 인 줄을 최근 것부터 24 건, 커서보다 앞선 것이 다음 쪽 (GetItemForSaleList 0x10033820, 0x40f610) | O |
| 0x3ba | ProcessExchangeBuyItem | 구현 | O |
| 0x3bc | ProcessExchangeRepay | 구현 (거래소 정산) | O |
| 0x3be | ProcessExchangeCancel | 구현 | O |
| 0x3ca | ProcessTryTrade | 구현 | O |
| 0x3cc | ProcessResponseAskTrade | 구현 — 원작 확인: 실제 일은 CMapServerServer::ResponseAskTrade 0x443260 이고 trade.js 에 근거가 있다 | O |
| 0x3ce | ProcessAddTradeItem | 구현 | O |
| 0x3d0 | ProcessCancelTrade | 구현 — 원작 확인: CMapServerServer::CancelTrade 0x444280, trade.js | O |
| 0x3d2 | ProcessTradeOK | 구현 | O |
| 0x3f6 | ProcessChangePKMode | 구현 | O |
| 0x3f8 | ProcessOperatorInvisible | 구현 — `은신 시작/끝 (권한 0x8000, 효과 26), server/gm.js | O |
| 0x44c | ProcessCloseMap | 구현 — `문 열기/닫기 (권한 1). 닫힌 맵은 0x1c 와 함께 다른 곳으로 (0x4239a1~) | O |
| 0x44e | ProcessMoveUser | 구현 (server/gm.js) | O |
| 0x450 | ProcessPreserveItem | 구현 — `아이템 없애기/안없애기 (권한 4) | O |
| 0x452 | ProcessChangeMapPKMode | 구현 — `공격 못하게/하게/결투장 (권한 8, +0x35d0) | O |
| 0x456 | ProcessMobRegen | 구현 — `몹 나오기/안나오기 (권한 0x20) | O |
| 0x458 | ProcessOpenOpBulletin | 구현 — `게시판 운영 (권한 0x40, 게시판 999) | O |
| 0x45a | ProcessManageDumbUser | 구현 — `벙어리 만들기 날수 이름/해제/조회 (권한 0x80), 벙어리면 0x6b | O |
| 0x45c | ProcessManageOPArmy | 구현 — `용병군 만들기/해제/조회 (권한 0x200, 효과 28) | O |
| 0x45e | ProcessManageOPPKTimer | 구현 — `살해제제 만들기 분 이름/해제/조회 (권한 0x400, PK 벌칙 시간 +0x4214) | O |
| 0x460 | ProcessOpenOPShop | 구현 — `상점 운영 무기/방어구/장신구/회복제/특수 (권한 0x800, 상점 1001~1005) | O |
| 0x462 | ProcessWarpToUser | 구현 — `이동 근처로 이름 (권한 0x1000), 없으면 0x11 | O |
| 0x466 | ProcessManageSurvivalEvent | 구현 — `살아남기 만들기/해제/조회 (권한 0x2000, 효과 29, 1분마다 시간, 죽으면 끝) | O |
| 0x468 | ProcessChangeMoveSkillMode | 구현 — `워프 금지/해제 (권한 1, +0x3548: 이동 기술·아지트 귀환·멤버에게 가기) | O |
| 0x46a | ProcessChangeChatMode | 구현 — `모두 벙어리 만들기/해제 (권한 0x10000) | O |
| 0x46c | ProcessChangeSkillMode | 구현 — `모두 기술 금지/사용 (권한 0x20000) | O |
| 0x46e | ProcessChangeMoveMode | 구현 — `모두 정지 / 정지 해제 (권한 0x40000, 0x46f 로 알림) | O |
| 0x470 | ProcessManageUserSanction | 구현 — `캐릭터제한 만들기 날수 이름/해제/조회 (권한 0x80), 제재 중이면 고르기에서 0/1/27 | O |
| 0x472 | ProcessManageChatLogUser | 해당 없음 — 원작 클라이언트에 이 패킷을 보내는 곳이 없다 |  |
| 0x4be | ProcessMoveItemToGrowthWindow | 구현 (server/world.js 성장) | O |
| 0x4c0 | ProcessTryItemGrowth | 구현 (server/world.js 성장) | O |
| 0x70a | ProcessClickReserveArmy | 구현 (server/army.js, war.js) | O |
| 0x70c | ProcessTryToCreateReserveArmy | 구현 (server/army.js, war.js) | O |
| 0x70e | ProcessAttemptCreateReserveArmy | 구현 (server/army.js, war.js) | O |
| 0x710 | ProcessSearchReserveArmy | 구현 (server/army.js, war.js) | O |
| 0x712 | ProcessClickReserveArmyList | 구현 (server/army.js, war.js) | O |
| 0x714 | ProcessTryToCreateArmy | 구현 (server/army.js, war.js) | O |
| 0x716 | ProcessCreateArmyInfo | 구현 (server/army.js, war.js) | O |
| 0x718 | ProcessInviteInitMember | 구현 (server/army.js, war.js) | O |
| 0x71a | ProcessRemoveInitMember | 구현 (server/army.js, war.js) | O |
| 0x71c | ProcessAttemptCreateArmy | 구현 (server/army.js, war.js) | O |
| 0x71e | ProcessCancelCreateArmy | 구현 (server/army.js, war.js) | O |
| 0x720 | ProcessJoinReserveArmyInitMember | 구현 (server/army.js, war.js) | O |
| 0x724 | ProcessResponseInviteInitMember | 구현 (server/army.js, war.js) | O |
| 0x726 | ProcessArmyManagementLogin | 구현 (server/army.js, war.js) | O |
| 0x728 | ProcessRewriteNotice | 구현 (server/army.js, war.js) | O |
| 0x72a | ProcessFinishRewriteNotice | 구현 (server/army.js, war.js) | O |
| 0x72c | ProcessManageSubCommander | 구현 (army.js ltMenu, 0x413be0) | O |
| 0x72e | ProcessAppointSubCommander | 구현 (server/army.js, war.js) | O |
| 0x730 | ProcessSubArmyCreateInfo | 구현 (server/army.js, war.js) | O |
| 0x732 | ProcessChangeSubCommander | 구현 (server/army.js, war.js) | O |
| 0x734 | ProcessSubArmyChangeInfo | 구현 (server/army.js, war.js) | O |
| 0x736 | ProcessClickSubCommanderPermission | 구현 (army.js permClick, 0x4145c0) | O |
| 0x738 | ProcessRequestSubCommanderPermission | 구현 (server/army.js, war.js) | O |
| 0x73a | ProcessChangeSubCommanderPermission | 구현 (server/army.js, war.js) | O |
| 0x73c | ProcessClickSubCommanderPassword | 구현 (army.js ltPwClick, 0x414940) | O |
| 0x73e | ProcessChangeSubCommanderPassword | 구현 (server/army.js, war.js) | O |
| 0x740 | ProcessClickRequestArmyAlliance | 구현 (server/army.js, war.js) | O |
| 0x742 | ProcessRequestArmyAlliance | 구현 (army.js allyRequest, 0x414d10) | O |
| 0x744 | ProcessAnswerArmyAlliance | 구현 (server/army.js, war.js) | O |
| 0x748 | ProcessClickManageArmyWar | 구현 (war.js warManage, 0x4156c0) | O |
| 0x74a | ProcessStartDeclareWar | 구현 (server/army.js, war.js) | O |
| 0x74c | ProcessFinishDeclareWar | 구현 (server/army.js, war.js) | O |
| 0x74e | ProcessEndWarAgreement | 구현 (server/army.js, war.js) | O |
| 0x750 | ProcessAnswerEndWarAgreement | 구현 (server/army.js, war.js) | O |
| 0x752 | ProcessSurrenderOfWar | 구현 (server/army.js, war.js) | O |
| 0x754 | ProcessClickArmyMemberInfo | 구현 (server/army.js, war.js) | O |
| 0x756 | ProcessChangeCommanderPassword | 구현 (server/army.js, war.js) | O |
| 0x758 | ProcessChangeArmyCommander | 구현 (server/army.js, war.js) | O |
| 0x75a | ProcessResultAskChangeCommander | 구현 (server/army.js, war.js) | O |
| 0x75c | ProcessClickAgitManagement | 구현 (server/army.js, war.js) | O |
| 0x75e | ProcessClickManageShopTax | 구현 (server/army.js, war.js) | O |
| 0x760 | ProcessChangeTax | 구현 (server/army.js, war.js) | O |
| 0x762 | ProcessPayAgitRentCost | 구현 (server/army.js, war.js) | O |
| 0x764 | ProcessRestoreAgit | 구현 (server/army.js, war.js) | O |
| 0x768 | ProcessClickArmySafeMoney | 구현 (server/army.js, war.js) | O |
| 0x76a | ProcessClickArmySafeItem | 구현 (army.js safeItems, 0x417770) | O |
| 0x76c | ProcessAddArmySafeMoney | 구현 (server/army.js, war.js) | O |
| 0x76e | ProcessGetArmySafeMoney | 구현 (server/army.js, war.js) | O |
| 0x770 | ProcessAddArmySafeItem | 구현 (server/army.js, war.js) | O |
| 0x772 | ProcessGetArmySafeItem | 구현 (server/army.js, war.js) | O |
| 0x774 | ProcessArmyInfoWindow | 구현 (server/army.js, war.js) | O |
| 0x776 | ProcessWithdrawalFromArmy | 구현 (server/army.js, war.js) | O |
| 0x778 | ProcessReturnAgit | 구현 (server/army.js, war.js) | O |
| 0x77a | ProcessClickArmyEmployment | 해당 없음: 원작 클라이언트가 보내지 않는다 (보내는 함수 0x1002d130 = vtable +0x2e0, 부르는 곳 없음). 모집 창은 클라이언트가 바로 연다 | O |
| 0x77c | ProcessArmyEmployment | 구현 (server/army.js, war.js) | O |
| 0x77e | ProcessAnswerJoinArmy | 구현 (server/army.js, war.js) | O |
| 0x780 | ProcessSubArmyEmployment | 구현 (server/army.js, war.js) | O |
| 0x782 | ProcessAnswerJoinSubArmy | 구현 (server/army.js, war.js) | O |
| 0x784 | ProcessWarpToMember | 구현 (server/army.js, war.js) | O |
| 0x788 | ProcessClickEmptyAgit | 구현 (server/army.js, war.js) | O |
| 0x78a | ProcessRentEmptyAgit | 구현 (server/army.js, war.js) | O |
| 0x78c | ProcessPayArmyActivityCost | 구현 (server/army.js, war.js) | O |
| 0x78e | ProcessClickBreakArmyAlliance | 구현 (army.js allyBreakClick, 0x415310) | O |
| 0x790 | ProcessBreakArmyAlliance | 구현 (server/army.js, war.js) | O |
| 0x792 | ProcessBreakUpReserveArmy | 구현 (server/army.js, war.js) | O |
| 0x794 | ProcessRequestSubArmyMemberInfo | 구현 (server/army.js, war.js) | O |
| 0x796 | ProcessBreakUpArmy | 구현 (server/army.js, war.js) | O |
| 0x798 | ProcessGoArmyAgit | 구현 (server/army.js, war.js) | O |
| 0x79a | ProcessSubmitEnteredCode | 구현 (server/army.js, war.js) | O |
| 0x79c | ProcessClickManageArmyBase | 구현 (server/army.js, war.js) | O |
| 0x79e | ProcessClickAddBaseGuard | 구현 (server/army.js, war.js) | O |
| 0x7a0 | ProcessAddBaseGuard | 구현 (server/army.js, war.js) | O |
| 0x7a2 | ProcessClickRepairArmyBase | 구현 (server/army.js, war.js) | O |
| 0x7a4 | ProcessRepairArmyBase | 구현 (server/army.js, war.js) | O |
| 0x7a6 | ProcessRestoreArmyBase | 구현 (server/army.js, war.js) | O |
| 0x7a8 | ProcessOpenArmyBaseShop | 구현 (server/army.js, war.js) | O |
| 0x7ae | ProcessClickChangeAgitTaxRate | 구현 (server/army.js, war.js) | O |
| 0x7b0 | ProcessClickDeclareWar | 구현 (war.js warTargets, 0x4157b0) | O |

## 4.4 패킷 (4.4 ProcessPacket 0x40c030, 3944 에는 없음)

| 패킷 | 원작 함수 | 상태 | 근거 |
|---|---|---|---|
| 0x836 | ProcessSelectWeddingMenu | 구현 (server/wedding.js menu) | O |
| 0x838 | ProcessReserveWedding | 구현 (reserve) | O |
| 0x83c | ProcessEditWeddingInviteList | 구현 (editInvite) | O |
| 0x83e | ProcessSendWeddingInviteMail | 구현 (inviteMail) | O |
| 0x840 | ProcessResultWeddingGroom | 구현 (groom) | O |
| 0x842 | ProcessResultWeddingSpouseRequest | 구현 (spouseAnswer) | O |
| 0x844 | ProcessResultWeddingOfficiator | 구현 (officiator) | O |
| 0x846 | ProcessResultWeddingOfficiatorRequest | 구현 (officiatorAnswer) | O |
| 0x848 | ProcessResultWeddingPayment | 구현 (payment) | O |
| 0x84a | ProcessResultWeddingBride | 구현 (bride) | O |
| 0x868 | ProcessResultWeddingGift | 구현 (gift) | O |
| 0x86a | ProcessResultWeddingState | 구현 (stateAnswer) | O |
| 0x86c | ProcessRequestLoveByMarried | 구현 (love) | O |
| 0x4c6 | ProcessUseWarpKey | 구현 (world.js warpKeyUse) | O |
| 0x10c | ProcessUseBonus (10개) | 구현 (오른쪽 단추로 0x106 열 번) | O |
| 0x5b6 | ProcessConfirmBankPass | 구현 (world.js passHandle) | O |
| 0x5b8 | ProcessSelectBankMenu | 구현 | O |
| 0x5ba | ProcessChangeBankPass | 구현 | O |
| 0x1c6 | ProcessConfirmMailPass | 구현 | O |
| 0x1c8 | ProcessSelectMailMenu | 구현 | O |
| 0x1ca | ProcessChangeMailPass | 구현 | O |
