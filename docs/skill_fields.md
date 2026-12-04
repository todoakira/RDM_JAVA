# 기술 자료 (skill00.rmi → data/skills.json) 값의 뜻

읽는 순서와 크기는 `CrSkillInfo::Serialize` (svMapServer 0x485750) 대로다. 오른쪽 칸은 서버 안 기술 정보의 자리.
요구 조건 셋은 `CheckSkillRequirement` (0x43c7b0) 에서 +0x14·+0x18·+0x1c 로 확인했다.

| 값 | 크기 | 자리 | 뜻 | 쓰는 곳 |
|---|---|---|---|---|
| a | 1 | +0x00 | 0 일반 기술, 1 특수 기술(DP 가 차야 씀), 2 몬스터 기술(181~221) | 효과 43 이면 a = 0 만 막음 (ProcessUseSkill 0x43c44c) |
| b | 글 | +0x24 | 이름·설명 글 번호 (글 무리 2 의 c 절, "이름@설명") | ui.js skText |
| c | 글 | +0x20 | 글 절 번호 (직업별) | ui.js skText |
| d | 4 | +0x04 | 아이콘 그림 번호 (int/d.png) | ui.js skIcon |
| e | 1 | +0x08 | 탄(Bul) 번호, 0 이면 없음 | client skillBul |
| f | 1 | +0x09 | 191개 모두 0 | — |
| g | 4 | +0x0c | 시전 동작 번호 | client skAct |
| h | 4 | +0x14 | 명성 요구 (CheckSkillRequirement) | skills.js usable |
| i | 4 | +0x18 | 레벨 요구 | skills.js usable |
| j | 1 | +0x1c | 직업(0~8). 몬스터 기술은 몬스터 모습 번호 | skills.js usable |
| k | 4 | +0x10 | 마력 소모. 10억 이상이면 최대 마력의 (k − 10억)% (DecreaseMP) | skills.js mpCost |
| l | 2 | +0x28 | 사거리. 10000 이상이면 범위 기술이고 반지름 = l − 10000, 0 이면 자기에게 | world.js skillCmd |
| m | 4 | +0x2c | 0 이 아니면 대상을 고르는 기술 (이름 뒤 0/0/0x58, Main.dll 0x100955a1) | ui.js |
| n | 1 | +0x30 | 기술 종류 (효과·분기표 번호. '#' 은 워프, '$' 는 이름으로 대상) | world.js 전체 |
| o | 4 | +0x34 | 위력(%) | skills.js damage |
| p | 4 | +0x38 | 덧붙는 값 (지속 시간 등, 종류마다 다름) | world.js |
