(() => {
  'use strict';
  const R = window.RRA;
  // Звук — реальные файлы пользователя в audio/ (список и требования: audio/README.md).
  // Файлов может не быть — тогда просто тихо: никаких синтезированных «бипов» браузера.
  // Однократные звуки играют из декодированных WebAudio-буферов (старт мгновенный,
  // с обрезкой тишины в начале файла) с фолбэком на предзагруженные <audio>.
  const FILES = {
    click: 'audio/click.wav', // пользовательский файл в wav — так и играем
    jump: 'audio/jump.mp3',
    whoosh: 'audio/whoosh.mp3',
    swoosh: 'audio/swoosh.mp3',
    land: 'audio/land.mp3',
    collect: 'audio/collect.mp3',
    orb: 'audio/orb.mp3',
    crash: 'audio/crash.mp3',
    roll: 'audio/roll.mp3',
    fall: 'audio/fall.mp3' // необязательный файл пользователя; без него — генерируемый шум ветра
  };
  const hasAudio = typeof Audio !== 'undefined';
  const els = {}; // предзагруженные элементы (фолбэк и прогрев кэша)
  if (hasAudio) for (const name in FILES) {
    try { const a = new Audio(FILES[name]); a.preload = 'auto'; a.load(); els[name] = a; } catch (e) { /* тихо */ }
  }
  let ctx = null, master = null, unlocked = false, rollEl = null, rollBroken = false;
  const buffers = {}; // name -> {buf, off}
  let rollSrc = null, rollGain = null, fallSrc = null, fallGain = null, fallFilter = null, fallFileSrc = null, fallHiss = null;
  function leadingSilence(buf) { // обрезка падинга в начале файла: звук стартует сразу
    const a = buf.getChannelData(0), b = buf.numberOfChannels > 1 ? buf.getChannelData(1) : a;
    const limit = Math.min(a.length, Math.floor(buf.sampleRate * .5));
    for (let i = 0; i < limit; i++) if (Math.abs(a[i]) > .02 || Math.abs(b[i]) > .02) return i / buf.sampleRate;
    return 0;
  }
  function loadBuffers() {
    if (!ctx || typeof fetch === 'undefined') return;
    for (const name in FILES) {
      fetch(FILES[name]).then(r => r.arrayBuffer()).then(ab => ctx.decodeAudioData(ab))
        .then(buf => { buffers[name] = { buf, off: name === 'roll' ? 0 : leadingSilence(buf) }; })
        .catch(() => { /* нет файла — фолбэк на <audio> тоже промолчит */ });
    }
  }
  function ensureCtx() {
    if (ctx) return ctx;
    const AC = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
    if (!AC) return null;
    try {
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = .9; master.connect(ctx.destination);
      loadBuffers();
    } catch (e) { ctx = null; }
    return ctx;
  }
  function unlock() {
    unlocked = true;
    const c = ensureCtx();
    if (c && c.state === 'suspended') c.resume().catch(() => {});
  }
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);
  }
  function play(name, vol = 1, rate = 1) {
    if (!hasAudio || !unlocked || !FILES[name]) return;
    const c = ensureCtx(), rec = c && buffers[name];
    if (c && rec) { // мгновенный старт из буфера
      try {
        const src = c.createBufferSource();
        src.buffer = rec.buf; src.playbackRate.value = rate;
        const g = c.createGain(); g.gain.value = Math.max(0, Math.min(1, vol));
        src.connect(g); g.connect(master);
        src.start(0, rec.off || 0);
      } catch (e) { /* тихо */ }
      return;
    }
    try { // фолбэк: предзагруженный элемент
      const a = els[name];
      if (!a) return;
      a.currentTime = 0; a.volume = Math.max(0, Math.min(1, vol)); a.playbackRate = rate;
      const p = a.play();
      if (p && p.catch) p.catch(() => {});
    } catch (e) { /* тихо */ }
  }
  function setRoll(level) { // level 0..1: громкость/питч качения; 0 — выключить (вызывает loop только когда яблоко реально катится)
    const target = Math.max(0, Math.min(1, level || 0));
    if (!hasAudio || !unlocked) return;
    const c = ensureCtx(), rec = c && buffers.roll;
    if (c && rec) {
      try {
        if (target > 0.02) {
          if (!rollSrc) {
            rollSrc = c.createBufferSource(); rollSrc.buffer = rec.buf; rollSrc.loop = true;
            rollGain = c.createGain(); rollGain.gain.value = 0;
            rollSrc.connect(rollGain); rollGain.connect(master);
            rollSrc.start();
          }
          rollGain.gain.setTargetAtTime(target * .45, c.currentTime, .08);
          rollSrc.playbackRate.setTargetAtTime(.7 + target * .7, c.currentTime, .1);
        } else if (rollGain) rollGain.gain.setTargetAtTime(0, c.currentTime, .06);
      } catch (e) { /* тихо */ }
      return;
    }
    if (rollBroken) return;
    try {
      if (target > 0.02) {
        if (!rollEl) { rollEl = els.roll || new Audio(FILES.roll); rollEl.loop = true; rollEl.addEventListener('error', () => { rollBroken = true; }, { once: true }); }
        if (rollEl.paused) { const p = rollEl.play(); if (p && p.catch) p.catch(() => { rollBroken = true; }); }
        rollEl.volume = target * .45;
        rollEl.playbackRate = .7 + target * .7;
      } else if (rollEl && !rollEl.paused) rollEl.pause();
    } catch (e) { rollBroken = true; }
  }
  function makeNoiseBuffer(c) { // бесшовный шум ветра (2 с, кроссфейд хвоста в голову)
    const len = Math.floor(c.sampleRate * 2), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const F = Math.floor(c.sampleRate * .25);
    for (let i = 0; i < F; i++) { const t = i / F, idx = len - F + i; d[idx] = d[idx] * (1 - t) + d[i] * t; }
    return buf;
  }
  function setFall(level, whistle) { // уровень падения 0..1; whistle=true — свал за стол: нарастающий свист вместо гула
    const target = Math.max(0, Math.min(1, level || 0));
    if (!hasAudio || !unlocked) return;
    const c = ensureCtx();
    if (!c) return;
    try {
      const rec = buffers.fall;
      if (rec) { // файл пользователя в приоритете
        if (fallSrc) { try { fallSrc.stop(); } catch (e) {} fallSrc = null; }
        if (target > 0.02) {
          if (!fallFileSrc) {
            fallFileSrc = c.createBufferSource(); fallFileSrc.buffer = rec.buf; fallFileSrc.loop = true;
            const g = c.createGain(); g.gain.value = 0;
            fallFileSrc.connect(g); g.connect(master);
            fallFileSrc._gain = g;
            fallFileSrc.start();
          }
          fallFileSrc._gain.gain.setTargetAtTime(target * .55, c.currentTime, .09);
          fallFileSrc.playbackRate.setTargetAtTime(.8 + target * .5, c.currentTime, .12);
        } else if (fallFileSrc) fallFileSrc._gain.gain.setTargetAtTime(0, c.currentTime, .07);
        return;
      }
      if (!fallSrc) { // два генератора на одном шуме: A — прежний lowpass (обычное падение в игре); B — свист для свала за стол
        fallSrc = c.createBufferSource(); fallSrc.buffer = makeNoiseBuffer(c); fallSrc.loop = true;
        fallFilter = c.createBiquadFilter(); fallFilter.type = 'lowpass'; fallFilter.frequency.value = 500; fallFilter.Q.value = .7;
        fallGain = c.createGain(); fallGain.gain.value = 0;
        fallSrc.connect(fallFilter); fallFilter.connect(fallGain); fallGain.connect(master);
        const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 1.8;
        fallHiss = c.createGain(); fallHiss.gain.value = 0;
        fallSrc.connect(bp); bp.connect(fallHiss); fallHiss.connect(master);
        fallSrc._bp = bp;
        fallSrc.start();
      }
      const tt = c.currentTime;
      if (whistle) { // за стол: частота свиста растёт с разгоном падения, ровного гула нет
        fallGain.gain.setTargetAtTime(0, tt, .08);
        fallHiss.gain.setTargetAtTime(target * .4, tt, .09);
        fallSrc._bp.frequency.setTargetAtTime(500 + target * 2600, tt, .15);
        fallSrc.playbackRate.setTargetAtTime(.8 + target * .7, tt, .15);
      } else { // обычное падение в игре — прежний звук (lowpass)
        fallGain.gain.setTargetAtTime(target * .5, tt, .09);
        fallFilter.frequency.setTargetAtTime(400 + target * 1600, tt, .12);
        if (fallHiss) fallHiss.gain.setTargetAtTime(0, tt, .08);
        fallSrc.playbackRate.setTargetAtTime(1, tt, .2);
      }
    } catch (e) { /* тихо */ }
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('pointerdown', e => {
      if (e.target && e.target.closest && e.target.closest('button')) play('click', .7);
    });
    document.addEventListener('visibilitychange', () => { // вкладку свернули — качение не должно играть «на фоне»
      if (document.hidden) {
        if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {});
        if (rollEl && !rollEl.paused) rollEl.pause();
      } else if (ctx && ctx.state === 'suspended' && unlocked) ctx.resume().catch(() => {});
    });
  }
  R.sfx = {
    play, setRoll, setFall, files: FILES,
    click: () => play('click', .7),
    jump: () => play('jump', .8),
    whoosh: () => play(Math.random() < .5 ? 'whoosh' : 'swoosh', .5), // два файла пользователя — случайный вариант
    land: imp => play('land', Math.min(1, .3 + (imp || 0) * .04)),
    collect: () => play('collect', .9),
    orb: () => play('orb', .9),
    crash: () => play('crash', 1)
  };
})();
