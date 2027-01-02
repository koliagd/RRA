// Boom Tanks — снаряды, частицы, вспышки, дым, тряска камеры.
// Классические скрипты с общей областью видимости: порядок тегов в boom-tanks.html важен, не переставлять.
let shells = [], particles = [];
// v91: снаряд — вытянутая «пуля»: медная оболочка-оживало, тёмный стальной наконечник, ведущий поясок и раскалённый хвост.
function shellProfile(points) { return points.map(p => new THREE.Vector2(p[0], p[1])); }
const shellBodyGeo = new THREE.LatheGeometry(shellProfile([
    [0, -0.46], [0.082, -0.46], [0.108, -0.405], [0.132, -0.315], [0.146, -0.20], [0.152, -0.02], [0.150, 0.14], [0.134, 0.235], [0, 0.235] // v92: длинный boat-tail к хвосту
]), 20);
shellBodyGeo.rotateX(Math.PI / 2); // ось профиля Y -> нос по +Z
const shellTipGeo = new THREE.LatheGeometry(shellProfile([
    [0, 0.232], [0.137, 0.232], [0.130, 0.315], [0.105, 0.398], [0.062, 0.472], [0, 0.505] // v92: наконечник длиннее и острее
]), 20);
shellTipGeo.rotateX(Math.PI / 2);
const shellBandGeo = new THREE.CylinderGeometry(0.160, 0.160, 0.17, 20); // v92: ведущий поясок шире
shellBandGeo.rotateX(Math.PI / 2);
const shellPlugGeo = new THREE.CylinderGeometry(0.062, 0.062, 0.04, 16);
shellPlugGeo.rotateX(Math.PI / 2);
const shellGrooveGeoA = new THREE.TorusGeometry(0.151, 0.011, 8, 24); // v92: канавки на корпусе (кольца вокруг оси полёта)
const shellGrooveGeoB = new THREE.TorusGeometry(0.146, 0.010, 8, 24);
const shellGrooveMat = new THREE.MeshStandardMaterial({ color: 0x2e241b, metalness: 0.6, roughness: 0.55, emissive: 0xff5a17, emissiveIntensity: 0.08 });
const shellTracerGeo = new THREE.PlaneGeometry(1, 1);
shellTracerGeo.translate(0, -0.5, 0); shellTracerGeo.rotateX(Math.PI / 2); // v92: голова трассера в начале координат, хвост тянется в -Z; ширина по X, нормаль по Y
const shellTracerBaseMat = new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: 0.85 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float uOpacity; varying vec3 vP; void main(){ float t = clamp(-vP.z, 0.0, 1.0); float across = 1.0 - abs(vP.x) * 2.0; float a = uOpacity * pow(1.0 - t, 1.55) * smoothstep(0.0, 0.4, across); vec3 col = mix(vec3(1.0, 0.84, 0.52), vec3(1.0, 0.42, 0.10), smoothstep(0.0, 0.5, t)); gl_FragColor = vec4(col * a, a); }',
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending
});
const shellMat = new THREE.MeshStandardMaterial({ color: 0xc47b3a, metalness: 0.65, roughness: 0.34, emissive: 0xff5a17, emissiveIntensity: 0.38, envMapIntensity: 0.9 });
const shellTipMat = new THREE.MeshStandardMaterial({ color: 0x51473c, metalness: 0.85, roughness: 0.36, emissive: 0xff6a22, emissiveIntensity: 0.18, envMapIntensity: 0.8 });
const shellBandMat = new THREE.MeshStandardMaterial({ color: 0xe0aa4e, metalness: 0.9, roughness: 0.25, emissive: 0xff7b24, emissiveIntensity: 0.25, envMapIntensity: 1.0 });
const shellPlugMat = new THREE.MeshStandardMaterial({ color: 0xffb056, emissive: 0xff7b24, emissiveIntensity: 2.2, roughness: 0.4 });
function makeShellMesh() {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(shellBodyGeo, shellMat));
    g.add(new THREE.Mesh(shellTipGeo, shellTipMat));
    const grooveA = new THREE.Mesh(shellGrooveGeoA, shellGrooveMat); grooveA.position.z = 0.02; g.add(grooveA);
    const grooveB = new THREE.Mesh(shellGrooveGeoB, shellGrooveMat); grooveB.position.z = 0.16; g.add(grooveB);
    const band = new THREE.Mesh(shellBandGeo, shellBandMat); band.position.z = -0.24; g.add(band);
    const plug = new THREE.Mesh(shellPlugGeo, shellPlugMat); plug.position.z = -0.465; g.add(plug);
    const tracerMat = shellTracerBaseMat.clone(); // v92: свой материал на снаряд (яркость по скорости/зажиганию)
    const tracer = new THREE.Mesh(shellTracerGeo, tracerMat);
    tracer.position.z = -0.47; tracer.scale.set(0.16, 1, 0.01); tracer.visible = false; tracer.renderOrder = 6; g.add(tracer);
    g.traverse(o => { if (o.isMesh && o !== tracer) o.castShadow = true; });
    g.userData.tracer = tracer; g.userData.tracerMat = tracerMat;
    return g;
}

