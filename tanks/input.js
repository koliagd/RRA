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
        document.getElementById('hint').textContent = 'Ваш танк подбит! Наблюдайте за боем или нажмите «Новый бой»';
    } else if (pointerLocked) {
        document.getElementById('hint').textContent = 'Мышь захвачена (ESC — отпустить) • ЛКМ/Пробел — огонь • WASD — езда • Shift/ПКМ — зум • Колесо — дистанция • R — выровнять';
    } else {
        document.getElementById('hint').textContent = 'ЛКМ/Пробел — огонь (и захват мыши) • ESC — отпустить курсор • WASD — езда • Shift/ПКМ — зум • R — выровнять';
    }
}

window.addEventListener('keydown', e => {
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

document.querySelectorAll('.t-btn').forEach(b => {
    const k = b.dataset.key;
    b.addEventListener('touchstart', e => { e.preventDefault(); keys[k] = true; b.classList.add('active'); });
    b.addEventListener('touchend', e => { e.preventDefault(); keys[k] = false; b.classList.remove('active'); });
});
document.getElementById('fire-btn').addEventListener('touchstart', e => { e.preventDefault(); player.shoot(); });

let matchOver = false;
const gunCircle = document.getElementById('gun-circle');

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
    if (matchOver) return;
    const aAlive = allies.filter(t => t.alive).length, eAlive = enemies.filter(t => t.alive).length;
    if (!eAlive || !aAlive) {
        matchOver = true;
        if (document.pointerLockElement) document.exitPointerLock();
        document.getElementById('msg-title').textContent = !eAlive ? 'Победа!' : 'Поражение!';
        document.getElementById('msg-desc').textContent = !eAlive ? 'Команда противника уничтожена.' : 'Вся ваша команда разбита.';
        document.getElementById('msg').style.display = 'block';
    } else if (!player.alive) {
        updateHintText();
    }
}
function resetGame() {
    matchOver = sniper = false;
    document.getElementById('msg').style.display = 'none';
    allTanks.forEach(t => t.reset());
    if (cameraRig) cameraRig.reset();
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
