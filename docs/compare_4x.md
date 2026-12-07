# 4.4·4.503·4.5 와 우리 서버 비교 (2026-12-06)

우리 서버는 3944 서버(2003-01-23 빌드)를 옮긴 것이다. 가진 4 계열 꾸러미 셋과 맞대 보았다.

| 꾸러미 | 맵 서버 실행 파일 | 자료(Data)·DB |
|---|---|---|
| 4.4 (ex/s44) | 2004-04-06 빌드, 기호(COFF) 있음 | 한국어 자료. 일부 줄이 중국어로 고쳐져 있다 |
| 4.503 (ex/s4503) | 4.4 와 같은 빌드를 압축한 것 (빌드 시각 같음) | 중국 사설 서버 꾸러미(51gdp). NPC·맵 자료를 운영자가 많이 고쳤다 |
| 4.5 (ex/svr45) | 4.503 과 같은 파일 | 4.503 과 거의 같고 이벤트 몇 개만 다르다 |
| 4.5 클라이언트 (ex/cl45) | Main.dll | 중국어(GBK) 글 |

실행 파일은 셋이 같다. 그래서 '기능' 차이는 4.4 실행 파일 하나와 3944 를 비교한 것이다. 자료는 꾸러미마다 따로 비교했다.

주의: 4.503·4.5 자료와 DB 에는 중국 운영자가 넣은 값이 섞여 있다. 지난번에 넣은 특수 상점(35) 줄 65 개는 4.503 DB 에만 있다 (4.4·3944 DB 에는 그 표에 줄이 없다). 공식 값인지 운영자 값인지는 가려내지 못했다.

## 1. 4.4 서버에 있고 우리 서버에 없는 기능

클라이언트에서 받는 패킷 번호는 4.4 ProcessPacket(0x40c030)에서, 함수 이름은 4.4 기호에서 뽑았다.
3944 클라이언트(우리 화면의 바탕)는 이 패킷들을 보내지 않는다. 4.5 클라이언트(cl45)는 보낸다. 그래서 넣으려면 4.5 클라이언트의 창과 그림도 옮겨야 한다.

| 기능 | 4.4 패킷 (클라이언트 → 서버) | 서버 함수·DB | 이벤트 종류 |
|---|---|---|---|
| 결혼 | 0x836 메뉴, 0x838 예약, 0x83c 초대 명단, 0x83e 초대장 우편, 0x840 신랑, 0x842 배우자 요청, 0x844 주례, 0x846 주례 요청, 0x848 비용, 0x84a 신부, 0x868 축의금, 0x86a 상태, 0x86c 배우자에게 가기 | ProcessReserveWedding 등, ProcessWeddingCeremony, CWeddingReserve·CWeddingInviteList (tblWeddingReserve%d, tblWeddingInviteList%d), 축하 우편 SP | 91 결혼 메뉴 (결혼반지 6/242 필요), 92 예식, 93 확인 — **넣음** (docs/wedding.md) |
| 새 퀘스트 체계 | 0x1e2 퀘스트 시작 대답, 0x388 퀘스트 고르기 | CQuestManager·CTaskManager·CScriptManager, DB 표 tblQuestInfo·Task·Script·Text·tblUserQuest. 모든 NPC 이벤트에서 ProcessMeetNpc | 90 퀘스트 아이템 감정 |
| 워프 키 | 0x4c6 | ProcessUseWarpKey (맵 204, 70초 뒤 맵 189) | 99 — **넣음** (docs/wedding.md 끝) |
| 은행 비밀번호 | 0x5b6 확인, 0x5b8 메뉴, 0x5ba 바꾸기 | CUserDB::ChangeBankPass | — **넣음** (docs/passwords.md) |
| 우편 비밀번호 | 0x1c6 확인, 0x1c8 메뉴, 0x1ca 바꾸기 | CUserDB::ChangeMailPass | — **넣음** (docs/passwords.md) |
| 배틀필드 (서버 모드 -BattleField, 맵 205~210) | 0x1de 들어가기, 0x1e0 나가기 | ProcessBattleField, CGameBattleDB, 생존 점수 | — |
| 보물상자·드림박스 | — (아이템 쓰기) | CItemLottery::UseItemChest·UseItemChest2·UseItemDreamBox (SP RMS_ITEMCHEST_USEITEM·USEITEM2, tblItemChestList%d) | — |
| 보너스 한 번에 10 올리기 | 0x10c (0x106 은 3944 처럼 1) | ProcessUseBonus 의 개수 인자 10 | — |
| 보너스 포인트 DB | — | CUserDB::BonusPoint_Add·Use (SP RMS_BONUSPOINT_ADD·USE) | — |
| 배경 음악 바꾸기 | — | SendSetBackgroundMusic (0x86d), SendAllSetBackgroundMusic | — **넣음** (결혼식) |
| 몬스터 체계 바뀜 | — | Mop.rsm 하나에 모든 맵 몬스터, MopEquip(레벨대별 장비), MopDropItem(레벨대별 떨굼), SendMopLevelRange | — |
| 비정상 행동 기록 | — | CAbnormalActionLog (ItemCopy, MoveSpeed, AbnormalSpeed, ItemTradePacketHack 등) | — |
| 이벤트 99 | — | 맵 204 워프키 창 (ProcessEvent 0x41f6e8) | 99 — **넣음** |

