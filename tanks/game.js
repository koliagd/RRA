// Boom Tanks — главный цикл animate().
// Классические скрипты с общей областью видимости: порядок тегов в boom-tanks.html важен, не переставлять.
let last = performance.now();
const ray = new THREE.Raycaster(), reticleNDC = new THREE.Vector2(0, 0); // прицел строго в центре экрана
const reticleEl = document.getElementById('reticle');

function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min((now - last) / 1000, 0.05); last = now;

    let thr = (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) - (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0);
    let steer = (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0) - (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0);


    // Камера: простая схема из tanks/camera.js (позади танка / из дула в снайперском режиме).
    const active = player.alive ? player : (allies.find(a => a.alive) || player);
    cameraRig.update(dt, active);
    updateShadowFollow(active.pos.x, active.pos.z);
    cloudGroup.rotation.y += dt * 0.0035;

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
    camera.updateMatrixWorld();

    ray.setFromCamera(reticleNDC, camera);
    const hits = ray.intersectObjects([...enemies.filter(e => e.alive).map(e => e.hull), ...blocks.map(b => b.mesh), ...colliders], true);
    const hit = hits.find(h => h.distance > 4.5);
    const aimPt = hit ? hit.point : ray.ray.at(210, new THREE.Vector3());

    let playerAimPt = aimPt;
    if (sniper && player.alive) {
        // В снайпере луч из камеры идёт вдоль ствола: точка прицела зависит от самого ствола,
        // и с компенсацией падения снаряда получается положительная обратная связь —
        // ствол задирается до упора, а камера на дуле уезжает вверх. Поэтому в прицеле
        // наводим башню по виртуальному лучу обзора (yaw/pitch камеры из camera.js).
        const vp = cameraRig.viewYawPitch();
        const cp = Math.cos(vp.pitch);
        playerAimPt = new THREE.Vector3(
            player.pos.x + Math.sin(vp.yaw) * cp * 80,
            player.pos.y + 1.2 - Math.sin(vp.pitch) * 80,
            player.pos.z + Math.cos(vp.yaw) * cp * 80);
    }
    player.update(dt, thr, steer, playerAimPt);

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
        const s = shells[i]; s.life -= dt; s.vel.y -= s.grav * dt; s.mesh.position.addScaledVector(s.vel, dt);
        s.trailT = (s.trailT || 0) - dt;
        if (s.trailT <= 0) {
            s.trailT = 0.016;
            spawnFxSprite(s.mesh.position, { color: new THREE.Color(0xffb054).multiplyScalar(1.8), size: 0.5, life: 0.16, opacity: 0.75 });
            s.trailN = (s.trailN || 0) + 1;
            if (s.trailN % 3 === 0) spawnFxSprite(s.mesh.position, { color: 0x9a938a, size: 0.55, life: 0.5, opacity: 0.3, additive: false, grow: 1.8, vel: new THREE.Vector3(0, 0.6, 0) }); // дымный след снаряда
        }
        let hitAny = s.mesh.position.y <= getGroundY(s.mesh.position.x, s.mesh.position.z) + 0.1 || Math.abs(s.mesh.position.x) > ARENA/2 || Math.abs(s.mesh.position.z) > ARENA/2;
        if (!hitAny) for (let o of obstacles) if (s.mesh.position.y <= o.h && Math.abs(s.mesh.position.x - o.x) <= o.hw + 0.15 && Math.abs(s.mesh.position.z - o.z) <= o.hd + 0.15) { hitAny = true; break; }
        if (!hitAny) for (let b of blocks) if (s.mesh.position.distanceTo(b.mesh.position) < b.size * 0.85) { b.vel.addScaledVector(s.vel, 0.3); b.vel.y += 3.5; b.angVel.set((Math.random()-.5)*9,(Math.random()-.5)*9,(Math.random()-.5)*9); hitAny = true; break; }
        if (!hitAny) for (let t of alive) if (t !== s.owner && t.team !== s.owner.team && s.mesh.position.distanceTo(t.pos) < 1.75) { t.damage(s.dmg, s.owner); t.vel.addScaledVector(s.vel, 0.12); t.rollVel += (Math.random()-.5)*3; hitAny = true; break; }
        if (hitAny || s.life <= 0) { if (hitAny) { spawnImpactSparks(s.mesh.position, s.vel); spawnExplosion(s.mesh.position, 0.7); } spawnParticles(s.mesh.position, 0xff9f1a, 8, 5); scene.remove(s.mesh); shells.splice(i, 1); }
    }

    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i]; p.life -= dt; p.vel.y -= 20 * dt; p.mesh.position.addScaledVector(p.vel, dt); p.mesh.scale.setScalar(Math.max(0.01, p.life * 1.5));
        if (p.life <= 0) { scene.remove(p.mesh); particles.splice(i, 1); }
    }

    renderBoomFrame();
}
requestAnimationFrame(animate);
