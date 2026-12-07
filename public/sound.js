'use strict';
// 소리: 배경음악과 효과음.
// 배경음악: 맵 번호마다 정해진 곡 (Main.dll 0x10005458 의 표 + rm3944cl.dll NewMapFix, tools/music_table.py → assets/music.json).
//   원본은 MIDI 다. 브라우저가 MIDI 를 재생하지 못해 GM 사운드폰트로 OGG 로 바꿔 두었다 (tools/midi2ogg.py → assets/bgm).
// 효과음: 그림 묶음(캐릭터·총알)의 동작마다 [소리 번호, 장면] 이 있다 (ExStage.dll SOUND_SET). 그 동작의 그 장면이 나올 때 snd<번호> 를 낸다.
const Sound = (() => {
  let music = null, cur = '', on = true, ctx = null, hold = false;
  const buffers = new Map(), waiting = new Map();
  try { on = localStorage.getItem('rmSound') !== 'off'; } catch (e) {}
  fetch('assets/music.json').then(r => r.json()).then(j => { music = j; if (pendingMap !== null) playMap(pendingMap); }).catch(() => {});
  const bgm = new Audio(); bgm.loop = true; bgm.volume = 0.5;
  let pendingMap = null;
  function trackOf(id) {
    if (!music) return null;
    return music.patch[id] || (id <= 188 ? music.maps[id] : null) || music.default;
  }
  function playMap(id) {
    pendingMap = id; if (!music) return;
    const t = trackOf(id); if (hold && t === cur) { hold = false; if (on && musicOn && bgm.src) bgm.play().catch(() => {}); }
    if (!t || t === cur) return;
    cur = t; bgm.src = `assets/bgm/${t}.ogg`; hold = false;
    if (on && musicOn) bgm.play().catch(() => {});
  }
  function ac() {
    if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  // 원작 대화 명령 `음악/`music 켜기·끄기 (Main.dll 0x10005e50: 음악만 묵음), `효과음/`sound 켜기·끄기 (0x10005e70: 효과음만)
  let musicOn = true, sfxOn = true;
  function setMusic(v) { musicOn = v; if (on && musicOn) { ac(); if (bgm.src) bgm.play().catch(() => {}); } else bgm.pause(); }
  function setSfx(v) { sfxOn = v; if (titleOn) setTitle(true); }
  // 결혼식 배경음악 (패킷 0x86d): 0 이면 끄고, 1 이면 다시 처음부터 (Zeus Main.dll 0x10031500 의 0x86d 갈래)
  function wedding(v) { hold = !v; if (hold) bgm.pause(); else { bgm.currentTime = 0; if (on && musicOn && bgm.src) bgm.play().catch(() => {}); } }
  // 자리 소리 (Main.dll 0x1002f226~0x1002f2a3, 0x1002825c~): 나와의 거리² ÷ 410000 이 1 이상이면 DirectSound 판 ±10000 (오른쪽이면 +, 왼쪽이면 −, 한 쪽만 들림),
  //   x 가 같으면 음량 −10000 (안 들림). 그보다 가까우면 가운데. 자리가 없으면(0,0) 가운데
  function play(no, vol = 1, dx = 0, dy = 0) {
    let pan = 0;
    if (dx * dx + dy * dy >= 410000) { if (dx === 0) return; pan = dx > 0 ? 1 : -1; }
    if (!on || !sfxOn || !no) return;
    const c = ac(); if (!c) return;
    let b = buffers.get(no);
    if (!b) {
      // 아직 받는 중: 400ms 안에 받아지면 늦게라도 낸다
      const q = waiting.get(no) || []; q.push([performance.now(), vol, pan]); waiting.set(no, q);
      if (b === undefined) {
        buffers.set(no, null);
        fetch(`assets/snd/snd${String(no).padStart(5, '0')}.wav`).then(r => r.ok ? r.arrayBuffer() : Promise.reject()).then(a => c.decodeAudioData(a))
          .then(d => { buffers.set(no, d); const now = performance.now(); for (const [t, v, p] of waiting.get(no) || []) if (now - t < 400 && v > 0) start(c, d, v, p); waiting.delete(no); }).catch(() => {});
      }
      return;
    }
    start(c, b, vol, pan);
  }
  function start(c, b, vol, pan) {
    const s = c.createBufferSource(), g = c.createGain(); g.gain.value = 0.7 * vol;
    s.buffer = b; if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; s.connect(g).connect(p).connect(c.destination); } else s.connect(g).connect(c.destination); s.start();
  }
  // 접속 화면 (첫 화면·캐릭터 고르기·만들기): 단추를 누르면 snd77 (Main.dll 0x1001d140, 대화상자 단추 처리 40 곳에서 부른다)
  function click() { play(77); }
  // 접속 화면 동안 snd136 을 되풀이한다 (0x100105ec Play(1)), 게임에 들어가면 멈춘다 (0x1002bbb0 Stop). DirectSound 소리라 효과음 설정을 따른다
  const title = new Audio('assets/snd/snd00136.wav'); title.loop = true; title.volume = 0.7; let titleOn = false;
  function setTitle(v) { titleOn = v; if (v && on && sfxOn) title.play().catch(() => {}); else { title.pause(); if (!v) title.currentTime = 0; } }
  // 그림 묶음의 동작 소리: 같은 동작이 시작될 때마다 한 번, 정해진 장면에서
  function frameSound(def, act, frameIdx, holder, key, dx = 0, dy = 0) {
    const e = def && def.snd && def.snd[act]; if (!e) return;
    if (frameIdx >= e[1] && holder[key] !== true) { holder[key] = true; play(e[0], 1, dx, dy); }
  }
  function toggle() {
    on = !on; try { localStorage.setItem('rmSound', on ? 'on' : 'off'); } catch (e) {}
    if (on && musicOn) { ac(); if (bgm.src) bgm.play().catch(() => {}); } else bgm.pause();
    if (titleOn) setTitle(true);
    return on;
  }
  // 브라우저는 사용자가 한 번 누르기 전에는 소리를 막는다
  addEventListener('pointerdown', () => { ac(); if (!buffers.has(77)) play(77, 0); if (on && musicOn && !hold && bgm.src && bgm.paused) bgm.play().catch(() => {}); if (titleOn && on && sfxOn && title.paused) title.play().catch(() => {}); }, { capture: true });
  return { playMap, play, frameSound, toggle, setMusic, setSfx, wedding, click, title: setTitle, get on() { return on; } };
})();
