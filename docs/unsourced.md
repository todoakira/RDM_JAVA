# 원작 근거를 적어 둔 값 (근거가 없는 값이 생기면 여기에 적고 찾아서 지운다)

원작에서 찾은 값만 쓴다는 원칙에 따라, 코드에 남아 있는 근거 없는 값을 모아 둔다.
찾으면 근거를 적고 이 목록에서 지운다.

| 값 | 자리 | 지금 값 | 메모 |
|---|---|---|---|

## 찾아서 지운 값

| 값 | 원작 근거 |
|---|---|
| 기술 칸 d·e·f·g·m (서버는 쓰지 않음) | 클라이언트 기술 정보는 0x3c 바이트 (저장 0x1003bcde: a +0, d +4, e +8, f +9, g +0xc, k +0x10, h +0x14, i +0x18, j +0x1c, c +0x20, b +0x24, l +0x28, m +0x2c, n +0x30, o +0x34, p +0x38). d = 기술 그림 번호 (0x100995e4 GetSurface(+4)), e = 발사체 (0x10023f33), g = 시전자 동작, 0 이면 동작 없음 (0x10023c85), m = 대상을 고르는 기술 (0 이면 자기·범위, 0x100955a1·0x1001ada0), f 는 모든 기술이 0 이다 |
| 알려 주는 범위 | SetManagementRect 0x468220: 가로 ±10, 세로 ±13 칸 (맵이 22×28 보다 작으면 맵 전체), 걸음은 두 칸 더 (SendRectMovementInfo 0x468020). 서버는 걸음 패킷에 CIS 를 통째로 실어 보내고 따로 넣고 빼는 통지는 없다 (ProcessUserMoving 0x467f40) |
| 길찾기 | 클라이언트 A* 를 그대로 옮겼다 (Main.dll 0x100372c0 · 0x10037180 · 0x10036e50 · 0x10036d20 · 0x10036c80). 한 걸음마다 다시 찾고, 펼치는 횟수 한도는 \|dx\|×맵 너비 + \|dy\|×맵 높이 + 3. 목표 칸을 못 가면 위·아래·왼쪽·오른쪽 순으로 바꾼다 (0x10005780) |
| 이름 길이 | 14 바이트보다 길면 앞 14 바이트만 쓴다 (svIP.exe 0x404abe) |
| 대화 길이 | 입력칸 한도 없음 (_DIRECT_EDIT_DESC+0x7c = −1, Main.dll 0x10076298). 패킷 본문 0x2000 바이트 (Nw200 0x10002f8f) |
| NPC 대화 거리 | 25 미만 (0x406815). 클라이언트는 걸어가지 않고 바로 0x118 을 보낸다 (Main.dll 0x100113ec) |
| 특수기 DP 부족 · 회복 기술 사거리 | 둘 다 알림 없이 끝난다 (UseSkill 0x45e4f6, 0x45ecf0~0x45ed3d). 사거리는 거리 + 막힘 검사 |
| 은행 칸 수 | 20 (ProcessAddBankItem 0x41ddc0) |
| 기술 사용의 PK 표시 | 클라이언트가 패킷 0xfa 의 마지막 바이트에 자기 PK 모드(+0xbeed0, 서버 PK 모드 알림 0x47·0x48 로 켜고 끔)를 넣는다 (Main.dll 0x1002b3c1, 0x1002b462). 서버 PK 모드와 같으므로 서버 값을 쓴다 |
| 돌진 기술의 사람 대상 | 길 위의 다른 사람도 친다: UseSkillMovingAttack 0x451410 의 사람 갈래가 FirstInDistanceEntry/NextInDistanceEntry (0x45163e, 0x452c07) 로 둘레 사람을 훑고 NewCheckForMovingAttack2 (0x4520cd) 로 길 위인지 본 뒤 DoSkillAttackUser 를 부른다. world.js movingAttack 과 같다 |
| 창 기본 자리 | Item·Equip·Skill·History·Status·Quick·Character·Group·Army·Quest·Board·BoardItem·Help·ShopTop·Shop·ExchangeTop·Exchange·ExchangeSell·Trade·Post·PostItem·Bank 는 GetProfileInt(창 이름, "l"/"t", 기본값) 으로 읽는다 (Main.dll 0x10007400~0x10007d30). index.html 의 자리는 이 기본값과 같다. 군단 창들은 화면 가운데 ((800−너비)/2, (600−높이)/2) 로 계산된 CRect 다 (0x1000eb20~) |
| 고르기 화면 배치 | 캐릭터 칸 (49,31)·(291,31)·(532,31) 220×387, 이름 (x,370)~(+218/220,416) (Main.dll 0x10015587~0x1001561c). 단추 다섯 개 (250,456)부터 24 간격 300×24, 그림 칸 보통 0·위 24·누름 48 (0x100098bf~0x1000a174) |
| 선택지 창 자리 | GetProfileInt("Choose", l 164, t 315), 크기 471×170 (0x10007d2b~0x10007d8b) |
| 군단 창 자리 | 창 만들 때의 CRect (Main.dll 0x1000ea80 근처, 예: ia-z19-ba (270,243)) → army.js WIN_POS |
| 시작 자리 | 보통 22 (8,14), 초보 68 (6,45) (svIP.exe 0x401725 / 0x4016c9). 시험 서버 설정(+0x343c = 1)이면 42 (234,222,1) (0x404b71) |

