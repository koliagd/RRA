// Boom Tanks — клавиатура, огонь, HUD, рестарт боя.
// Классические скрипты с общей областью видимости: порядок тегов в boom-tanks.html важен, не переставлять.
let pointerLocked = false;
const keys = {};

function requestLock() {
    const el = renderer.domElement;
    if (!pointerLocked && el.requestPointerLock) {
        try {
            const res = el.requestPointerLock();
            if (res && res.catch) res.catch(() => {});
        } catch (err) {}
    }
}

document.addEventListener('pointerlockchange', () => {
    pointerLocked = document.pointerLockElement === renderer.domElement;
    updateHintText();
});

function updateHintText() {
    if (!player.alive) {
        document.getElementById('hint').textContent = 'Танк подбит! Возрождение через несколько секунд…';
    } else if (pointerLocked) {
        document.getElementById('hint').textContent = 'Мышь захвачена (ESC — отпустить) • ЛКМ/Пробел — огонь • WASD — езда • Shift/ПКМ — зум R — выровнять • P — пауза';
    } else {
        document.getElementById('hint').textContent = 'ЛКМ/Пробел — огонь (и захват мыши) • ESC — отпустить курсор • WASD — езда • Shift/ПКМ — зум • R — выровнять • P — пауза';
    }
}

// Пауза: игровой цикл в game.js при paused только перерендеривает кадр.
var paused = false;
function setPaused(v) {
    paused = v !== undefined ? !!v : !paused;
    const ov = document.getElementById('pause');
    if (ov) ov.style.display = paused ? 'block' : 'none';
    const btn = document.getElementById('pause-btn');
    if (btn) { btn.textContent = paused ? '▶' : '⏸'; if (btn.setAttribute) btn.setAttribute('aria-pressed', String(paused)); btn.title = paused ? 'Продолжить (P)' : 'Пауза (P)'; }
    if (paused) {
        for (const k in keys) keys[k] = false;
        document.querySelectorAll('.t-btn.active').forEach(b => b.classList.remove('active'));
        const fb = document.getElementById('fire-btn'); if (fb && fb.classList) fb.classList.remove('active');
        if (document.exitPointerLock) document.exitPointerLock();
    }
}
document.getElementById('pause-btn').addEventListener('click', () => setPaused());
document.getElementById('pause-resume-btn').addEventListener('click', () => { setPaused(false); requestLock(); });
document.getElementById('pause-reset-btn').addEventListener('click', () => resetGame());
document.addEventListener('visibilitychange', () => { if (document.hidden && !paused) setPaused(true); });

// Полный экран: кнопка в HUD, иконка переключается по событию смены режима.
const fsRootEl = document.documentElement || null;
function syncFsBtn() {
    const btn = document.getElementById('fs-btn'); if (!btn) return;
    const on = !!(document.fullscreenElement || document.webkitFullscreenElement);
    btn.textContent = on ? '✕' : '⛶';
    if (btn.setAttribute) btn.setAttribute('aria-label', on ? 'Выйти из полноэкранного режима' : 'На весь экран');
}
{
    const fsBtn0 = document.getElementById('fs-btn');
    if (fsBtn0 && (!fsRootEl || !(fsRootEl.requestFullscreen || fsRootEl.webkitRequestFullscreen))) fsBtn0.style.display = 'none';
    if (fsBtn0) fsBtn0.addEventListener('click', async () => {
        try {
            if (document.fullscreenElement || document.webkitFullscreenElement) {
                if (document.exitFullscreen) await document.exitFullscreen(); else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
            } else if (fsRootEl) {
                if (fsRootEl.requestFullscreen) { const pr = fsRootEl.requestFullscreen({ navigationUI: 'hide' }); if (pr && pr.catch) pr.catch(() => {}); }
                else fsRootEl.webkitRequestFullscreen();
            }
        } catch (err) {}
        syncFsBtn();
    });
    document.addEventListener('fullscreenchange', syncFsBtn);
    document.addEventListener('webkitfullscreenchange', syncFsBtn);
    syncFsBtn();
}