function spawnParticles(pos, col, n, spd) {
    const m = new THREE.SpriteMaterial({ map: glowTex, color: col, transparent: true, depthWrite: false }); // v90: круглые мягкие искры вместо кубиков
    for (let i = 0; i < n; i++) {
        const mesh = new THREE.Sprite(m); mesh.scale.setScalar(0.32); mesh.position.copy(pos); scene.add(mesh); // v100: искры мельче — не круглые шарики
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
function makeMuzzleTexture() { // звезда пламени: яркое ядро + языки клиньями
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 2, 64, 64, 60);
    grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(.35, 'rgba(255,230,170,.5)'); // v100: круглый градиент вспышки слабее — держат форму языки-звёзды
    grad.addColorStop(.7, 'rgba(255,160,60,.15)'); grad.addColorStop(1, 'rgba(255,120,40,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 7; i++) {
        const a = i / 7 * Math.PI * 2 + Math.random() * .5, len = 42 + Math.random() * 20;
        const x2 = 64 + Math.cos(a) * len, y2 = 64 + Math.sin(a) * len;
        const lg = g.createLinearGradient(64, 64, x2, y2);
        lg.addColorStop(0, 'rgba(255,240,200,.95)'); lg.addColorStop(1, 'rgba(255,140,50,0)');
        g.strokeStyle = lg; g.lineWidth = 5 + Math.random() * 4; g.lineCap = 'round';
        g.beginPath(); g.moveTo(64, 64); g.lineTo(x2, y2); g.stroke();
    }
    return new THREE.CanvasTexture(c);
}
const muzzleTex = makeMuzzleTexture();
function makeDropletTexture() { // капля: вытянутое яркое ядро + мелкие спутники (читается как брызги, не как пар)
    try {
        const c = document.createElement('canvas'); c.width = c.height = 64;
        const ctx = c.getContext('2d'); const img = ctx.createImageData(64, 64);
        const blobs = [[0, 0, 52, 22, 1.0]]; // v102: ядро капли уже и плотнее — спрайт читается каплей, а не мягким шаром
        for (let i = 0; i < 9; i++) blobs.push([(Math.random() - .5) * 1.3, (Math.random() - .5) * 1.4, 130 + Math.random() * 130, 26, .3 + Math.random() * .35]); // v102: спутники — мелкие точки вокруг
        for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
            const u = (x - 31.5) / 32, v = (y - 31.5) / 32;
            let a = 0;
            for (const b of blobs) { const du = u - b[0], dv = v - b[1]; a += b[4] * Math.exp(-(du * du * b[2] + dv * dv * b[3])); }
            const o = (y * 64 + x) * 4;
            img.data[o] = 240; img.data[o + 1] = 248; img.data[o + 2] = 250; img.data[o + 3] = Math.min(1, a) * 255;
        }
        ctx.putImageData(img, 0, 0);
        return new THREE.CanvasTexture(c);
    } catch (e) { return null; }
}
const dropletTex = makeDropletTexture();
function makeNoisePuffTexture() { // v93: неровный дым/пыль вместо круглых спрайтов: сумма гауссовых пятен + радиальный спад
    try {
        const c = document.createElement('canvas'); c.width = c.height = 128;
        const g = c.getContext('2d'); const img = g.createImageData(128, 128);
        let seed = 1234567; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
        const blobs = [];
        for (let i = 0; i < 26; i++) { const a = rnd() * Math.PI * 2, rr = Math.pow(rnd(), 0.6) * 34; blobs.push([64 + Math.cos(a) * rr, 64 + Math.sin(a) * rr, 9 + rnd() * 20, 0.45 + rnd() * 0.55]); }
        for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
            let a = 0;
            for (const b of blobs) { const dx = x - b[0], dy = y - b[1]; a += b[3] * Math.exp(-(dx * dx + dy * dy) / (2 * b[2] * b[2])); }
            const d = Math.hypot(x - 64, y - 64), edge = Math.max(0, 1 - Math.pow(d / 62, 2));
            const al = Math.min(1, Math.max(0, (a - 0.42) * 1.5)) * edge; // v94: мягче и разреженнее — раньше noise-дым читался плотнее круглого glow
            const o = (y * 128 + x) * 4;
            img.data[o] = 255; img.data[o + 1] = 255; img.data[o + 2] = 255; img.data[o + 3] = Math.min(1, al) * 255;
        }
        g.putImageData(img, 0, 0);
        return new THREE.CanvasTexture(c);
    } catch (e) { return null; }
}
const noiseTex = makeNoisePuffTexture();
const fxSprites = [];
function spawnFxSprite(pos, opt) {
    opt = opt || {};
    if (fxSprites.length > 320) return null;
    const mat = new THREE.SpriteMaterial({
        map: opt.map || glowTex, color: opt.color || 0xffffff, transparent: true, rotation: opt.rotation || 0,
        opacity: opt.opacity != null ? opt.opacity : 0.9, depthWrite: false,
        blending: opt.additive === false ? THREE.NormalBlending : THREE.AdditiveBlending
    });
    const sp = new THREE.Sprite(mat);
    const size = opt.size || 1;
    sp.position.copy(pos); sp.scale.set(size, size, 1);
    scene.add(sp);
    const rec = { sprite: sp, vel: opt.vel ? opt.vel.clone() : new THREE.Vector3(), life: opt.life || 0.5, maxLife: opt.life || 0.5, baseOpacity: mat.opacity, grow: opt.grow || 0, baseSize: size, gravY: opt.gravY || 0 };
    fxSprites.push(rec);
    return rec;
}
function updateFxSprites(dt) {
    for (let i = fxSprites.length - 1; i >= 0; i--) {
        const f = fxSprites[i]; f.life -= dt;
        if (f.life <= 0) { scene.remove(f.sprite); f.sprite.material.dispose(); fxSprites.splice(i, 1); continue; }
        if (f.gravY) f.vel.y += f.gravY * dt; // капли падают по дуге, а не летят по прямой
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
const muzzleCones = [];
const coneGeo = new THREE.ConeGeometry(0.5, 2.4, 12, 1, true); coneGeo.translate(0, -1.2, 0);
function spawnMuzzleCone(pos, dir) { // конус пламени вдоль ствола (вершина в дуле, основание вперёд)
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffa54d).multiplyScalar(1.8), transparent: true, opacity: .75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const m = new THREE.Mesh(coneGeo, mat);
    m.position.copy(pos).addScaledVector(dir, .15);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.clone().normalize());
    const s = .85 + Math.random() * .5; m.scale.set(s, s, s);
    m.renderOrder = 5; scene.add(m);
    muzzleCones.push({ mesh: m, life: .07, maxLife: .07 });
}
function updateMuzzleCones(dt) {
    for (let i = muzzleCones.length - 1; i >= 0; i--) {
        const f = muzzleCones[i]; f.life -= dt;
        if (f.life <= 0) { scene.remove(f.mesh); f.mesh.material.dispose(); muzzleCones.splice(i, 1); continue; }
        f.mesh.material.opacity = .75 * (f.life / f.maxLife);
    }
}
function spawnMuzzleFlash(pos, dir) {
    spawnFxSprite(pos, { map: muzzleTex, color: new THREE.Color(0xffc46b).multiplyScalar(1.7), size: 2.0 + Math.random() * 0.8, life: 0.07, opacity: 1, vel: dir.clone().multiplyScalar(2), rotation: Math.random() * Math.PI * 2 }); // v100
    spawnFxSprite(pos, { color: new THREE.Color(0xffffff).multiplyScalar(1.8), size: 0.55, life: 0.05, opacity: 0.85 }); // v100
    spawnMuzzleCone(pos, dir);
    const smokePos = pos.clone().addScaledVector(dir, 0.7); smokePos.y += 0.2;
    spawnFxSprite(smokePos, { map: noiseTex || undefined, color: 0xcfc8bb, size: 0.8, life: 0.5, opacity: 0.24, additive: false, grow: 1.7, vel: dir.clone().multiplyScalar(2.2).add(new THREE.Vector3(0, 1, 0)) });
    spawnFxSprite(smokePos.clone().add(new THREE.Vector3(0, 0.35, 0)), { map: noiseTex || undefined, color: 0xb9b2a4, size: 1.0, life: 0.8, opacity: 0.16, additive: false, grow: 2.0, vel: dir.clone().multiplyScalar(1.1).add(new THREE.Vector3(0, 1.3, 0)) }); // медленное облачко пара/дыма (в дождь — пар)
    { // дымовое кольцо: пучки расходятся кольцом перпендикулярно стволу
        const up = Math.abs(dir.y) > .9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
        const u = new THREE.Vector3().crossVectors(dir, up).normalize();
        const v = new THREE.Vector3().crossVectors(dir, u).normalize();
        for (let i = 0; i < 5; i++) { // v94: кольцо дыма жиже
            const a = i / 5 * Math.PI * 2 + Math.random() * .4;
            const off = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
            const pp = smokePos.clone().addScaledVector(off, .38);
            spawnFxSprite(pp, { map: noiseTex || undefined, color: 0xd8d0c0, size: .38 + Math.random() * .22, life: .45 + Math.random() * .2, opacity: .22, additive: false, grow: 2.2, vel: dir.clone().multiplyScalar(2.6).addScaledVector(off, 1.7).add(new THREE.Vector3(0, .7, 0)) });
        }
    }
    { // v93: выстрел у земли поднимает пыль вдоль поверхности
        const gyM = getGroundY(pos.x, pos.z);
        if (pos.y - gyM < 2.4) {
            const rM = new THREE.Vector3(dir.z, 0, -dir.x);
            if (rM.lengthSq() > 1e-6) {
                rM.normalize();
                for (let i = 0; i < 3; i++) { // v94: наземной пыли от выстрела меньше
                    const pp = pos.clone().addScaledVector(dir, 1 + i * 0.7).addScaledVector(rM, (i % 2 ? 1 : -1) * (0.6 + i * 0.25));
                    pp.y = gyM + 0.35;
                    spawnFxSprite(pp, { map: noiseTex || undefined, color: 0xa08b68, size: 0.65 + i * 0.12, life: 0.8 + Math.random() * 0.35, opacity: 0.16, additive: false, grow: 2.2, rotation: Math.random() * 6.28, vel: rM.clone().multiplyScalar((i % 2 ? 1 : -1) * (1 + i * 0.4)).addScaledVector(dir, 0.5).add(new THREE.Vector3(0, 0.6, 0)) });
                }
            }
        }
    }
    pulseFlashLight(pos, 3.0, 0xffa040, 0.12);
    shakeForWorldPos(pos, 0.14);
}
const shockwaves = [];
const shockGeo = new THREE.RingGeometry(0.82, 1, 48); shockGeo.rotateX(-Math.PI / 2);
const dirtSpriteMat = new THREE.SpriteMaterial({ map: glowTex, color: 0x6e5a41, transparent: true, opacity: 0.92, depthWrite: false }); // v90: комья земли — мягкие спрайты
function spawnShockwave(pos, power) { // ударная волна по земле: световое кольцо + пылевое следом
    const gy = Math.max(0.15, Math.min(pos.y * 0.5, 0.9));
    const mk = (color, opacity, additive, speed, maxR) => {
        const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false, side: THREE.DoubleSide });
        const m = new THREE.Mesh(shockGeo, mat);
        m.position.set(pos.x, gy, pos.z); m.renderOrder = 4; m.scale.set(0.5, 1, 0.5);
        scene.add(m);
        shockwaves.push({ mesh: m, life: 0, maxLife: .5, speed: speed * power, maxR: maxR * power, baseOpacity: opacity });
    };
    mk(0xffc98a, .5, true, 17, 9);
    mk(0xb8a888, .32, false, 12, 6.5);
}
function updateShockwaves(dt) {
    for (let i = shockwaves.length - 1; i >= 0; i--) {
        const s = shockwaves[i]; s.life += dt;
        const k = s.life / s.maxLife;
        if (k >= 1) { scene.remove(s.mesh); s.mesh.material.dispose(); shockwaves.splice(i, 1); continue; }
        const r = Math.min(s.maxR, 0.5 + s.life * s.speed);
        s.mesh.scale.set(r, 1, r);
        s.mesh.material.opacity = s.baseOpacity * (1 - k) * (1 - k);
    }
}
function updateDamageSmoke(dt) { // дым и огонь у подбитых танков: чем ниже HP — тем чернее дым, ниже 18% — пламя
    if (typeof allTanks === 'undefined') return;
    for (const t of allTanks) {
        if (!t.alive || !t.hp || !t.pos) continue;
        const frac = t.hp / t.specs.hp;
        if (frac > .5) continue;
        const heavy = frac < .25, burning = frac < .18;
        t._smokeAcc = (t._smokeAcc || 0) + dt * (heavy ? 7 : 2.5);
        while (t._smokeAcc >= 1) {
            t._smokeAcc -= 1;
            const p = t.pos.clone(); p.y += 1.5 + Math.random() * .5;
            p.x += (Math.random() - 0.5) * 1.4; p.z += (Math.random() - 0.5) * 1.8;
            const col = new THREE.Color(0x9a938a).lerp(new THREE.Color(0x2e2a26), Math.min(1, (1 - frac) * 1.3));
            spawnFxSprite(p, { map: noiseTex || undefined, color: col, size: heavy ? 1.0 + Math.random() * .7 : .75 + Math.random() * .35, life: heavy ? 1.1 + Math.random() * .5 : .75 + Math.random() * .35, opacity: heavy ? .38 : .26, additive: false, grow: 2.0, vel: new THREE.Vector3((Math.random() - 0.5) * .8, heavy ? 2.6 + Math.random() : 1.6 + Math.random() * .6, (Math.random() - 0.5) * .8) });
            if (burning && Math.random() < .75) { // язычки пламени из моторного отсека
                const fp = p.clone(); fp.y += .2;
                spawnFxSprite(fp, { color: new THREE.Color(0xff8b3d).multiplyScalar(1.9), size: .8 + Math.random() * .5, life: .28 + Math.random() * .15, opacity: .95, vel: new THREE.Vector3(0, 2.2 + Math.random(), 0) });
                if (Math.random() < .3) spawnFxSprite(fp, { color: new THREE.Color(0xffd27a).multiplyScalar(2.2), size: .5, life: .18, opacity: 1, vel: new THREE.Vector3(0, 3, 0) });
            }
        }
        if (burning && Math.random() < dt * 2.2) pulseFlashLight(t.pos.clone().setY(t.pos.y + 1.8), .9, 0xff9040, .16); // мерцание света огня
    }
}
function spawnExplosion(pos, power) {
    power = power || 1;
    const base = pos.clone(); base.y += 0.7;
    spawnShockwave(pos, power);
    spawnFxSprite(base, { color: new THREE.Color(0xff9f43).multiplyScalar(2.2), size: 3.2 * power, life: 0.16, opacity: 0.95 });
    spawnFxSprite(base, { color: new THREE.Color(0xffe9b0).multiplyScalar(2.6), size: 1.6 * power, life: 0.1, opacity: 1 });
    spawnFxSprite(base, { color: new THREE.Color(0xff7b33).multiplyScalar(1.8), size: 4.6 * power, life: 0.22, opacity: 0.55 });
    for (let i = 0; i < 3; i++) {
        const sp = base.clone();
        sp.x += (Math.random() - 0.5) * 1.2; sp.z += (Math.random() - 0.5) * 1.2;
        spawnFxSprite(sp, { map: noiseTex || undefined, color: 0x8a7f72, size: 1.4 * power, life: 0.7 + Math.random() * 0.4, opacity: 0.38, additive: false, grow: 2.2, vel: new THREE.Vector3((Math.random() - 0.5) * 3, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 3) });
    }
    spawnParticles(base, 0xffd27a, Math.round(10 * power), 9); // раскалённые осколки
    spawnParticles(base, 0x6e6152, Math.round(6 * power), 6); // комья земли
    for (let i = 0; i < Math.round(12 * power); i++) { // фонтан грязи: крупные комья строго вверх
        const mesh = new THREE.Sprite(dirtSpriteMat);
        mesh.position.copy(base); mesh.scale.setScalar(0.5 + Math.random() * 0.4); // v90: комья спрайтами, не кубиками
        scene.add(mesh);
        particles.push({ mesh, vel: new THREE.Vector3((Math.random() - 0.5) * 6, (6 + Math.random() * 7) * (0.8 + power * 0.3), (Math.random() - 0.5) * 6), life: .7 + Math.random() * .5 });
    }
    spawnFxSprite(base.clone().add(new THREE.Vector3(0, 1.6 * power, 0)), { map: noiseTex || undefined, color: 0x7d7466, size: 1.1 * power, life: 1.1, opacity: 0.3, additive: false, grow: 2.6, vel: new THREE.Vector3(0, 2.2, 0) }); // высокий столб дыма
    for (let i = 0; i < 3; i++) { // продолжение столба выше: редеющий дым уносится вверх
        const sp = base.clone(); sp.y += (0.8 + i * 1.1) * power;
        spawnFxSprite(sp, { map: noiseTex || undefined, color: 0x6f665b, size: (1.3 + i * .5) * power, life: 1.3 + i * .4, opacity: .26, additive: false, grow: 2.6, vel: new THREE.Vector3((Math.random() - 0.5) * 1.2, 2.4 + Math.random() * 1.4, (Math.random() - 0.5) * 1.2) });
    }
    for (let i = 0; i < 3; i++) { // v93/v94: оседающая пыль у земли — реже и прозрачнее — долго расходится и тает, а не исчезает разом
        const dp = base.clone(), a = Math.random() * 6.28;
        dp.x += Math.cos(a) * (0.8 + Math.random()); dp.z += Math.sin(a) * (0.8 + Math.random()); dp.y = Math.max(0.25, base.y - 0.4);
        spawnFxSprite(dp, { map: noiseTex || undefined, color: 0x9a8a72, size: (0.85 + i * 0.2) * power, life: 1.2 + Math.random() * 0.5, opacity: 0.16, additive: false, grow: 2.2, rotation: Math.random() * 6.28, vel: new THREE.Vector3(Math.cos(a) * 0.8, 0.7, Math.sin(a) * 0.8) });
    }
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
// v93: следы гусениц — непрерывные ленты-«канавы» (раньше отдельные плашки каждые 0.85 м):
// углубление по центру, валики грунта по краям, солнечная сторона светлее, глубже на мокром грунте,
// рисунок размазывается при пробуксовке/развороте; лента живёт 42 с и тает в последней трети.
const trackPatches = []; // теперь здесь меши лент (по одному на борт каждого танка)
const trackRibbonMax = 240, trackRibbonLife = 42;
let trackTime = 0;
const _sunXZ = new THREE.Vector2((typeof sunDir !== 'undefined' ? sunDir.x : 72), (typeof sunDir !== 'undefined' ? sunDir.z : 40)).normalize();
const trackRibbonVert = 'attribute vec4 aInfo; varying vec2 vUv; varying vec4 vInfo; void main(){ vUv = uv; vInfo = aInfo; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const trackRibbonFrag = [
 'uniform float uTime;',
 'varying vec2 vUv; varying vec4 vInfo;',
 'float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }',
 'void main(){',
 ' float ageK = clamp((uTime - vInfo.x) / 42.0, 0.0, 1.0);',
 ' float fade = 1.0 - smoothstep(0.62, 1.0, ageK);',
 ' float u = vUv.x; float v = vUv.y;',
 ' float across = abs(u * 2.0 - 1.0);',
 ' float center = 1.0 - across * across;',
 ' float berm = smoothstep(0.5, 0.85, across) * (1.0 - smoothstep(0.85, 1.0, across));',
 ' float edgeSide = u < 0.5 ? -1.0 : 1.0;',
 ' float light = 0.82 - 0.28 * center + berm * (0.18 + 0.5 * edgeSide * vInfo.w);',
 ' float bars = 0.82 + 0.18 * sin(v * 46.0);', // v102: траки лишь намечены — без резкого повторяющегося рисунка
 ' float churn = 0.72 + 0.28 * hash12(floor(vec2(u * 3.0, v * 7.0)));', // v102: комки крупнее и мягче
 ' float tread = mix(bars, churn, vInfo.y * 0.8) * (0.70 + 0.45 * hash12(floor(vec2(u * 2.0, v * 3.5))));', // v102: пятна разрывов вдоль следа
 ' vec3 col = mix(vec3(0.145, 0.12, 0.095), vec3(0.24, 0.20, 0.15), tread) * light;',
 ' col *= 1.0 - 0.10 * vInfo.z;',
 ' float alpha = (0.32 + 0.38 * center + 0.18 * berm) * tread;',
 ' alpha *= smoothstep(1.0, 0.55, across);', // v102: боковые края следа растворяются шире
 ' gl_FragColor = vec4(col, alpha * fade * 0.75);', // v102: след в целом мягче во времени и по плотности
 '}'
].join('\n');
function makeTrackRibbonMesh() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(trackRibbonMax * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(trackRibbonMax * 2 * 2), 2).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aInfo', new THREE.BufferAttribute(new Float32Array(trackRibbonMax * 2 * 4), 4).setUsage(THREE.DynamicDrawUsage));
    const idx = [];
    for (let i = 0; i < trackRibbonMax - 1; i++) { const a = 2 * i, b = a + 1, c = a + 2, d = a + 3; idx.push(a, b, c, b, d, c); }
    geo.setIndex(idx); geo.setDrawRange(0, 0);
    const mat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 } }, vertexShader: trackRibbonVert, fragmentShader: trackRibbonFrag, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 2; scene.add(mesh); // v95: ленты поверх контактных теней
    const rec = { mesh, points: [], acc: 0, dist: 0, side: 0 };
    mesh.userData.ribbon = rec; trackPatches.push(mesh);
    return rec;
}
function rebuildTrackRibbon(rec) {
    const pts = rec.points, n = pts.length, geo = rec.mesh.geometry;
    const posA = geo.attributes.position, uvA = geo.attributes.uv, infoA = geo.attributes.aInfo;
    for (let i = 0; i < n; i++) {
        const p = pts[i], pn = pts[Math.min(n - 1, i + 1)], pp = pts[Math.max(0, i - 1)];
        let dx = pn.x - pp.x, dz = pn.z - pp.z; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
        const ax = -dz, az = dx, sun = ax * _sunXZ.x + az * _sunXZ.y;
        for (let k = 0; k < 2; k++) {
            const sgn = k ? 1 : -1, ex = p.x + ax * sgn * 0.29, ez = p.z + az * sgn * 0.29, vi = 2 * i + k;
            posA.setXYZ(vi, ex, getGroundY(ex, ez) + 0.035, ez);
            uvA.setXY(vi, k, p.dist - pts[0].dist);
            infoA.setXYZW(vi, p.birth, p.slip, p.depth, sun);
        }
    }
    posA.needsUpdate = true; uvA.needsUpdate = true; infoA.needsUpdate = true;
    geo.setDrawRange(0, Math.max(0, (n - 1) * 6));
}
function appendTrackPoint(rec, t, side) {
    const right = new THREE.Vector3(Math.cos(t.yaw), 0, -Math.sin(t.yaw));
    const off = t.hitHalf ? Math.max(.6, t.hitHalf.x - .35) : .95;
    const cx = t.pos.x + right.x * side * off, cz = t.pos.z + right.z * side * off;
    const wi = (typeof waterInfoAt !== 'undefined') ? waterInfoAt(cx, cz) : { depth: riverWaterY(cx, cz) - getGroundY(cx, cz) };
    if (wi.depth > 0.05) return; // v82/v93: в воде следов нет — вода уносит
    rec.dist += Math.abs(rec.acc);
    const last = rec.points[rec.points.length - 1];
    if (last && Math.hypot(cx - last.x, cz - last.z) > 4) { rec.points.length = 0; rec.dist = 0; } // респавн/телепорт: ленту не тянем через карту
    const depth = wi.depth > 0.005 ? 1.35 : 0.65; // мокрый берег — глубже, сухая трава — мельче
    rec.points.push({ x: cx, z: cz, dist: rec.dist, birth: trackTime, slip: Math.min(1, Math.max(0, t._slip || 0)), depth });
    while (rec.points.length > trackRibbonMax) rec.points.shift();
    while (rec.points.length && trackTime - rec.points[0].birth > trackRibbonLife) rec.points.shift();
    rebuildTrackRibbon(rec);
}
// v95: мягкие контактные тени — эллипс-пятно под домами (статика) и под каждым танком (следит за ним)
const blobShadowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    gr.addColorStop(0, 'rgba(0,0,0,0.55)');
    gr.addColorStop(0.55, 'rgba(0,0,0,0.32)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
})();
const blobShadowGeo = new THREE.PlaneGeometry(1, 1); blobShadowGeo.rotateX(-Math.PI / 2);
function makeBlobShadow(op) {
    const m = new THREE.Mesh(blobShadowGeo, new THREE.MeshBasicMaterial({ map: blobShadowTex, transparent: true, opacity: op, depthWrite: false }));
    m.renderOrder = 1; m.frustumCulled = false;
    return m;
}
for (const o of obstacles) { // под избушками
    const b = makeBlobShadow(0.3);
    b.position.set(o.x, getGroundY(o.x, o.z) + 0.03, o.z);
    b.scale.set(o.hw * 3.0, 1, o.hd * 3.0);
    scene.add(b);
}
function updateTracks(dt) {
    if (typeof allTanks !== 'undefined') {
        for (const t of allTanks) {
            if (!t.alive || !t.pos) { if (t._trackRibbons) for (const r of t._trackRibbons) { r.points.length = 0; r.mesh.geometry.setDrawRange(0, 0); } if (t._blob) t._blob.visible = false; continue; }
            if (!t._trackRibbons) { t._trackRibbons = [makeTrackRibbonMesh(), makeTrackRibbonMesh()]; t._trackRibbons[0].side = -1; t._trackRibbons[1].side = 1; }
            for (const rec of t._trackRibbons) {
                rec.acc += (rec.side < 0 ? (t._spdL || 0) : (t._spdR || 0)) * dt;
                if (Math.abs(rec.acc) >= 0.3) { appendTrackPoint(rec, t, rec.side); rec.acc = 0; }
            }
            if (!t._blob) { t._blob = makeBlobShadow(0.38); scene.add(t._blob); } // v95: контактная тень танка
            { const hh = t.hitHalf || { x: 1.4, z: 1.9 }, gyB = getGroundY(t.pos.x, t.pos.z);
              t._blob.visible = true;
              t._blob.position.set(t.pos.x, gyB + 0.03, t.pos.z);
              t._blob.rotation.y = t.yaw;
              t._blob.scale.set(hh.x * 2.6, 1, hh.z * 2.6);
              const hAbove = Math.max(0, t.pos.y - gyB - 0.52);
              t._blob.material.opacity = 0.38 * Math.max(0.25, 1 - hAbove * 0.3); }
            const f2 = new THREE.Vector3(Math.sin(t.yaw), 0, Math.cos(t.yaw));
            const r2 = new THREE.Vector3(Math.cos(t.yaw), 0, -Math.sin(t.yaw));
            const off2 = t.hitHalf ? Math.max(.6, t.hitHalf.x - .35) : .95;
            const spd = t.vel ? t.vel.length() : 0;
            const prevSpd = (t._fxPrevSpd == null ? spd : t._fxPrevSpd);
            const accel = dt > 0 ? (spd - prevSpd) / dt : 0;
            t._fxPrevSpd = spd;
            const yawRate = Math.abs(t.yawVel || 0);
            const maneuver = Math.min(1, Math.max(0, accel) * 0.18 + yawRate * 0.45 + (t._slip || 0) * 0.35);
            let surfF = 0.75;
            { const wiD = (typeof waterInfoAt !== 'undefined') ? waterInfoAt(t.pos.x, t.pos.z) : null; if (wiD && wiD.depth > 0.05) surfF = 0; else if (wiD && wiD.depth > 0.005) surfF = 1.25; }
            if (surfF > 0 && (spd > 1.2 || yawRate > 0.7)) { // v93: пыль гуще при разгоне/развороте, почти нет на мокром; комья и клочья травы при манёвре
                t._dustAcc = (t._dustAcc || 0) + dt * (spd * 0.38 + yawRate * 1.7 + Math.max(0, accel) * 0.22) * surfF * (0.45 + maneuver * 0.4); // v94: пыли заметно меньше
                const sn = Math.min(1, spd / 11);
                while (t._dustAcc >= 1) {
                    t._dustAcc -= 1;
                    const side = Math.random() < .5 ? -1 : 1;
                    const p = t.pos.clone().addScaledVector(f2, -1.8 + Math.random() * 3.4).addScaledVector(r2, side * off2);
                    p.y = getGroundY(p.x, p.z) + .3;
                    spawnFxSprite(p, { map: noiseTex || undefined, color: 0xa8946f, size: .5 + Math.random() * .35 + sn * .25, life: .5 + Math.random() * .4, opacity: .10 + sn * .12, additive: false, grow: 1.6, rotation: Math.random() * 6.28, vel: r2.clone().multiplyScalar(side * (.7 + Math.random())).addScaledVector(f2, -.3 - Math.random() * .6).add(new THREE.Vector3(0, .7 + Math.random() * .9, 0)) });
                    if (Math.random() < 0.25 + maneuver * 0.45) spawnParticles(p, 0x6e5a41, 1, 2.5); // комья земли из-под гусениц
                    if (surfF < 1.1 && Math.random() < 0.25 + maneuver * 0.3) spawnFxSprite(p, { map: noiseTex || undefined, color: 0x5f7d3c, size: .28, life: .5, opacity: .8, additive: false, vel: f2.clone().multiplyScalar(-1 - Math.random()).add(new THREE.Vector3(0, 1.6 + Math.random(), 0)) }); // клочья травы
                }
            }
            { // v93: выхлоп по нагрузке — дымка на холостых, тёмный дым при разгоне/развороте, редкие хлопки пламени
                const load = Math.min(1, Math.max(0, accel) * 0.14 + yawRate * 0.4 + (t.hp < t.specs.hp * 0.5 ? 0.45 : 0) + (spd > 1 ? 0.2 : 0));
                t._exhAcc = (t._exhAcc || 0) + dt * (0.35 + load * 2.6); // v94: выхлопа вдвое меньше
                while (t._exhAcc >= 1) {
                    t._exhAcc -= 1;
                    t._exhSide = (t._exhSide || 1) * -1;
                    const es = t._exhSide;
                    const ep = t.pos.clone().addScaledVector(r2, es * (off2 + 0.12)).addScaledVector(f2, -(t.hitHalf ? t.hitHalf.z : 1.8) + 0.75);
                    ep.y = t.pos.y + 0.98;
                    const col = new THREE.Color(0xb8b2a6).lerp(new THREE.Color(0x3a352f), load);
                    spawnFxSprite(ep, { map: noiseTex || undefined, color: col, size: .38 + load * .45 + Math.random() * .15, life: .55 + load * .5, opacity: .10 + load * .16, additive: false, grow: 1.8, rotation: Math.random() * 6.28, vel: f2.clone().multiplyScalar(-1.2 - load * 2.2).addScaledVector(r2, es * 0.4).add(new THREE.Vector3(0, .9 + load * .8, 0)) });
                    if (load > 0.55 && Math.random() < 0.3) { spawnFxSprite(ep, { color: new THREE.Color(0xff8b3d).multiplyScalar(2), size: .5, life: .12, opacity: .9, vel: f2.clone().multiplyScalar(-1.5).add(new THREE.Vector3(0, 0.8, 0)) }); pulseFlashLight(ep, 1.1, 0xff9040, .1); }
                }
            }
            // Вода реки: танк идёт вброд — брызги-капли у бортов по дугам, носовая волна, пена за кормой.
            // (Никакого «паровоза»: капли мелкие, у самой воды, пена прозрачная.)
            // Урона от воды нет: брод ~0.55 м, танк по оси катков в воде, башня сухая.
            {
                const wi = (typeof waterInfoAt !== 'undefined') ? waterInfoAt(t.pos.x, t.pos.z) : { depth: riverWaterY(t.pos.x, t.pos.z) - getGroundY(t.pos.x, t.pos.z), y: riverWaterY(t.pos.x, t.pos.z) };
                const wy = wi.y;
                const depth = wi.depth;
                const inWater = depth > 0.05;
                const spd2 = t.vel ? t.vel.length() : 0;
                const f3 = new THREE.Vector3(Math.sin(t.yaw), 0, Math.cos(t.yaw));
                const r3 = new THREE.Vector3(Math.cos(t.yaw), 0, -Math.sin(t.yaw));
                const hullHalf = t.hitHalf ? Math.max(1.3, t.hitHalf.x + .35) : 1.6;
                const spray = (pp, vel, size, op, life) => spawnFxSprite(pp, { map: dropletTex || undefined, color: 0xcfe0ea, size, life, opacity: op, additive: false, grow: .25, gravY: -9, vel }); // v102: капли воды мелкие и полупрозрачные — блуму не за что взяться
                if (inWater && !t._inWater) { // въехали в воду — всплеск каплями
                    t._inWater = true; t._wadeAcc = 0; t._idleSplashAcc = 0;
                    for (let k = 0; k < 12; k++) {
                        const side3 = k % 2 ? 1 : -1;
                        const pp = t.pos.clone().addScaledVector(f3, -2 + Math.random() * 4).addScaledVector(r3, side3 * (hullHalf + .15));
                        pp.y = wy + 0.1;
                        spray(pp, r3.clone().multiplyScalar(side3 * (1.2 + Math.random() * 1.6)).addScaledVector(f3, (Math.random() - .4) * 1.2).add(new THREE.Vector3(0, 2 + Math.random() * 1.6, 0)), .14 + Math.random() * .1, .5, .45 + Math.random() * .25); // v102
                    }
                }
                if (!inWater) { t._inWater = false; t._wadeAcc = 0; t._idleSplashAcc = 0; }
                else if (spd2 > 0.5) { // на ходу: капли с бортов + нос + лёгкая пена за кормой
                    t._wadeAcc = (t._wadeAcc || 0) + dt * (1.2 + spd2 * 1.1);
                    const sn3 = Math.min(1, spd2 / 9);
                    while (t._wadeAcc >= 1) {
                        t._wadeAcc -= 1;
                        for (const side3 of [-1, 1]) {
                            if (Math.random() < .25) continue;
                            const pp = t.pos.clone().addScaledVector(f3, -2.1 + Math.random() * 4.2).addScaledVector(r3, side3 * (hullHalf + .1 + Math.random() * .3));
                            pp.y = wy + 0.1;
                            spray(pp, r3.clone().multiplyScalar(side3 * (1.1 + Math.random() * 1.4 + sn3 * 1.2)).addScaledVector(f3, -.4 - Math.random() * .6).add(new THREE.Vector3(0, 1.7 + Math.random() * 1.6 + sn3 * .9, 0)), .12 + Math.random() * .12 + sn3 * .07, .45, .4 + Math.random() * .25); // v102
                        }
                        if (Math.random() < .7) { // носовая волна
                            const sb = Math.random() < .5 ? -1 : 1;
                            const pb = t.pos.clone().addScaledVector(f3, 2.0 + Math.random() * .7).addScaledVector(r3, sb * (.3 + Math.random() * .7));
                            pb.y = wy + 0.1;
                            spray(pb, f3.clone().multiplyScalar(.9 + Math.random() * .8).addScaledVector(r3, sb * (1 + Math.random())).add(new THREE.Vector3(0, .7 + Math.random() * .7, 0)), .15 + Math.random() * .09, .42, .4 + Math.random() * .2); // v102
                        }
                    }
                } else { // стоит в воде: изредка капли у бортов
                    t._idleSplashAcc = (t._idleSplashAcc || 0) + dt;
                    if (t._idleSplashAcc > 0.45) {
                        t._idleSplashAcc = 0;
                        const side3 = Math.random() < .5 ? -1 : 1;
                        const pp = t.pos.clone().addScaledVector(f3, -1.8 + Math.random() * 3.6).addScaledVector(r3, side3 * (hullHalf + .12));
                        pp.y = wy + 0.08;
                        spray(pp, r3.clone().multiplyScalar(side3 * (1 + Math.random())).add(new THREE.Vector3(0, 1.5 + Math.random() * 1.2, 0)), .13 + Math.random() * .09, .42, .4 + Math.random() * .2); // v102
                    }
                }
            }
        }
    }
    trackTime += dt;
    for (const m of trackPatches) m.material.uniforms.uTime.value = trackTime;
}
function updateFx(dt) { updateFxSprites(dt); updateFlashLights(dt); updateMuzzleCones(dt); updateShockwaves(dt); updateDamageSmoke(dt); updateTracks(dt); }
