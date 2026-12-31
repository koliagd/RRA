// Boom Tanks — камера: плавный орбитальный риг с коллизиями.
//
// Раньше камера жёстко сидела на точке танка: каждая кочка рельефа,
// рывок корпуса и телепорт в снайперский режим давали дёрганую картинку.
// Здесь:
//  - позиция и точка взгляда сглаживаются экспоненциальным демпфированием
//    (камера слегка отстаёт и «ведёт» цель с упреждением по скорости танка);
//  - дистанцию можно крутить колесом мыши или щипком на телефоне;
//  - отрезок «танк -> камера» проверяется против AABB избушек/деревьев,
//    и камера подтягивается вплотную, чтобы не уходить внутрь зданий;
//  - снайперский режим — плавный бленд (0..1) от орбиты к точке у ствола
//    с одновременным изменением FOV, без телепорта;
//  - вращение — мышью с зажатой ЛКМ или в pointer lock, тачем — свайпом
//    по полю (раньше камера вертелась от любого движения мыши).
//
// Порядок загрузки: после input.js (нужны keys), до game.js (дёргает update).

const cameraRig = (() => {
    let yaw = Math.PI, pitch = 0.16;
    let targetDist = 8.6, dist = 8.6;
    let sniperBlend = 0;
    let posSmooth = null, lookSmooth = null;

    const _anchor = new THREE.Vector3();
    const _desired = new THREE.Vector3();
    const _sniperPos = new THREE.Vector3();
    const _sniperLook = new THREE.Vector3();
    const _lookDesired = new THREE.Vector3();
    const _seg = new THREE.Vector3();

    const clampPitch = v => Math.max(-0.12, Math.min(0.9, v));
    const clampDist = v => Math.max(5, Math.min(15.5, v));

    function reset() {
        yaw = Math.PI; pitch = 0.16;
        targetDist = dist = 8.6;
        sniperBlend = 0;
        posSmooth = null; lookSmooth = null;
    }

    // Есть ли пересечение отрезка anchor->anchor+seg с AABB (slab-тест).
    // Возвращает t входа (0..1) или -1.
    function segmentBoxT(anchor, seg, minX, minY, minZ, maxX, maxY, maxZ) {
        let tmin = 0, tmax = 1;
        const o = [anchor.x, anchor.y, anchor.z];
        const d = [seg.x, seg.y, seg.z];
        const lo = [minX, minY, minZ];
        const hi = [maxX, maxY, maxZ];
        for (let i = 0; i < 3; i++) {
            if (Math.abs(d[i]) < 1e-8) {
                if (o[i] < lo[i] || o[i] > hi[i]) return -1;
            } else {
                let t1 = (lo[i] - o[i]) / d[i];
                let t2 = (hi[i] - o[i]) / d[i];
                if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
                if (t1 > tmin) tmin = t1;
                if (t2 < tmax) tmax = t2;
                if (tmin > tmax) return -1;
            }
        }
        return tmin;
    }

    // Максимальная длина отрезка anchor->desired без захода в препятствия.
    function collideLength(anchor, desiredPos) {
        _seg.subVectors(desiredPos, anchor);
        const len = _seg.length();
        if (len < 1e-4) return len;
        let best = len;
        // Избушки и деревья: obstacles хранит центр, полуразмеры и верх (h).
        for (let i = 0; i < obstacles.length; i++) {
            const o = obstacles[i];
            const t = segmentBoxT(anchor, _seg,
                o.x - o.hw - 0.45, -3, o.z - o.hd - 0.45,
                o.x + o.hw + 0.45, o.h + 0.3, o.z + o.hd + 0.45);
            if (t > 0.02 && t < 1) {
                const hitDist = t * len - 0.45;
                if (hitDist > 1.3 && hitDist < best) best = hitDist;
            }
        }
        return best;
    }

    function update(dt, active) {
        if (keys['KeyQ']) yaw += 1.7 * dt;
        if (keys['KeyE']) yaw -= 1.7 * dt;

        const wantSniper = !!(sniper && player && player.alive);
        const blendSpeed = wantSniper ? 9 : 6;
        sniperBlend += ((wantSniper ? 1 : 0) - sniperBlend) * Math.min(1, dt * blendSpeed);
        if (Math.abs(sniperBlend - (wantSniper ? 1 : 0)) < 0.002) sniperBlend = wantSniper ? 1 : 0;

        dist += (targetDist - dist) * Math.min(1, dt * 8);

        // Точка привязки: центр танка + лёгкое упреждение по скорости,
        // чтобы при езде камера не отставала рывком.
        _anchor.set(
            active.pos.x + active.vel.x * 0.08,
            active.pos.y + 1.9,
            active.pos.z + active.vel.z * 0.08
        );

        const effDist = dist * (1 - sniperBlend) + 1.1 * sniperBlend;
        const cp = Math.cos(pitch), sp = Math.sin(pitch);
        _desired.set(
            _anchor.x - Math.sin(yaw) * cp * effDist,
            _anchor.y + sp * effDist,
            _anchor.z - Math.cos(yaw) * cp * effDist
        );

        const pull = collideLength(_anchor, _desired);
        const fullLen = _anchor.distanceTo(_desired);
        if (pull < fullLen) _desired.sub(_anchor).setLength(Math.max(pull, 1.2)).add(_anchor);

        const wm = ARENA / 2 - 0.8;
        _desired.x = Math.max(-wm, Math.min(wm, _desired.x));
        _desired.z = Math.max(-wm, Math.min(wm, _desired.z));
        _desired.y = Math.max(_desired.y, getGroundY(_desired.x, _desired.z) + 0.55);

        if (player && player.alive) {
            // Снайперская точка: у ствола, чуть правее оси башни.
            _sniperPos.set(
                player.pos.x + Math.sin(yaw) * 0.8 + Math.cos(yaw) * 0.35,
                player.pos.y + 1.72,
                player.pos.z + Math.cos(yaw) * 0.8 - Math.sin(yaw) * 0.35
            );
            _desired.lerp(_sniperPos, sniperBlend);
        }

        _lookDesired.set(
            active.pos.x + Math.sin(yaw) * 10 + active.vel.x * 0.22,
            active.pos.y + 1.9 - Math.sin(pitch) * 4,
            active.pos.z + Math.cos(yaw) * 10 + active.vel.z * 0.22
        );
        if (player && player.alive && sniperBlend > 0.01) {
            _sniperLook.set(
                _sniperPos.x + Math.sin(yaw) * cp * 30,
                _sniperPos.y - sp * 30,
                _sniperPos.z + Math.cos(yaw) * cp * 30
            );
            _lookDesired.lerp(_sniperLook, sniperBlend);
        }

        if (!posSmooth) {
            posSmooth = _desired.clone();
            lookSmooth = _lookDesired.clone();
        }
        // В снайперском режиме риг заметно жёстче, в обычном — мягче.
        const stiffPos = sniperBlend > 0.5 ? 26 : 10;
        const stiffLook = sniperBlend > 0.5 ? 30 : 16;
        posSmooth.lerp(_desired, 1 - Math.exp(-stiffPos * dt));
        lookSmooth.lerp(_lookDesired, 1 - Math.exp(-stiffLook * dt));

        camera.position.copy(posSmooth);
        camera.lookAt(lookSmooth);

        const fov = FOV_NORM + (FOV_ZOOM - FOV_NORM) * sniperBlend;
        if (Math.abs(camera.fov - fov) > 0.05) {
            camera.fov = fov;
            camera.updateProjectionMatrix();
        }
    }

    // --- Ввод камеры ---
    const el = renderer.domElement;
    let dragging = false, lastX = 0, lastY = 0;
    const touchPointers = new Map();
    let pinchDist = 0;

    function rotateBy(dx, dy) {
        const sens = sniperBlend > 0.5 ? 0.0020 : 0.0042;
        yaw -= dx * sens;
        pitch = clampPitch(pitch + dy * sens);
    }

    el.addEventListener('mousedown', e => {
        if (e.button === 0) { dragging = true; lastX = e.clientX; lastY = e.clientY; }
    });
    window.addEventListener('mouseup', () => { dragging = false; });
    window.addEventListener('mousemove', e => {
        if (document.pointerLockElement === el) {
            rotateBy(e.movementX, e.movementY);
            return;
        }
        if (dragging) {
            rotateBy((e.clientX - lastX) * 1.25, (e.clientY - lastY) * 1.25);
            lastX = e.clientX; lastY = e.clientY;
        }
    });
    el.addEventListener('wheel', e => {
        e.preventDefault();
        targetDist = clampDist(targetDist + Math.sign(e.deltaY) * 1.1);
    }, { passive: false });
    el.addEventListener('contextmenu', e => e.preventDefault());

    el.addEventListener('touchstart', e => {
        for (let t of e.changedTouches) touchPointers.set(t.identifier, { x: t.clientX, y: t.clientY });
        if (touchPointers.size === 2) {
            const pts = [...touchPointers.values()];
            pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        }
    }, { passive: true });
    el.addEventListener('touchmove', e => {
        for (let t of e.changedTouches) {
            const prev = touchPointers.get(t.identifier);
            if (!prev) continue;
            if (touchPointers.size === 1) {
                rotateBy((t.clientX - prev.x) * 1.4, (t.clientY - prev.y) * 1.4);
            }
            touchPointers.set(t.identifier, { x: t.clientX, y: t.clientY });
        }
        if (touchPointers.size === 2) {
            const pts = [...touchPointers.values()];
            const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
            if (pinchDist > 0) targetDist = clampDist(targetDist - (d - pinchDist) * 0.03);
            pinchDist = d;
        }
    }, { passive: true });
    const endTouch = e => {
        for (let t of e.changedTouches) touchPointers.delete(t.identifier);
        if (touchPointers.size < 2) pinchDist = 0;
    };
    el.addEventListener('touchend', endTouch, { passive: true });
    el.addEventListener('touchcancel', endTouch, { passive: true });

    return { update, reset };
})();