그 밖에 4.4 에서 이름만 새로 생긴 함수(공격·체력·경험치 계산을 CMapServerServer 로 옮긴 것 등)는 같은 일을 하는 3944 함수가 있어 따로 적지 않았다.
3944 에만 있고 4.4 에 없는 것: 이야기 퀘스트(카샴·회상·보조 퀘스트 SubQuest.ini), 3944 쪽 몬스터 파일(맵별 Mop000NN.rsm). 우리 서버는 3944 쪽을 따른다.

## 2. 자료 차이

### 아이템 (ItemInfo0N.rsi)
- 분류 5: 4 계열에 151~193 번 43 개가 더 있다 (스태미너 이노큘레이터, 나무 씨앗 15종, 추락지역 지도, 수학책·영어책, 부적 5종, 기계부품 5종, 마법의 피리 조각 등. 새 퀘스트 체계의 아이템).
- 분류 6: 200~254 번은 지난번에 넣었다.
- 분류 1~6 의 거의 모든 아이템 값이 바뀌었다 (가격, 공격·방어, 요구 레벨, 착용 직업, 무게). 4 계열은 균형을 새로 짰다. 3944 값을 그대로 둔다.
- 이름이 바뀐 것: 5/22~30 (레드 포션→홍주 …), 5/104~108 (꽃씨→목련 …), 6/100~127 (muscular→머스큘라).

### 기술 (skill00.rmi)
- 수는 같다 (190). 값은 거의 모두 다르다 (4 계열 균형). 새 기술은 없다.

### NPC 이벤트 표 (EventInfo.rse)
- 새 번호: 15~22 (맵 41·43 으로 가는 이동), 45~48 (종류 90~93), 99. 4.5 는 367~369 이동이 더 있다.
- 바뀐 것: 86 [84, 34] → [84, 33].

### 맵
- 4.503·4.5 에만 서버 자료가 있는 맵: 180~187 (배틀매치), 205~210 (통합결투장·배틀필드). 우리 맵 자료는 그림만 있고 NPC·몬스터·이벤트가 비어 있다.
- 4.503·4.5 에만 있는 NPC 파일: 79, 93~96, 138~141, 189~192. 상점 파일: 79, 100, 137~141, 189. 내용이 중국 운영자가 놓은 NPC(중고상인·은행원·거래소주인 여러 곳, 중국어 이름 문)라 공식 자료로 보기 어렵다.
- 4.4 의 NPC 파일은 이름을 영어 식별자로 바꾸고 일부 NPC 의 자리·무작위 이동 값을 바꿨다 (맵 1·3·11·15·18·21·27·29·75·98~108).
- 3944 에만 있는 맵: 300~316 (우리 서버에 있음).
- 맵 이벤트 파일(EventNNNNN.rse)·상점 파일은 많은 맵에서 내용이 다르다. 한 줄씩 비교는 아직 안 했다.
- 넣은 것 (tools/add_4x.js 5): 결혼식장 11 (Zeus 그림 + 4.4 서버 맵·이벤트·사회자), 주택가3 29 (Zeus 그림 + 4.4 서버 맵·이벤트, 3944 몬스터·NPC 에 화동), 시그너스남자를 자유의마을에 (4.4 의 100 = 우리 300, 그림 파일이 같다).
- Zeus 클라이언트 맵 248 장 중 126 장이 RMA 와 다르다. 대부분 배틀 리그(StageMode·BattleArena·Backyard, 빼기로 함) 맵이거나 3944 이야기 맵(93~96 시그너스, 137~141 천공도시)을 새로 짠 것이라 3944 퀘스트와 맞지 않는다. 결혼에 필요한 11·29 만 바꿨다. 나머지는 아직 안 함 (3944 이야기를 버려야 하는 것들).