window.addEventListener('keydown', e => {
    if (e.code === 'KeyP' && !e.repeat) { setPaused(); return; }
    keys[e.code] = true;
    if (e.code === 'Space') { e.preventDefault(); player.shoot(); }
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') sniper = !sniper;
    if (e.code === 'KeyR') { player.pos.y += 1.5; player.pitch = player.roll = 0; player.vVel = 4; }
});
window.addEventListener('keyup', e => keys[e.code] = false);

renderer.domElement.addEventListener('mousedown', e => {
    if (e.button === 0) {
        if (!matchOver) {
            player.shoot();
            if (!pointerLocked) requestLock();
        }
    } else if (e.button === 2) sniper = !sniper;
});

// Мобильное управление на pointer-событиях: работает и для касаний, и для мыши,
// несколько кнопок сразу (езда + огонь) не мешают друг другу.
function bindHold(el, down, up) {
    if (!el) return;
    el.addEventListener('pointerdown', e => { e.preventDefault(); down(); });
    const off = e => { if (e) e.preventDefault(); up(); };
    el.addEventListener('pointerup', off);
    el.addEventListener('pointercancel', off);
    el.addEventListener('pointerleave', off);
    el.addEventListener('contextmenu', e => e.preventDefault());
}
document.querySelectorAll('.t-btn').forEach(b => {
    const k = b.dataset.key;
    bindHold(b, () => { keys[k] = true; b.classList.add('active'); }, () => { keys[k] = false; b.classList.remove('active'); });
});
const fireBtnEl = document.getElementById('fire-btn');
bindHold(fireBtnEl, () => { if (!paused && !matchOver) player.shoot(); if (fireBtnEl.classList) fireBtnEl.classList.add('active'); }, () => { if (fireBtnEl.classList) fireBtnEl.classList.remove('active'); });
const snipeBtnTouch = document.getElementById('snipe-btn');
if (snipeBtnTouch) {
    snipeBtnTouch.addEventListener('pointerdown', e => { e.preventDefault(); if (!paused) sniper = !sniper; });
    snipeBtnTouch.addEventListener('contextmenu', e => e.preventDefault());
}

let matchOver = false;

function updateHUD() {
    const bar = document.getElementById('hp-bar'), pct = Math.max(0, (player.hp / player.specs.hp) * 100);
    bar.style.width = pct + '%';
    bar.style.backgroundColor = pct > 50 ? '#2ecc71' : (pct > 25 ? '#f1c40f' : '#e74c3c');
}
function updateDots() {
    const ad = document.getElementById('ally-dots').children, ed = document.getElementById('enemy-dots').children;
    allies.forEach((t, i) => ad[i].className = 'dot ally ' + (t.alive ? 'alive' : 'dead'));
    enemies.forEach((t, i) => ed[i].className = 'dot enemy ' + (t.alive ? 'alive' : 'dead'));
}
function checkEnd() {
    // Матч бесконечный: подбитые танки возрождаются на своих точках (логика — в game.js),
    // экрана победы/поражения больше нет, «Новый бой» по-прежнему всё сбрасывает.
    updateDots();
    if (!player.alive) updateHintText();
}
function resetGame() {
    setPaused(false);
    matchOver = sniper = false;
    document.getElementById('msg').style.display = 'none';
    document.getElementById('msg-btn').style.display = '';
    allTanks.forEach(t => t.reset());
    if (cameraRig) cameraRig.reset();
    if (typeof clearDuelPairs === 'function') clearDuelPairs();
    shells.forEach(s => scene.remove(s.mesh)); shells = [];
    updateHUD(); updateDots(); spawnBlocks(); updateHintText();
}
document.getElementById('reset-btn').addEventListener('click', resetGame);
document.getElementById('msg-btn').addEventListener('click', resetGame);
window.addEventListener('resize', () => {
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
    buildRenderTargets();
});