## 예전에 옮기지 않았던 원작 기능 (지금은 옮김)

- 군단 아지트·기지·전쟁 (아래 순서로 옮길 것). NPC 종류 11 공용 컴퓨터 0x709(있음), 12 아지트 고르기 0x787 (SendOpenSelectAgit 0x411dc0),
  13 금고 0x767 (SendOpenAgitSafe 0x411f50), 14 군단 게시판 (SendOpenArmyBulletin 0x411d30, 기지 0x33 / 아지트 번호+10), 15 아지트 컴퓨터 0x725·0x799 (0x411bb0),
  16 아지트로 가기 0x797 (SendOpenGoAgit 0x41b400, 조건 +0x4348 ≥ 5000). 군단 아니면 0x32 / 0xdb.
  옮김: 아지트 고르기·빌리기 (ProcessClickEmptyAgit, ProcessRentEmptyAgit), 임대료 (ProcessPayAgitRentCost), 돌려주기 (ProcessRestoreAgit), 금고 돈·물건, 아지트로 가기 (ProcessGoArmyAgit, 전쟁 중 상대 입장은 전쟁과 함께), 활동비 (ProcessPayArmyActivityCost), 아지트 관리 창 (0x75c), 상점·아지트 세율 (0x75e·0x760·0x7ae), 귀환 (ProcessReturnAgit 0x778).
  군단 상점(1~24) 차지는 기지·전쟁과 함께 (RMS_ARMY_BEGINCONTROLARMYSHOP, CHANGESHOPOWNER), 세금이 상점 값에 붙는 것도 그때.
  옮김: 기지 처음 상태 (RMS_ARMY_INITIALIZEARMYBASE 문 24 + 기관총·지뢰·독가스 각 25), 기지 관리 창, 방어물 놓기, 문 수리, 기지 반납, 기지 금고(돈 열 칸)·기지 상점 801~804.
  옮김(전쟁): 전쟁 관리 창·선포 대상·장소·선포 창 (0x748~0x74d, 0x7b0), 선포 조건 (동맹·이미 전쟁·최근 48/120 시간·만든 지 7 일·장소·등급, 서버 20~21 시),
  시작·끝 시간 관리, 아지트 공격 점수 1분 −60, 처치 점수 (IncreaseWarScoreIfWar), 종전협정 (거절 시 상태 +2. 받아들여도 원작은 아무 일 없음), 항복,
  결과 판정 (일반·아지트·상점·기지, svMapCenter 0x402310/0x402b10/0x4030e0/0x403370) 과 그에 따른 해산·아지트·상점·기지 이동.
  채운 것: 선포 우편 글은 가진 SP(v2.1)에서 중국어로 바뀌어 있어 넣지 않았다. 종전협정 물음(0x74f) 글은 0/0/0x14c 를 썼다.
  옮김(아지트 전쟁): 카삼에게 코드 받기 (DoGenerateAgitWarCode, 우편), 코드 창 (bl-sb-ba, 0x799/0x79a), 출입 코드로 공격 쪽 입장 (CanEnterAgit),
  관리소장 (아지트 맵 DefaultMopRegenOff → 전쟁 시작 때 RegenSpecificMop, 끝나면 ClearAllMop), 코드 넷 + 관리소장이면 점령.
  옮김(기지): 점수 자리 넷, 열린 전쟁 점령 (180 점 + 아지트), 기지 전쟁 점령, 지뢰·독가스.
  채운 것: 기지 점수를 셈하는 OnTimer 는 Nw200 서버 루프가 부르는데 생성 인자가 −1 이라 고정 주기가 없어 1초로 두었다.
  옮김: 군단 창 자리 38 개 (창 만들기의 CRect 왼쪽·위, 800×600 기준).
  옮김: 0x166 (진영 간 선포 열림 2001-08-31 19:00), 용병 (0x77c/0x77e 종류 2: 돈을 주고 고용, 전쟁이 끝나면 풀림).
  전쟁 (선포·시작·끝·종전협정·항복·점수·아지트 전쟁 코드)과 군단 이동 (아지트 가기·멤버에게 가기·Warp) 도 옮겼다 (server/war.js, server/army.js, server/world.js).
