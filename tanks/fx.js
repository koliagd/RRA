// Boom Tanks — снаряды, частицы, вспышки, дым, тряска камеры.
// Классические скрипты с общей областью видимости: порядок тегов в boom-tanks.html важен, не переставлять.
let shells = [], particles = [];
const shellGeo = new THREE.SphereGeometry(0.2, 8, 8);
const shellMat = new THREE.MeshStandardMaterial({ color: 0xff9f1a, emissive: 0xff6b6b, emissiveIntensity: 2.6, roughness: 0.2 });
const partGeo = new THREE.BoxGeometry(0.25, 0.25, 0.25);

function spawnParticles(pos, col, n, spd) {
    const m = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.45, roughness: 0.85 });
    for (let i = 0; i < n; i++) {
        const mesh = new THREE.Mesh(partGeo, m); mesh.position.copy(pos); scene.add(mesh);
        particles.push({ mesh, vel: new THREE.Vector3((Math.random()-.5)*spd*2, Math.random()*spd+2, (Math.random()-.5)*spd*2), life: 0.45 + Math.random()*0.4 });
    }
}


// --- FX: СВЕТОВЫЕ СПРАЙТЫ (ВЫЛЕТЫ, ВЗРЫВЫ, ДЫМ), ВСПЫШКИ СВЕТА, ТРЯСКА КАМЕРЫ ---
// Спрайты софт-градиентов дают bloom-у материал светиться; обычный (не аддитивный)
// режим используется для дыма и пыли, аддитивный — для огня/искр.
function makeGlowTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 2, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.25, 'rgba(255,255,255,.85)');
    grad.addColorStop(0.55, 'rgba(255,255,255,.28)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
}
const glowTex = makeGlowTexture();
const fxSprites = [];
function spawnFxSprite(pos, opt) {
    opt = opt || {};
    if (fxSprites.length > 320) return null;
    const mat = new THREE.SpriteMaterial({
        map: glowTex, color: opt.color || 0xffffff, transparent: true,
        opacity: opt.opacity != null ? opt.opacity : 0.9, depthWrite: false,
        blending: opt.additive === false ? THREE.NormalBlending : THREE.AdditiveBlending
    });
    const sp = new THREE.Sprite(mat);
    const size = opt.size || 1;
    sp.position.copy(pos); sp.scale.set(size, size, 1);
    scene.add(sp);
    const rec = { sprite: sp, vel: opt.vel ? opt.vel.clone() : new THREE.Vector3(), life: opt.life || 0.5, maxLife: opt.life || 0.5, baseOpacity: mat.opacity, grow: opt.grow || 0, baseSize: size };
    fxSprites.push(rec);
    return rec;
}
function updateFxSprites(dt) {
    for (let i = fxSprites.length - 1; i >= 0; i--) {
        const f = fxSprites[i]; f.life -= dt;
        if (f.life <= 0) { scene.remove(f.sprite); f.sprite.material.dispose(); fxSprites.splice(i, 1); continue; }
        f.sprite.position.addScaledVector(f.vel, dt);
        const k = f.life / f.maxLife;
        f.sprite.material.opacity = f.baseOpacity * k;
        const s = f.baseSize * (1 + f.grow * (1 - k));
        f.sprite.scale.set(s, s, 1);
    }
}
const flashLights = [];
let flashLightIdx = 0;
for (let i = 0; i < 5; i++) {
    const L = new THREE.PointLight(0xffa040, 0, 26, 2);
    scene.add(L);
    flashLights.push({ light: L, life: 0, maxLife: 0.14, peak: 0 });
}
function pulseFlashLight(pos, peak, color, life) {
    const f = flashLights[flashLightIdx++ % flashLights.length];
    f.light.position.copy(pos);
    if (color != null) f.light.color.set(color);
    f.peak = peak; f.life = f.maxLife = life || 0.14; f.light.intensity = peak;
}
function updateFlashLights(dt) {
    flashLights.forEach(f => {
        if (f.life > 0) { f.life = Math.max(0, f.life - dt); f.light.intensity = f.peak * (f.life / f.maxLife); }
        else f.light.intensity = 0;
    });
}
let camShakeAmp = 0;
function addCameraShake(amt) { camShakeAmp = 0; /* камера не дёргается: тряска отключена глобально */ }
function shakeForWorldPos(pos, amount) {
    const fall = Math.max(0, 1 - camera.position.distanceTo(pos) / 55);
    if (fall > 0) addCameraShake(amount * fall);
}
function spawnMuzzleFlash(pos, dir) {
    spawnFxSprite(pos, { color: new THREE.Color(0xffc46b).multiplyScalar(2.4), size: 1.5 + Math.random() * 0.6, life: 0.07, opacity: 1, vel: dir.clone().multiplyScalar(2) });
    spawnFxSprite(pos, { color: new THREE.Color(0xffffff).multiplyScalar(2.2), size: 0.8, life: 0.05, opacity: 0.95 });
    const smokePos = pos.clone().addScaledVector(dir, 0.7); smokePos.y += 0.2;
    spawnFxSprite(smokePos, { color: 0xcfc8bb, size: 0.9, life: 0.55, opacity: 0.32, additive: false, grow: 2.0, vel: dir.clone().multiplyScalar(2.2).add(new THREE.Vector3(0, 1, 0)) });
    spawnFxSprite(smokePos.clone().add(new THREE.Vector3(0, 0.35, 0)), { color: 0xb9b2a4, size: 1.2, life: 0.9, opacity: 0.22, additive: false, grow: 2.4, vel: dir.clone().multiplyScalar(1.1).add(new THREE.Vector3(0, 1.3, 0)) }); // медленное облачко пара/дыма (в дождь — пар)
    pulseFlashLight(pos, 2.2, 0xffa040);
    shakeForWorldPos(pos, 0.14);
}
function spawnExplosion(pos, power) {
    power = power || 1;
    const base = pos.clone(); base.y += 0.7;
    spawnFxSprite(base, { color: new THREE.Color(0xff9f43).multiplyScalar(2.2), size: 3.2 * power, life: 0.16, opacity: 0.95 });
    spawnFxSprite(base, { color: new THREE.Color(0xffe9b0).multiplyScalar(2.6), size: 1.6 * power, life: 0.1, opacity: 1 });
    for (let i = 0; i < 3; i++) {
        const sp = base.clone();
        sp.x += (Math.random() - 0.5) * 1.2; sp.z += (Math.random() - 0.5) * 1.2;
        spawnFxSprite(sp, { color: 0x8a7f72, size: 1.4 * power, life: 0.7 + Math.random() * 0.4, opacity: 0.38, additive: false, grow: 2.2, vel: new THREE.Vector3((Math.random() - 0.5) * 3, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 3) });
    }
    spawnParticles(base, 0xffd27a, Math.round(10 * power), 9); // раскалённые осколки
    spawnParticles(base, 0x6e6152, Math.round(6 * power), 6); // комья земли
    spawnFxSprite(base.clone().add(new THREE.Vector3(0, 1.6 * power, 0)), { color: 0x7d7466, size: 1.1 * power, life: 1.1, opacity: 0.3, additive: false, grow: 2.6, vel: new THREE.Vector3(0, 2.2, 0) }); // высокий столб дыма
    pulseFlashLight(base, 3.4 * power, 0xff9040, 0.3);
    shakeForWorldPos(base, 0.28 * power);
}
function spawnImpactSparks(pos, dir) {
    const d = dir ? dir.clone() : new THREE.Vector3(0, 1, 0);
    spawnFxSprite(pos, { color: new THREE.Color(0xffc46b).multiplyScalar(2.2), size: 1.1, life: 0.09, opacity: 0.95 });
    spawnParticles(pos, 0xffb054, 7, 7);
    const side = new THREE.Vector3(d.z, 0, -d.x);
    for (let i = 0; i < 3; i++) { // рикошетные искры веером от точки удара
        const v = d.clone().multiplyScalar(-1.5 - Math.random() * 2).addScaledVector(side, (Math.random() - 0.5) * 4);
        v.y = 2 + Math.random() * 3;
        spawnFxSprite(pos, { color: new THREE.Color(0xffd9a0).multiplyScalar(1.8), size: 0.32, life: 0.22, opacity: 0.9, vel: v });
    }
}
function updateFx(dt) { updateFxSprites(dt); updateFlashLights(dt); }
