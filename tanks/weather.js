// Boom Tanks — погода: дождь, брызги по лужам, зеркальные лужи, туман и молнии.
// Классические скрипты с общей областью видимости: порядок тегов в boom-tanks.html важен, не переставлять.
const WIND = new THREE.Vector3(1.6, 0, 0.7); // ветер сносит дождь и туман

// --- ДОЖДЬ: линии-капли вокруг камеры ---
const isCoarseWeather = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
const RAIN_N = isCoarseWeather ? 550 : 950;
const RAIN_BOX = 70, RAIN_H = 30;
const rainPositions = new Float32Array(RAIN_N * 2 * 3);
const rainDrops = [];
for (let i = 0; i < RAIN_N; i++) {
    rainDrops.push({
        x: (Math.random() - 0.5) * RAIN_BOX,
        y: Math.random() * RAIN_H,
        z: (Math.random() - 0.5) * RAIN_BOX,
        speed: 19 + Math.random() * 7
    });
}
const rainGeo = new THREE.BufferGeometry();
const rainPosAttr = new THREE.BufferAttribute(rainPositions, 3);
rainPosAttr.setUsage(THREE.DynamicDrawUsage);
rainGeo.setAttribute('position', rainPosAttr);
const rainMesh = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xbdd2e2, transparent: true, opacity: 0.33 }));
rainMesh.frustumCulled = false;
scene.add(rainMesh);

function updateRain(dt, focus) {
    const slantX = WIND.x * 0.045, slantZ = WIND.z * 0.045, len = 0.85;
    for (let i = 0; i < RAIN_N; i++) {
        const d = rainDrops[i];
        d.y -= d.speed * dt;
        d.x += WIND.x * dt;
        d.z += WIND.z * dt;
        if (d.y < getGroundY(d.x, d.z) + 0.1) {
            d.y += RAIN_H;
            d.x = focus.x + (Math.random() - 0.5) * RAIN_BOX;
            d.z = focus.z + (Math.random() - 0.5) * RAIN_BOX;
        }
        let dx = d.x - focus.x;
        if (dx > RAIN_BOX / 2) d.x -= RAIN_BOX; else if (dx < -RAIN_BOX / 2) d.x += RAIN_BOX;
        let dz = d.z - focus.z;
        if (dz > RAIN_BOX / 2) d.z -= RAIN_BOX; else if (dz < -RAIN_BOX / 2) d.z += RAIN_BOX;
        const o = i * 6;
        rainPositions[o] = d.x - slantX * len; rainPositions[o + 1] = d.y + len; rainPositions[o + 2] = d.z - slantZ * len;
        rainPositions[o + 3] = d.x; rainPositions[o + 4] = d.y; rainPositions[o + 5] = d.z;
    }
    rainPosAttr.needsUpdate = true;
}

// --- БРЫЗГИ ДОЖДЯ: расходящиеся кольца по земле вокруг камеры ---
const SPLASH_N = 60;
const splashGeo = new THREE.RingGeometry(0.62, 1.0, 12);
splashGeo.rotateX(-Math.PI / 2);
const splashes = [];
for (let i = 0; i < SPLASH_N; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xcfe0ec, transparent: true, opacity: 0, depthWrite: false });
    const mesh = new THREE.Mesh(splashGeo, mat);
    mesh.frustumCulled = false;
    scene.add(mesh);
    splashes.push({ mesh, life: 0, maxLife: 0.35, size: 0.25 });
}
function respawnSplash(s, focus) {
    const ang = Math.random() * Math.PI * 2, rad = Math.sqrt(Math.random()) * 26;
    const x = focus.x + Math.cos(ang) * rad, z = focus.z + Math.sin(ang) * rad;
    s.mesh.position.set(x, getGroundY(x, z) + 0.05, z);
    s.maxLife = 0.28 + Math.random() * 0.2;
    s.life = Math.random() * s.maxLife; // рассинхронизация фаз
    s.size = 0.14 + Math.random() * 0.22;
}
splashes.forEach(s => respawnSplash(s, camera.position));
function updateSplashes(dt) {
    for (const s of splashes) {
        s.life += dt;
        if (s.life >= s.maxLife) respawnSplash(s, camera.position);
        const k = s.life / s.maxLife;
        const sc = s.size * (0.45 + k * 1.9);
        s.mesh.scale.set(sc, 1, sc);
        s.mesh.material.opacity = 0.5 * (1 - k);
    }
}

// --- ЛУЖИ: почти зеркальные диски, отражают небо ---
const puddleGroup = new THREE.Group();
scene.add(puddleGroup);
const mPuddle = new THREE.MeshPhysicalMaterial({
    color: 0x323e46, roughness: 0.06, metalness: 0.0,
    clearcoat: 1.0, clearcoatRoughness: 0.06,
    envMapIntensity: 2.0, transparent: true, opacity: 0.88
});
applyAerialPerspective(mPuddle);
for (let i = 0; i < 26; i++) {
    const rad = 1.3 + Math.random() * 2.1;
    const x = (Math.random() - 0.5) * (ARENA - 14);
    const z = (Math.random() - 0.5) * (ARENA - 14);
    const p = new THREE.Mesh(new THREE.CircleGeometry(rad, 22), mPuddle);
    p.rotation.x = -Math.PI / 2;
    p.rotation.z = Math.random() * Math.PI;
    p.scale.set(1, 0.6 + Math.random() * 0.5, 1);
    p.position.set(x, getGroundY(x, z) + 0.045, z);
    p.receiveShadow = true;
    puddleGroup.add(p);
}