### DB 저장 프로시저
- 4.4 에 새로 있는 것 중 게임 기능: RMS_ADDUSERSPECIALITEM, RMS_BONUSPOINT_ADD·USE, RMS_ITEMCHEST_USEITEM2, RMS_ITEMLOTTERY_REGISTER·SHUFFLE·EVENT_REGIST, RMS_DECREASESHOPTIME, RMS_MOVEITEMFROMTIMETOUSER, 배틀 아레나·배틀필드 쪽.
- 나머지 서른 개 남짓(RMS_TOTAL_*, *_DATEMONEY_*, *_TIMEMONEY_* …)은 요금·접속 통계다.
- 새 퀘스트 표(tblQuestInfo·Task·Script·Text)는 4.4·4.503 DB 에 표만 있고 줄이 없다 (데이터 쪽 0, 표마다 빈 쪽 1). Zeus·cl45 클라이언트에도 퀘스트 자료 파일이 없다. 그래서 새 퀘스트는 원작 내용으로 채울 수 없다.
- 4.4 의 Data/Mop_ 는 서버가 읽지 않는 옛 몹 파일 보관함이다 (4.4 는 Data/Mop/Mop.rsm·MopInfo·MopEquip·MopDropItem 을 읽는다: 레벨·명성·장비·드롭 표가 따로 있는 다른 체계).

## 3. 이번에 함께 알게 된 것 (3944 쪽)
- server_coverage.md 의 패킷 표에 다섯 개가 빠져 있었다. 원작 3944 ProcessPacket 도 부르는 함수다:
  0x10e ProcessCreateGroup (우리 group.js), 0x44e ProcessMoveUser (gm.js), 0x3bc ProcessExchangeRepay (거래소 정산),
  0x384 ProcessEventExpired (클라이언트가 알리는 이벤트 조건, 우리 'evc'), 0x1dc ProcessIndependenceDayEvent (2002년 8월 15일에만 되는 행사, 지금은 아무 일 없음).
- 거래소 창(0x3b7)은 3944·4.4 서버 모두 보내지 않는다.

## 몬스터 (4.4 Mop.rsm 과 3944 비교)
- 4.4 에서 새로 생긴 몬스터는 둘: 쉐도우(그림 153, 천공도시 태양신전 199~203 에 두 줄씩), 화동(그림 37, 번화가던젼 지하1층 177). 나머지 4.4 몬스터는 그림이 모두 3944 에 있다.
- 4.4 의 맵 100·101 몬스터는 번호가 바뀐 자유의마을·시그너스 협곡지대(우리 300·305) 것이다. 맵 43(방송대기실) 의 쉐도우는 배틀용.
- 비하드(그림 98)는 3944 에도 있다 (맵 179 세 자리, 24·25·40시간). 4.4 는 같은 맵 전체에 두 줄 × 100마리, 1초, 드롭 확률 1/10000 으로 바꿨다. 우리는 3944 쪽.
- **넣음** (tools/add_4x.js 6): 쉐도우·화동을 3944 방식으로 (종류 992·993 쉐도우, 994 화동). 능력치·경험치는 4.4 레벨 식 (InitializeMopInstance 0x46c0d0) 값에
  같은 4.4 레벨·장비인 3944 몬스터의 비율을 곱했다 (쉐도우: 비하드, 화동: 맵 177 의 같은 몬스터들). 배치는 4.4 그대로. 드롭: 화동 없음 (4.4 확률 0), 쉐도우는 3944 비하드 칸 (4.4 드롭 표는 3944 의 다섯 칸에 옮길 수 없다).
- 고침: 몬스터 경험치는 DWORD (3944 DoExperimentUp 0x438e70 의 비교가 부호 없음). 3944 MopInfo 의 비하드 -2147483648 을 2147483648 로 읽는다 (그전에는 경험치가 줄었다).
