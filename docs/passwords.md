# 은행·우편 비밀번호 (4.4)

출처: 4.4 맵 서버 SendOpenBankPacket 0x41f3f0, SendOpenMailPacket 0x429930, ProcessConfirmBankPass 0x41e3d0, ProcessSelectBankMenu 0x41e480, ProcessChangeBankPass 0x41e530,
ProcessConfirmMailPass 0x410740, ProcessSelectMailMenu 0x410860, ProcessChangeMailPass 0x4108b0. Zeus 받기 0x1002c8a0·0x1002c3a0, 보내기 vtable +0x214~+0x228.
코드: server/world.js passOpen·passHandle, public/wedding.js handlePw.

| | 은행 | 우편 |
|---|---|---|
| 열 때 (은행원 / 우체통) | 비밀번호가 없으면 확인 표시 1 + 메뉴 0x5b7, 있으면 0 + 묻기 0x5b5 | 같음, 0x1c7 / 0x1c5 |
| 확인 | 0x5b6 (11 바이트). 맞으면 1 + 메뉴, 틀리면 0 + 0/2/0x1f | 0x1c6, 우체통 이벤트가 있는 자리에서만 (IsExistExtraEvent 4) |
| 메뉴 | 0x5b8: 1 → 은행 (0x1cd), 0 → 바꾸기 창 0x5b9 | 0x1c8: 1 → 우체통 0x1c3, 0 → 0x1c9 |
| 바꾸기 | 0x5ba → CUserDB::ChangeBankPass → 0x5bb (0 바뀜) | 0x1ca → 0x1cb |
| 확인 표시를 보는 곳 | 메뉴·바꾸기, 은행 돈·물건 넣고 빼기 | 메뉴·바꾸기, 편지 목록 (ProcessGetMailList) |

- 배틀 아레나·배틀 매치·배틀 서버(+0x46f0)에서는 묻지 않고 바로 연다. 배틀 리그는 빼기로 했으므로 해당 없음.
- 비밀번호는 캐릭터마다 (CUserDB 가 캐릭터 이름으로 바꾼다). 저장 칸 bankPass·mailPass.

## 창 (Zeus)
- 묻기: 메시지 창 0x43 (은행)·0x44 (우편), 0/0/0x101, OK·CANCEL, 입력은 SetPasswordMode(1) (0x10095371).
- 메뉴: ia-z21-ba (305,246) 190×108. ia-z21-bu (22,19) 0x1ef 은행 이용 (글 45,5) / 0x1f1 우체통 이용 (39,5), (22,44) 0x1f0 비밀번호 변경 (36,5), 닫기 (64,76).
- 바꾸기: ia-z23-ba (286,230) 227×141. 0x10d (20,27), 0x10e (20,70), 입력 (122,27)-(195,42)·(122,70)-(195,88), OK (59,105), CANCEL (109,105).
  OK: 둘이 다르면 0/0/0xb, 비었으면 0xa, 아니면 보내고 닫는다 (0x100792a0).
- 결과: 메뉴 창을 닫고 0 이면 0/0/0x198, 아니면 0x1ee.