// --- ТУМАН сухой дымкой: большие мягкие спрайты у земли ---
const mists = [];
for (let i = 0; i < 12; i++) {
    const mat = new THREE.SpriteMaterial({ map: glowTex, color: 0xc7d3dd, transparent: true, opacity: 0.05 + Math.random() * 0.04, depthWrite: false });
    const sp = new THREE.Sprite(mat);
    const size = 26 + Math.random() * 22;
    sp.scale.set(size, size * 0.4, 1);
    sp.position.set((Math.random() - 0.5) * 90, 3, (Math.random() - 0.5) * 90);
    scene.add(sp);
    mists.push(sp);
}
function updateMist(dt, focus) {
    for (const sp of mists) {
        sp.position.x += WIND.x * dt * 0.7;
        sp.position.z += WIND.z * dt * 0.7;
        let dx = sp.position.x - focus.x;
        if (dx > 55) sp.position.x -= 110; else if (dx < -55) sp.position.x += 110;
        let dz = sp.position.z - focus.z;
        if (dz > 55) sp.position.z -= 110; else if (dz < -55) sp.position.z += 110;
        sp.position.y = getGroundY(sp.position.x, sp.position.z) + 2.6;
    }
}

// --- МОЛНИИ: вспышки света неба + синтезированный гром ---
const HEMI_BASE = hemiLight.intensity;
const AMB_BASE = ambLight.intensity;
const SUN_BASE = skyUniforms.uSunIntensity.value;
let boltLevel = 0, boltTimer = 4 + Math.random() * 6, boltPulses = [];
let thunderCtx = null;
try {
    document.addEventListener('pointerdown', function initThunder() {
        document.removeEventListener('pointerdown', initThunder);
        try {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (AC) thunderCtx = new AC();
        } catch (e) { /* без звука — тоже погода */ }
    });
} catch (e) { /* в тестах без DOM-глобалок */ }

function playThunder() {
    if (!thunderCtx) return;
    try {
        if (thunderCtx.state === 'suspended') thunderCtx.resume();
        const t0 = thunderCtx.currentTime + 0.7 + Math.random() * 1.4; // гром запаздывает за вспышкой
        const dur = 2.2 + Math.random() * 1.4;
        const buf = thunderCtx.createBuffer(1, Math.floor(thunderCtx.sampleRate * dur), thunderCtx.sampleRate);
        const data = buf.getChannelData(0);
        let lastOut = 0;
        for (let i = 0; i < data.length; i++) { // коричневый шум — глубокий рокот
            const white = Math.random() * 2 - 1;
            lastOut = (lastOut + 0.02 * white) / 1.02;
            data[i] = lastOut * 3.2;
        }
        const src = thunderCtx.createBufferSource();
        src.buffer = buf;
        const filt = thunderCtx.createBiquadFilter();
        filt.type = 'lowpass'; filt.frequency.value = 140;
        const gain = thunderCtx.createGain();
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(0.55, t0 + 0.09);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        src.connect(filt); filt.connect(gain); gain.connect(thunderCtx.destination);
        src.start(t0);
    } catch (e) { /* звук опционален */ }
}

function updateLightning(dt) {
    boltTimer -= dt;
    if (boltTimer <= 0) {
        const n = 2 + Math.floor(Math.random() * 2);
        let t = 0;
        boltPulses = [];
        for (let i = 0; i < n; i++) { t += 0.05 + Math.random() * 0.2; boltPulses.push(t); }
        boltTimer = 7 + Math.random() * 12;
        // вспышка где-то в облаках над полем
        const ang = Math.random() * Math.PI * 2;
        const fp = new THREE.Vector3(camera.position.x + Math.cos(ang) * 150, 55 + Math.random() * 20, camera.position.z + Math.sin(ang) * 150);
        spawnFxSprite(fp, { color: new THREE.Color(0xdfeaff).multiplyScalar(2.2), size: 55 + Math.random() * 35, life: 0.22, opacity: 0.9 });
        playThunder();
    }
    for (let i = boltPulses.length - 1; i >= 0; i--) {
        boltPulses[i] -= dt;
        if (boltPulses[i] <= 0) { boltLevel = Math.max(boltLevel, 0.65 + Math.random() * 0.55); boltPulses.splice(i, 1); }
    }
    boltLevel *= Math.exp(-dt * 7);
    hemiLight.intensity = HEMI_BASE + boltLevel * 1.7;
    ambLight.intensity = AMB_BASE + boltLevel * 0.9;
    skyUniforms.uSunIntensity.value = SUN_BASE * (1 + boltLevel * 2.2);
}

function updateWeather(dt) {
    const focus = camera.position;
    updateRain(dt, focus);
    updateSplashes(dt);
    updateMist(dt, focus);
    updateLightning(dt);
}
