(() => {
  'use strict';
  const R = window.RRA;
  // Звук — реальные файлы пользователя в audio/ (список, длительности, где брать: audio/README.md).
  // Файлов может не быть — тогда просто тихо: никаких синтезированных «бипов» браузера.
  const FILES = {
    click: 'audio/click.wav', // пользовательский файл в wav — так и играем
    jump: 'audio/jump.mp3',
    whoosh: 'audio/whoosh.mp3',
    swoosh: 'audio/swoosh.mp3',
    land: 'audio/land.mp3',
    collect: 'audio/collect.mp3',
    orb: 'audio/orb.mp3',
    crash: 'audio/crash.mp3',
    roll: 'audio/roll.mp3'
  };
  const hasAudio = typeof Audio !== 'undefined';
  let unlocked = false, rollEl = null, rollBroken = false;
  const unlock = () => { unlocked = true; };
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);
  }
  function play(name, vol = 1, rate = 1) {
    if (!hasAudio || !unlocked || !FILES[name]) return;
    try {
      const a = new Audio(FILES[name]);
      a.volume = Math.max(0, Math.min(1, vol));
      a.playbackRate = rate;
      const p = a.play();
      if (p && p.catch) p.catch(() => {});
    } catch (e) { /* нет файла — молчим */ }
  }
  function setRoll(level) { // level 0..1: громкость/питч качения по скорости; 0 — выключить
    const target = Math.max(0, Math.min(1, level || 0));
    if (!hasAudio || !unlocked || rollBroken) return;
    try {
      if (target > 0.02) {
        if (!rollEl) {
          rollEl = new Audio(FILES.roll);
          rollEl.loop = true;
          rollEl.addEventListener('error', () => { rollBroken = true; }, { once: true });
        }
        if (rollEl.paused) { const p = rollEl.play(); if (p && p.catch) p.catch(() => { rollBroken = true; }); }
        rollEl.volume = target * 0.45;
        rollEl.playbackRate = 0.7 + target * 0.7;
      } else if (rollEl && !rollEl.paused) rollEl.pause();
    } catch (e) { rollBroken = true; }
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('pointerdown', e => {
      if (e.target && e.target.closest && e.target.closest('button')) play('click', .7);
    });
  }
  R.sfx = {
    play, setRoll, files: FILES,
    click: () => play('click', .7),
    jump: () => play('jump', .8),
    whoosh: () => play(Math.random() < .5 ? 'whoosh' : 'swoosh', .5), // два файла пользователя — случайный вариант
    land: imp => play('land', Math.min(1, .3 + (imp || 0) * .04)),
    collect: () => play('collect', .9),
    orb: () => play('orb', .9),
    crash: () => play('crash', 1)
  };
})();