- 배틀 리그 전용 서버 모드 (-BattleArena·-BattleMatch·-BattleServer 로 띄운 서버, BillBattleDB 의 참가비·점수·편·순위·우승 기록). 원작 3944 서버도 이 모드 없이 돌았고, 보통 서버에서는 투기장·대전장에 들어갈 수 없다 (이동 지점은 아무 일 없음, NPC 45 도 아무 일 없음). 이것은 옮겼다.
- 시그너스 돈(SigMoney)은 Tau(5/2)·시그너스 은행·죽을 때 떨어뜨리기로 이미 옮겨져 있음

## 원작 파일에 내용이 없어 우리가 채운 것
- 위치 알림·보물 쪽지(패킷 0x3ef)가 연 웹 쪽: 원작은 board.redmoon.co.kr 의 쪽이었고 rmServer.ini 의 MINIMAP 도 빈 주소. 위치 알림은 맵을 줄여 그리고 자리를 찍고, 보물 쪽지는 원작 주소만 보인다.
- 복권 우편 본문: MDF 의 RMS_ITEMLOTTERY_USEITEM 본문 글이 깨져 있어 복권 번호만 넣었다 (보낸이·제목은 읽힘). 경품표는 data/lottery.json (원작 tblItemLotteryList1 도 운영자가 채우는 표).
- 캐릭터 고르기의 정보 고치기: 원작은 회원 정보 웹 쪽을 열었다 (svIP 의 redmoon_main.asp 주소). 그 쪽이 없으므로 비밀번호 바꾸기로 대신했다.
- 운영자 권한: 원작은 사람마다 권한 비트(+0x4168)를 DB 에서 받는다 (tblGameID1 의 Permission 칸으로 보인다). 원작 값이 가진 자료에 없어 save/gm.json 의 ops { 이름: 비트 } 로 둔다. 비트 뜻은 원작 함수에서 읽은 그대로다 (server/gm.js 머리글).
- 운영자 시스템 대화 (대화 6번 갈래, ProcessSystemChat 0x441660: "이름 글" → 그 사람에게 시스템 글, 없으면 월드 서버로 0x2be, "[all]" 이면 모두): 원작 클라이언트에는 이 갈래로 보내는 곳이 없어 옮기지 않았다.
- 운영자 `종료(0x454)·`자유군 해체(0x464): 클라이언트는 보내지만 원작 맵 서버는 처리하지 않는다 (ProcessPacket 기본 갈래). 옮기지 않았다.


- 맵 0xbd(189) 이상: 원작 3944 서버의 맵 이동 조건(CanChangeToThisMapQuestState 0x425800)은 189 이상(300~316 은 rm3944 NewMapFix2 가 빼 줌)을 0/2/0 으로 막는다. 우리 판은 자료에 있는 189~234·401·402 맵도 열어 두었다 (원작과 다름).
