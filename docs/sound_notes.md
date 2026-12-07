# 소리 (RMA Main.dll, ExStage.dll)

코드: public/sound.js, public/client.js.

| 소리 | 원작 | 우리 |
|---|---|---|
| 배경음악 | 맵 번호 표 (Main.dll 0x10005458, CxDSMusic::Play 0x1002e6c0) | 맵마다 (assets/music.json, MIDI → OGG) |
| 캐릭터·총알 동작 소리 | 그림 묶음의 SOUND_SET (ExStage), 자리 소리 0x1002f226~ | frameSound, 거리·좌우 |
| 서버가 보내는 소리 | SendPlayWave·AllPlayWave (메시지 0xbe 경보, 사이렌 0x74, 우주선, 결혼식) | `wave` |
| 접속 화면 단추 | snd77 (0x1001d140), 대화상자 단추 처리 40 곳 | 첫 화면 1~6, 고르기 11~15, 칸 16~18, 직업 21~29, 만들기 OK·CANCEL, 로그인·새 ID·지우기 OK·CANCEL |
| 접속 화면 되풀이 | snd136 Play(1) (0x100105ec, 처음에 음악을 멈추고), 게임에 들어가면 Stop (0x1002bbb0) | Sound.title |
| `음악·`효과음 켜기/끄기 | 0x10005e50·0x10005e70 | setMusic·setSfx |

- GetSound (0x100ab014) 를 부르는 곳은 다섯 뿐이다: 0x88 셋(접속 화면 되풀이·멈춤·다시), 0x4d 하나(단추), 나머지 하나는 번호를 받아 내는 공통 함수 (동작 소리·`wave`).
- 게임 안 창 단추·아이템 줍기 같은 데에는 따로 소리가 없다 (원작에 부르는 곳이 없다).
- 프롤로그·크레딧 넘기기(41~52)와 머리·옷 색 칸은 소리가 없다. 캐릭터 칸 두 번 누름(같은 번호, 다른 처리)도 소리가 없다.
- 배틀 리그 캐릭터 창(bl-ch-*, 0x1006ea70~) 단추도 snd77 이지만 빼기로 한 기능이다.
- 4.4 의 CScriptManager PlayWave 는 새 퀘스트 체계 것이라 (표가 비어 있음) 해당 없음. 4.4 광복절 행사(ProcessIndependenceDayEvent)의 소리 0xdd~0x13f 도 행사 자체가 없다.
- 브라우저는 처음 누르기 전에는 소리를 막는다. 그래서 접속 화면 되풀이는 첫 누름 때 시작한다.
- 처음 쓰는 소리는 받는 동안 400ms 안에 받아지면 늦게라도 낸다 (그전에는 처음 한 번을 건너뛰었다).
