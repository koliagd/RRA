// Boom Tanks — главный цикл animate().
// Классические скрипты с общей областью видимости: порядок тегов в boom-tanks.html важен, не переставлять.
let last = performance.now();
const ray = new THREE.Raycaster();
// Пробиваемость со всех сторон: снаряд попадает по ориентированному боксу корпуса
// (своему у каждого варианта), а не по сфере радиуса 1.75 вокруг центра —
// нос/корма тяжёлого и борта лёгкого больше не живут отдельной физикой.
const _sb = new THREE.Vector3(), _sp = new THREE.Vector3(), _sc = new THREE.Vector3();
function shellHitsTank(s, t) {
    const p = s.mesh.position;
    const dy = p.y - t.pos.y;
    const dx = p.x - t.pos.x, dz = p.z - t.pos.z;
    const c = Math.cos(t.yaw), sn = Math.sin(t.yaw);
    const lx = dx * c - dz * sn, lz = dx * sn + dz * c; // мировое смещение -> локальные оси танка
    const hh = t.hitHalf || { x: 1.4, z: 1.9 };
    const inBand = dy >= -1.0 && dy <= 1.9; // заметно выше башни или ниже корпуса — мимо корпуса
    if (inBand && Math.abs(lx) < hh.x + 0.25 && Math.abs(lz) < hh.z + 0.25) return true; // корпус, башня, катки — всё внутри бокса
    // Ствол: сегмент маска→дульный тормоз в мировых координатах (торчит за корпус
    // в любую сторону башни) — попадание рядом с осью тоже пробивает танк.
    if (t.barrelA && t.barrelB) {
        _sb.subVectors(t.barrelB, t.barrelA);
        _sp.subVectors(p, t.barrelA);
        const len2 = _sb.lengthSq();
        let tt = len2 > 0 ? _sp.dot(_sb) / len2 : 0;
        tt = Math.max(0, Math.min(1, tt));
        _sc.copy(t.barrelA).addScaledVector(_sb, tt);
        const r = t.barrelHitR || 0.3;
        if (_sc.distanceToSquared(p) < r * r) return true;
    }
    return false;
}
const reticleEl = document.getElementById('reticle');
const rangeEl = document.getElementById('reticle-range');
const msgEl = document.getElementById('msg'), msgTitleEl = document.getElementById('msg-title'),
    msgDescEl = document.getElementById('msg-desc'), msgBtnEl = document.getElementById('msg-btn');
const snipeBtnEl = document.getElementById('snipe-btn');
const _aimDir = new THREE.Vector3(), _aimFar = new THREE.Vector3(), _cone = new THREE.Vector3(); // v88: _cone — отдельный scratch конус-захвата: _aimFar алиасится в currentAimPt при промахе луча, конус его портил
var reticleLockTank = null; // танк под прицелом прямо сейчас (выстрел игрока по нему — гарантированный)
var currentAimPt = null; // точка луча прицела: выстрел игрока сводится точно в неё
const _h1 = new THREE.Vector3(), _h2 = new THREE.Vector3(), _h3 = new THREE.Vector3(), _h4 = new THREE.Vector3();
const _velDir = new THREE.Vector3(), _camDir = new THREE.Vector3(), _tanX = new THREE.Vector3(), _tanY = new THREE.Vector3(), _tanBasis = new THREE.Matrix4(); // v92: базис снаряда (нос по скорости + плоскость трассера в камеру)
let lastRange = -1, lastRespawnSec = -1;

