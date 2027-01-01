// Boom Tanks — камера: самая простая схема, без пружин и коллизий.
//
// Обычный режим: камера строго позади танка на фиксированной дистанции,
// взгляд — вперёд по yaw камеры. Никакого сглаживания и рывков по высоте:
// куда танк — туда и картинка.
//
// Снайперский режим (Shift/ПКМ): камера прямо НА КОНЧИКЕ ДУЛА, взгляд строго
// вдоль ствола. Центральный прицел при этом совпадает с осью ствола —
// куда смотрит дуло, туда и летит снаряд.
//
// Вращение: мышь в pointer lock или с зажатой ЛКМ; на телефоне — свайп
// одним пальцем по полю. Q/E тоже крутят обзор. Порядок загрузки: после
// input.js (нужны keys), до game.js (дёргает update).

const cameraRig = (() => {
    let yaw = Math.PI, pitch = 0.14;
    const DIST = 8.4;
    const _muzzle = new THREE.Vector3();
    const _breech = new THREE.Vector3();
    const _look = new THREE.Vector3();
    // Плавное следование: срезает качку подвески и микродёргания камеры;
    // большие прыжки (респавн, смена режима) — мгновенным снапом, без пролёта через полкарты.
    const _sPos = new THREE.Vector3(), _sLook = new THREE.Vector3();
    const _dPos = new THREE.Vector3(), _dLook = new THREE.Vector3();
    let smoothInit = false;
    function applySmooth(dt, snapDist, posRate, lookRate) {
        if (!smoothInit || _sPos.distanceTo(_dPos) > snapDist) {
            _sPos.copy(_dPos); _sLook.copy(_dLook); smoothInit = true;
        } else {
            _sPos.lerp(_dPos, 1 - Math.exp(-posRate * dt));
            _sLook.lerp(_dLook, 1 - Math.exp(-lookRate * dt));
        }
        camera.position.copy(_sPos);
        camera.lookAt(_sLook);
    }

    function reset() { yaw = Math.PI; pitch = 0.14; smoothInit = false; }

    let wasSniping = false;
    function update(dt, active) {
        if (keys['KeyQ']) yaw += 1.6 * dt;
        if (keys['KeyE']) yaw -= 1.6 * dt;

        const sniping = !!(sniper && player && player.alive);
        if (sniping && !wasSniping) {
            // Вход в прицел: виртуальный луч обзора синхронизируем с текущим стволом,
            // чтобы картинка не прыгала (barrelPitch < 0 — ствол поднят).
            yaw = player.yaw + player.turretYaw;
            pitch = Math.max(-0.85, Math.min(0.68, player.barrelPitch));
        }
        if (!sniping && wasSniping && pitch < -0.08) pitch = -0.08; // выход: обычная камера не ниже -0.08
        wasSniping = sniping;
        const targetFov = sniping ? FOV_ZOOM : FOV_NORM;
        if (Math.abs(camera.fov - targetFov) > 0.05) {
            camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 10);
            camera.updateProjectionMatrix();
        }

        if (sniping) {
            // Камера из дула: чуть впереди дульного тормоза, взгляд вдоль ствола.
            player.root.updateMatrixWorld(true);
            _muzzle.set(0, 0, (player.muzzleZ || 2.28) + 0.17);
            player.barrel.localToWorld(_muzzle);
            _breech.set(0, 0, 0);
            player.barrel.localToWorld(_breech);
            _look.subVectors(_muzzle, _breech).normalize().multiplyScalar(60).add(_muzzle);
            _dPos.copy(_muzzle); _dLook.copy(_look);
            applySmooth(dt, 6, 26, 26); // у дула следуем быстро, но без вибрации корпуса
            return;
        }

        const cp = Math.cos(pitch), sp = Math.sin(pitch);
        _dPos.set(
            active.pos.x - Math.sin(yaw) * cp * DIST,
            active.pos.y + 1.55 + sp * DIST,
            active.pos.z - Math.cos(yaw) * cp * DIST
        );
        const wm = ARENA / 2 - 0.8;
        _dPos.x = Math.max(-wm, Math.min(wm, _dPos.x));
        _dPos.z = Math.max(-wm, Math.min(wm, _dPos.z));
        _dPos.y = Math.max(_dPos.y, getGroundY(_dPos.x, _dPos.z) + 0.85);
        _dLook.set(
            active.pos.x + Math.sin(yaw) * 10,
            active.pos.y + 1.9 - Math.sin(pitch) * 4,
            active.pos.z + Math.cos(yaw) * 10
        );
        applySmooth(dt, 10, 9, 13);
    }

    // --- Ввод камеры: только вращение, ничего лишнего ---
    const el = renderer.domElement;
    let dragging = false, lastX = 0, lastY = 0;
    let touchId = null, lastTX = 0, lastTY = 0;

    function rotate(dx, dy) {
        const sens = sniper ? 0.0022 : 0.0042;
        yaw -= dx * sens;
        pitch = Math.max(sniper ? -0.85 : -0.08, Math.min(0.68, pitch + dy * sens)); // в прицеле луч ходит вверх и вниз за стволом (ствол в прицеле опускается, PR-фикс); без прицела вниз можно смотреть, но ствол не опускается
    }

    el.addEventListener('mousedown', e => {
        if (e.button === 0) { dragging = true; lastX = e.clientX; lastY = e.clientY; }
    });
    window.addEventListener('mouseup', () => { dragging = false; });
    window.addEventListener('mousemove', e => {
        if (document.pointerLockElement === el) {
            rotate(e.movementX, e.movementY);
            return;
        }
        if (dragging) {
            rotate((e.clientX - lastX) * 1.35, (e.clientY - lastY) * 1.35);
            lastX = e.clientX; lastY = e.clientY;
        }
    });
    el.addEventListener('contextmenu', e => e.preventDefault());

    el.addEventListener('touchstart', e => {
        if (touchId === null && e.changedTouches.length) {
            const t = e.changedTouches[0];
            touchId = t.identifier; lastTX = t.clientX; lastTY = t.clientY;
        }
    }, { passive: true });
    el.addEventListener('touchmove', e => {
        for (let t of e.changedTouches) {
            if (t.identifier === touchId) {
                rotate(t.clientX - lastTX, t.clientY - lastTY);
                lastTX = t.clientX; lastTY = t.clientY;
            }
        }
    }, { passive: true });
    const endTouch = e => {
        for (let t of e.changedTouches) if (t.identifier === touchId) touchId = null;
    };
    el.addEventListener('touchend', endTouch, { passive: true });
    el.addEventListener('touchcancel', endTouch, { passive: true });

    return { update, reset, rotate, viewYawPitch: () => ({ yaw, pitch }) };
})();