function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min((now - last) / 1000, 0.05); last = now;
    if (paused) { renderBoomFrame(); return; } // пауза: мир заморожен, перерендериваем тот же кадр

    let thr = (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) - (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0);
    let steer = (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0) - (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0);


    // Камера: простая схема из tanks/camera.js (позади танка / из дула в снайперском режиме).
    const active = player.alive ? player : (allies.find(a => a.alive) || player);
    cameraRig.update(dt, active);
    updateShadowFollow(active.pos.x, active.pos.z);
    cloudGroup.rotation.y += dt * 0.0035;

    // Возрождения: подбитый танк возвращается на своей точке спавна после задержки (игрок 3 с, боты 5 с).
    for (const t of allTanks) {
        if (!t.alive && t.respawnAt && now >= t.respawnAt) {
            t.reset();
            updateDots();
            if (t.isPlayer) {
                msgEl.style.display = 'none';
                msgBtnEl.style.display = '';
                lastRespawnSec = -1;
                updateHintText(); updateHUD();
            }
        }
    }
    if (!player.alive && player.respawnAt) {
        const sec = Math.max(0, Math.ceil((player.respawnAt - now) / 1000));
        if (sec !== lastRespawnSec || msgEl.style.display !== 'block') {
            lastRespawnSec = sec;
            msgTitleEl.textContent = '💥 Танк подбит!';
            msgDescEl.textContent = 'Возрождение через ' + sec + ' с…';
            msgBtnEl.style.display = 'none';
            msgEl.style.display = 'block';
        }
    }

    if (camShakeAmp > 0.001) {
        camera.position.x += (Math.random() - 0.5) * camShakeAmp;
        camera.position.y += (Math.random() - 0.5) * camShakeAmp * 0.7;
        camera.rotation.x += (Math.random() - 0.5) * camShakeAmp * 0.06;
        camera.rotation.z += (Math.random() - 0.5) * camShakeAmp * 0.05;
        camShakeAmp *= Math.pow(0.002, dt);
    } else camShakeAmp = 0;
    updateFx(dt);
    updateWeather(dt); // дождь, лужи, туман, молнии
    skyDome.position.copy(camera.position);
    skyUniforms.uTime.value = (now * 0.001) % 3600; // v96: облака медленно плывут (круг — точность float на длинных сессиях)
    camera.updateMatrixWorld();

    // Прицел другим методом: виртуальная ось обзора (yaw/pitch камеры) — луч из позиции камеры
    // по направлению взгляда. Он не зависит от ствола (нет обратной связи, камера в снайпере
    // больше не улетает вверх) и одинаково работает в обычном и снайперском режимах.
    if (sniper) { // v89: в снайпере луч — rig yaw/pitch (как до v87): камера у дула зависит от ствола, forward-луч замыкается в петлю (ствол целится в точку луча + dropComp за 230 м, поднимается, камера следом — прицел улетает вверх до упора)
        const vp = cameraRig.viewYawPitch(); const cpA = Math.cos(vp.pitch);
        _aimDir.set(Math.sin(vp.yaw) * cpA, -Math.sin(vp.pitch), Math.cos(vp.yaw) * cpA);
    } else camera.getWorldDirection(_aimDir); // v87: обычный режим — реальный forward сглаженной камеры (визуальный центр экрана)
    ray.set(camera.position, _aimDir);
    const hits = ray.intersectObjects([...enemies.filter(e => e.alive).map(e => e.hull), ...blocks.map(b => b.mesh), ...colliders], true);
    const hit = hits.find(h => h.distance > 3);
    const aimPt = hit ? hit.point : ray.ray.at(230, _aimFar);
    currentAimPt = aimPt;
    // Захват цели: первый объект луча — корпус живого врага? Прицел зеленеет, внизу дистанция.
    let lockTank = null;
    if (hit) {
        let o = hit.object;
        while (o && !lockTank) { lockTank = enemies.find(e => e.alive && e.hull === o) || null; o = o.parent; }
    }
    if (!lockTank && hit) for (const h of hits) { // v85: враг выглядывает из-за угла избы — луч сначала цепляет избу, враг в пределах 4 м за ней: захват всё равно берём
        if (h.distance > hit.distance + 4) break;
        let o = h.object;
        while (o && !lockTank) { lockTank = enemies.find(e => e.alive && e.hull === o) || null; o = o.parent; }
        if (lockTank) break;
    }
    if (!lockTank) for (const e of enemies) { // v86: прицел визуально на враге, но луч прошёл мимо узкой башни/ствола (первый хит — изба/дерево/земля за ним): захват по близости к лучу, иначе выстрел уходит в точку за врагом и взрывается рядом
        if (!e.alive) continue;
        _cone.subVectors(e.pos, camera.position); _cone.y += 0.9;
        const along = _cone.dot(_aimDir);
        if (along < 3 || (hit && along > hit.distance + 6)) continue;
        const dx = e.pos.x - (camera.position.x + _aimDir.x * along);
        const dy = (e.pos.y + 0.9) - (camera.position.y + _aimDir.y * along);
        const dz = e.pos.z - (camera.position.z + _aimDir.z * along);
        if (dx*dx + dy*dy + dz*dz < 7.84) { lockTank = e; break; } // v87: радиус 2.8 м от оси луча (был 2.3)
    }
    reticleLockTank = lockTank;
    reticleEl.classList.toggle('lock', !!lockTank);
    const rng = hit ? Math.round(hit.distance) : 230;
    if (rng !== lastRange) {
        lastRange = rng;
        if (rangeEl) rangeEl.textContent = hit ? rng + ' м' : '';
    }

    if (snipeBtnEl && snipeBtnEl.classList) snipeBtnEl.classList.toggle('active', !!sniper);
    player.update(dt, thr, steer, aimPt);

    document.getElementById('reload-bar').style.width = (player.cd <= 0 ? 100 : ((player.specs.reload - player.cd) / player.specs.reload) * 100) + '%';
    reticleEl.classList.toggle('reloading', player.cd > 0); // кольцо прицела краснеет на перезарядке

    allies.forEach(a => { if (!a.isPlayer) updateBot(a, dt); });
    enemies.forEach(e => updateBot(e, dt));

    const alive = allTanks.filter(t => t.alive);
    for (let i = 0; i < alive.length; i++) for (let j = i + 1; j < alive.length; j++) {
        const a = alive[i], b = alive[j], diff = new THREE.Vector3().subVectors(a.pos, b.pos); diff.y = 0;
        const d = diff.length();
        if (d > 0 && d < 2.8) {
            const push = diff.normalize().multiplyScalar((2.8 - d) * 0.5);
            a.pos.add(push); b.pos.sub(push);
            const tv = a.vel.clone(); a.vel.lerp(b.vel, 0.5); b.vel.lerp(tv, 0.5);
        }
    }

    blocks.forEach(b => {
        b.vel.y -= 28 * dt; b.mesh.position.addScaledVector(b.vel, dt);
        b.mesh.rotation.x += b.angVel.x * dt; b.mesh.rotation.y += b.angVel.y * dt; b.mesh.rotation.z += b.angVel.z * dt;
        const gy = getGroundY(b.mesh.position.x, b.mesh.position.z) + b.size / 2;
        if (b.mesh.position.y < gy) { b.mesh.position.y = gy; b.vel.y = 0; b.vel.x *= Math.pow(0.05, dt); b.vel.z *= Math.pow(0.05, dt); b.angVel.multiplyScalar(Math.pow(0.05, dt)); }
        alive.forEach(t => {
            const dx = b.mesh.position.x - t.pos.x, dz = b.mesh.position.z - t.pos.z;
            if (Math.hypot(dx, dz) < 2.2 && Math.abs(b.mesh.position.y - t.pos.y) < 1.5) {
                b.vel.copy(new THREE.Vector3(dx, 0.4, dz).normalize()).multiplyScalar(t.vel.length() + 4);
                b.angVel.set((Math.random()-.5)*7, (Math.random()-.5)*7, (Math.random()-.5)*7);
            }
        });
    });

    for (let i = shells.length - 1; i >= 0; i--) {
        const s = shells[i]; s.life -= dt; s.vel.y -= s.grav * dt;
        if (s.homing && s.homing.alive) { // самонаведение снаряда игрока: подруливание к точке упреждения
            const tp = s.homing.pos, tv = s.homing.vel;
            _h1.set(tp.x, tp.y + 0.9, tp.z);
            const distT = _h1.distanceTo(s.mesh.position);
            const flight = distT / s.speed;
            _h2.copy(tp).addScaledVector(tv, flight); _h2.y += 0.9 + 0.5 * s.grav * flight * flight;
            _h3.subVectors(_h2, s.mesh.position).normalize(); // куда хотим
            _h4.copy(s.vel).normalize(); // куда летим
            const ang = _h4.angleTo(_h3);
            if (ang > 0.0001) {
                _h4.lerp(_h3, Math.min(1, 10 * dt / ang)).normalize();
                s.vel.copy(_h4).multiplyScalar(s.speed);
            }
        }
        s.mesh.position.addScaledVector(s.vel, dt);
        _velDir.copy(s.vel).normalize();
        _camDir.subVectors(camera.position, s.mesh.position);
        _tanX.crossVectors(_camDir, _velDir);
        if (_tanX.lengthSq() < 1e-6) { _tanX.set(Math.abs(_velDir.y) < 0.9 ? 0 : 1, Math.abs(_velDir.y) < 0.9 ? 1 : 0, 0).cross(_velDir); }
        _tanX.normalize(); _tanY.crossVectors(_velDir, _tanX);
        _tanBasis.makeBasis(_tanX, _tanY, _velDir);
        s.mesh.quaternion.setFromRotationMatrix(_tanBasis); // v92: нос по скорости (дуга гравитации и самонаведение) + крен вокруг полёта так, чтобы трассер смотрел в камеру
        s.dist = (s.dist || 0) + s.vel.length() * dt;
        const tracer = s.mesh.userData.tracer;
        if (tracer) {
            const ignite = THREE.MathUtils.clamp((s.dist - 3) / 1.4, 0, 1); // v92: трассер зажигается через ~3 м после дула — отдельно от вспышки выстрела
            tracer.visible = ignite > 0;
            if (tracer.visible) {
                const camDist = camera.position.distanceTo(s.mesh.position);
                const width = THREE.MathUtils.clamp(camDist * 0.0075, 0.16, 0.55); // минимальная экранная толщина: дальний снаряд не пропадает
                const fullLen = 3.1 + s.speed * 0.014;
                const len = Math.min(fullLen, Math.max(0.05, s.dist - 0.6)) * (0.35 + 0.65 * ignite);
                tracer.scale.set(width, 1, len);
                if (s.tracerMat) s.tracerMat.uniforms.uOpacity.value = 0.85 * ignite * (0.75 + 0.25 * Math.min(1, s.speed / 66));
            }
        }
        s.trailT = (s.trailT || 0) - dt;
        if (s.dist > 4 && s.trailT <= 0) {
            s.trailT = 0.032;
            spawnFxSprite(s.mesh.position, { map: noiseTex || undefined, color: 0x9a938a, size: 0.65, life: 0.6, opacity: 0.16, additive: false, grow: 2.0, vel: new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.8, (Math.random() - 0.5) * 0.6) }); // v92: дым — отдельный длинный широкий слой; раньше пунктир каждые 48 мс
        }
        let hitAny = s.mesh.position.y <= getGroundY(s.mesh.position.x, s.mesh.position.z) + 0.1;
        if (!hitAny && s.owner && s.owner.isPlayer) for (let t of alive) if (t !== s.owner && t.team !== s.owner.team && shellHitsTank(s, t)) { t.damage(s.dmg, s.owner); t.vel.addScaledVector(s.vel, 0.12); t.rollVel += (Math.random()-.5)*3; hitAny = true; break; } // v85: снаряды игрока — танк раньше избушек всегда (v84 только с захватом: у угла избы захват срывался, и снаряд умирал о раздутый поворотом AABB избы); боты — по-прежнему после избушек
        if (!hitAny) for (let o of obstacles) if (s.mesh.position.y <= o.h && Math.abs(s.mesh.position.x - o.x) <= o.hw + 0.15 && Math.abs(s.mesh.position.z - o.z) <= o.hd + 0.15) { hitAny = true; break; }
        if (!hitAny) for (let b of blocks) if (s.mesh.position.distanceTo(b.mesh.position) < b.size * 0.85) { b.vel.addScaledVector(s.vel, 0.3); b.vel.y += 3.5; b.angVel.set((Math.random()-.5)*9,(Math.random()-.5)*9,(Math.random()-.5)*9); hitAny = true; break; }
        if (!hitAny) for (let t of alive) if (t !== s.owner && t.team !== s.owner.team && shellHitsTank(s, t)) { t.damage(s.dmg, s.owner); t.vel.addScaledVector(s.vel, 0.12); t.rollVel += (Math.random()-.5)*3; hitAny = true; break; }
        if (!hitAny && (Math.abs(s.mesh.position.x) > ARENA/2 || Math.abs(s.mesh.position.z) > ARENA/2)) hitAny = true; // граница поля — последним: враг у плетня частью хитбокса за линией ARENA/2, попадание по танку важнее невидимой границы
        if (hitAny || s.life <= 0) { if (hitAny) { spawnImpactSparks(s.mesh.position, s.vel); spawnExplosion(s.mesh.position, 0.7); } spawnParticles(s.mesh.position, 0xff9f1a, 8, 5); if (s.tracerMat) s.tracerMat.dispose(); scene.remove(s.mesh); shells.splice(i, 1); } // v92: трассер-материал персональный — освобождаем
    }

    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i]; p.life -= dt; p.vel.y -= 20 * dt; p.mesh.position.addScaledVector(p.vel, dt); p.mesh.scale.setScalar(Math.max(0.03, p.life * 0.55)); // v90: частицы-спрайты (был бокс 0.25)
        if (p.life <= 0) { scene.remove(p.mesh); particles.splice(i, 1); }
    }

    renderBoomFrame();
}
requestAnimationFrame(animate);
