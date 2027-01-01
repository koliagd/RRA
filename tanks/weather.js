// Boom Tanks — погода: дождь, брызги по лужам, зеркальные лужи, туман и молнии.
// Классические скрипты с общей областью видимости: порядок тегов в boom-tanks.html важен, не переставлять.
const WIND = new THREE.Vector3(1.6, 0, 0.7); // ветер сносит дождь и туман

// --- ДОЖДЬ: полосы-капли вдоль вектора скорости (motion streaks), квады на камеру ---
// Приёмы (Three.js rain guides / Garg & Nayar): дождь виден полосами из-за выдержки,
// ближние капли шире и прозрачнее, дальние тоньше и растворяются в дымке; порывы ветра
// меняют наклон; брызги рождаются там, куда капля реально долетела (земля, лужи, крыши).
const isCoarseWeather = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
const RAIN_N = isCoarseWeather ? 650 : 1150;
const RAIN_BOX = 70, RAIN_H = 30;
const rainPositions = new Float32Array(RAIN_N * 6 * 3);
const rainColors = new Float32Array(RAIN_N * 6 * 4);
const rainUvs = new Float32Array(RAIN_N * 6 * 2);
const rainDrops = [];
{
    const uvPat = [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]; // хвост→голова, слева→справа
    for (let i = 0; i < RAIN_N; i++) {
        rainDrops.push({
            x: (Math.random() - 0.5) * RAIN_BOX,
            y: Math.random() * RAIN_H,
            z: (Math.random() - 0.5) * RAIN_BOX,
            speed: 17 + Math.random() * 10,
            shade: 0.75 + Math.random() * 0.45,
            wob: Math.random() * Math.PI * 2
        });
        const uo = i * 12;
        for (let v = 0; v < 6; v++) { rainUvs[uo + v * 2] = uvPat[v][0]; rainUvs[uo + v * 2 + 1] = uvPat[v][1]; }
    }
}
const rainGeo = new THREE.BufferGeometry();
const rainPosAttr = new THREE.BufferAttribute(rainPositions, 3); rainPosAttr.setUsage(THREE.DynamicDrawUsage);
const rainColAttr = new THREE.BufferAttribute(rainColors, 4); rainColAttr.setUsage(THREE.DynamicDrawUsage);
rainGeo.setAttribute('position', rainPosAttr);
rainGeo.setAttribute('aColor', rainColAttr);
rainGeo.setAttribute('uv', new THREE.BufferAttribute(rainUvs, 2));
const rainMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uColor: { value: new THREE.Color(0xa9c0d2) } },
    vertexShader: `
        attribute vec4 aColor;
        varying vec2 vUv; varying vec4 vColor;
        void main() { vUv = uv; vColor = aColor; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: `
        uniform vec3 uColor;
        varying vec2 vUv; varying vec4 vColor;
        void main() {
            float along = smoothstep(0.0, 0.30, vUv.y) * smoothstep(1.0, 0.60, vUv.y);
            float across = sin(vUv.x * 3.14159);
            float a = vColor.a * along * (0.30 + 0.70 * across);
            if (a < 0.004) discard;
            gl_FragColor = vec4(uColor * vColor.rgb, a);
            #include <tonemapping_fragment>
            #include <encodings_fragment>
        }
    `
});
const rainMesh = new THREE.Mesh(rainGeo, rainMat);
rainMesh.frustumCulled = false;
scene.add(rainMesh);

function smoothstepJs(a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
// Пол, на который долетает капля: рельеф + крыши избушек и кроны деревьев (obstacles.h).
function rainFloorY(x, z) {
    let y = getGroundY(x, z);
    for (const o of obstacles) if (Math.abs(x - o.x) <= o.hw && Math.abs(z - o.z) <= o.hd && o.h > y) y = o.h;
    return y;
}
let rainTime = 0;
function updateRain(dt, focus) {
    rainTime += dt;
    const gust = 1 + 0.35 * Math.sin(rainTime * 0.7) + 0.18 * Math.sin(rainTime * 1.73 + 1.3); // порывы: наклон плавает
    const windX = WIND.x * gust, windZ = WIND.z * gust;
    const cam = camera.position;
    for (let i = 0; i < RAIN_N; i++) {
        const d = rainDrops[i];
        d.y -= d.speed * dt;
        d.x += windX * dt;
        d.z += windZ * dt;
        if (d.y < rainFloorY(d.x, d.z) + 0.08) {
            d.y += RAIN_H;
            d.x = focus.x + (Math.random() - 0.5) * RAIN_BOX;
            d.z = focus.z + (Math.random() - 0.5) * RAIN_BOX;
        }
        let dx = d.x - focus.x;
        if (dx > RAIN_BOX / 2) d.x -= RAIN_BOX; else if (dx < -RAIN_BOX / 2) d.x += RAIN_BOX;
        let dz = d.z - focus.z;
        if (dz > RAIN_BOX / 2) d.z -= RAIN_BOX; else if (dz < -RAIN_BOX / 2) d.z += RAIN_BOX;

        const toCamX = cam.x - d.x, toCamY = cam.y - d.y, toCamZ = cam.z - d.z;
        const dist = Math.sqrt(toCamX * toCamX + toCamY * toCamY + toCamZ * toCamZ) + 0.001;
        // направление полёта капли (ветер + гравитация)
        let vx = windX, vy = -d.speed, vz = windZ;
        const vl = Math.sqrt(vx * vx + vy * vy + vz * vz); vx /= vl; vy /= vl; vz /= vl;
        // сторона квада: перпендикуляр полёту и взгляду на каплю (цилиндрический билборд)
        let sx = vy * toCamZ - vz * toCamY, sy = vz * toCamX - vx * toCamZ, sz = vx * toCamY - vy * toCamX;
        const sl = Math.sqrt(sx * sx + sy * sy + sz * sz);
        if (sl > 1e-5) { sx /= sl; sy /= sl; sz /= sl; } else { sx = 1; sy = 0; sz = 0; }
        const len = Math.min(1.25, Math.max(0.55, 0.35 + d.speed * 0.020 + dist * 0.006)); // выдержка: полоса растёт со скоростью и дистанцией
        const wid = Math.min(0.020, Math.max(0.006, dist * 0.0018)) * (0.65 + d.shade * 0.35);
        const tx = d.x - vx * len, ty = d.y - vy * len, tz = d.z - vz * len; // хвост полосы
        // глубина: вплотную к камере капли растворяются, дальние тонут в дымке
        const env = smoothstepJs(2.2, 5.5, dist) * (1 - 0.75 * smoothstepJs(28, 68, dist));
        const alpha = (0.035 + 0.075 * d.shade) * env * (0.85 + 0.15 * Math.sin(rainTime * 3 + d.wob));
        const o = i * 18, co = i * 24, hw = wid / 2;
        // A хвост-слева, B хвост-справа, C голова-справа, D голова-слева; треугольники ABC, ACD
        rainPositions[o] = tx - sx * hw; rainPositions[o + 1] = ty - sy * hw; rainPositions[o + 2] = tz - sz * hw;
        rainPositions[o + 3] = tx + sx * hw; rainPositions[o + 4] = ty + sy * hw; rainPositions[o + 5] = tz + sz * hw;
        rainPositions[o + 6] = d.x + sx * hw; rainPositions[o + 7] = d.y + sy * hw; rainPositions[o + 8] = d.z + sz * hw;
        rainPositions[o + 9] = tx - sx * hw; rainPositions[o + 10] = ty - sy * hw; rainPositions[o + 11] = tz - sz * hw;
        rainPositions[o + 12] = d.x + sx * hw; rainPositions[o + 13] = d.y + sy * hw; rainPositions[o + 14] = d.z + sz * hw;
        rainPositions[o + 15] = d.x - sx * hw; rainPositions[o + 16] = d.y - sy * hw; rainPositions[o + 17] = d.z - sz * hw;
        for (let v = 0; v < 6; v++) {
            rainColors[co + v * 4] = d.shade; rainColors[co + v * 4 + 1] = d.shade;
            rainColors[co + v * 4 + 2] = d.shade; rainColors[co + v * 4 + 3] = alpha;
        }
    }
    rainPosAttr.needsUpdate = true;
    rainColAttr.needsUpdate = true;
}

// --- БРЫЗГИ ДОЖДЯ: мягкие расходящиеся кольца; часть — по лужам и пруду ---
const puddleData = [];
function makeSplashTexture() {
    try {
        const c = document.createElement('canvas'); c.width = c.height = 64;
        const ctx = c.getContext('2d');
        const img = ctx.createImageData(64, 64);
        for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
            const dx = (x - 31.5) / 32, dy = (y - 31.5) / 32, r = Math.sqrt(dx * dx + dy * dy);
            const ring = Math.exp(-Math.pow((r - 0.62) / 0.13, 2));
            const inner = Math.exp(-r * r * 16) * 0.22;
            const a = Math.max(0, Math.min(1, ring + inner)) * (r < 1 ? 1 : 0);
            const o = (y * 64 + x) * 4;
            img.data[o] = 216; img.data[o + 1] = 233; img.data[o + 2] = 245; img.data[o + 3] = a * 255;
        }
        ctx.putImageData(img, 0, 0);
        return new THREE.CanvasTexture(c);
    } catch (e) { return null; }
}
const splashTex = makeSplashTexture();
const SPLASH_N = 60;
const splashPlaneGeo = new THREE.PlaneGeometry(2, 2); splashPlaneGeo.rotateX(-Math.PI / 2);
const splashRingGeo = new THREE.RingGeometry(0.55, 0.8, 14); splashRingGeo.rotateX(-Math.PI / 2);
const splashes = [];
for (let i = 0; i < SPLASH_N; i++) {
    const mat = new THREE.MeshBasicMaterial({ map: splashTex || undefined, color: 0xd6e6f2, transparent: true, opacity: 0, depthWrite: false });
    const mesh = new THREE.Mesh(splashTex ? splashPlaneGeo : splashRingGeo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    scene.add(mesh);
    splashes.push({ mesh, life: 0, maxLife: 0.35, size: 0.25 });
}
function respawnSplash(s, focus) {
    let x, y, z;
    if (puddleData.length && Math.random() < 0.45) {
        const pd = puddleData[Math.floor(Math.random() * puddleData.length)];
        const ang = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random() * 0.7);
        x = pd.x + Math.cos(ang) * rr * pd.r * pd.sx; z = pd.z + Math.sin(ang) * rr * pd.r * pd.syz;
        y = pd.y + 0.02; s.size = 0.10 + Math.random() * 0.15;
    } else {
        const ang = Math.random() * Math.PI * 2, rad = Math.sqrt(Math.random()) * 30;
        x = focus.x + Math.cos(ang) * rad; z = focus.z + Math.sin(ang) * rad;
        y = rainFloorY(x, z) + 0.03; s.size = 0.13 + Math.random() * 0.19;
    }
    s.mesh.position.set(x, y, z);
    s.mesh.rotation.y = Math.random() * Math.PI;
    s.maxLife = 0.28 + Math.random() * 0.2;
    s.life = Math.random() * s.maxLife;
}
splashes.forEach(s => respawnSplash(s, camera.position));
function updateSplashes(dt) {
    if (typeof puddleSplashes !== 'undefined') for (const s of puddleSplashes) { // кольца дождя по лужицам: расходятся циклически
        s.life += dt;
        if (s.life >= s.maxLife) s.life -= s.maxLife;
        const k = s.life / s.maxLife;
        const sc = s.size * (0.35 + k * 2.4);
        s.mesh.scale.set(sc, 1, sc);
        s.mesh.material.opacity = 0.55 * Math.pow(1 - k, 1.25);
    }
    for (const s of splashes) {
        s.life += dt;
        if (s.life >= s.maxLife) respawnSplash(s, camera.position);
        const k = s.life / s.maxLife;
        const sc = s.size * (0.5 + k * 1.7);
        s.mesh.scale.set(sc, 1, sc * (0.75 + (s.size - 0.1) * 0.4));
        s.mesh.material.opacity = 0.38 * Math.pow(1 - k, 1.4);
    }
}

// --- ВОДА: planar reflection (один проход в полразрешения) + пруд в низинах + лужи ---
// Зеркальная камера под плоскостью воды; проекционные координаты в шейдере дают
// настоящие отражения танков/избушек/неба. Рябь от дождя — процедурный шум в UV,
// отражение смешивается по Френелю, края луж мягко растворяются в мокрую землю.
const WATER_Y = -0.32;
const reflectionRT = new THREE.WebGLRenderTarget(isCoarseWeather ? 512 : 768, isCoarseWeather ? 512 : 768, {
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true,
    type: (typeof HDR_OK !== 'undefined' && HDR_OK) ? THREE.HalfFloatType : THREE.UnsignedByteType
});
const reflCamera = new THREE.PerspectiveCamera(camera.fov, camera.aspect, 0.2, 600);
const waterShared = {
    tReflect: { value: reflectionRT.texture },
    uTexMatrix: { value: new THREE.Matrix4() },
    uTime: { value: 0 },
    uPlaneY: { value: WATER_Y }, // зеркальная плоскость прохода отражения
    uTanks: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] } // x,z,сила воды,0 — кольца/пена от танков
};
const reflBias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
const reflClipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WATER_Y);
let reflPlaneY = WATER_Y;
function reflectionPlaneYAtFocus() { // плоскость отражения — на высоте воды у игрока: отражение СВОЕГО танка точное
    try {
        if (typeof allTanks !== 'undefined') {
            const pt = allTanks.find(t => t.isPlayer && t.alive && t.pos);
            if (pt) {
                const rp = riverProfile(pt.pos.x, pt.pos.z);
                return rp.p > 0.25 ? riverWaterY(pt.pos.x, pt.pos.z) : getGroundY(pt.pos.x, pt.pos.z) + 0.05;
            }
        }
    } catch (e) { /* без игрока — старая плоскость */ }
    return WATER_Y;
}
const waterRefl = { rt: reflectionRT, frames: 0 };
let reflFrame = 0;
const _reflDir = new THREE.Vector3(), _reflTarget = new THREE.Vector3(), _reflUp = new THREE.Vector3();

const WAVE_GLSL = `
            float whash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p + 33.33); return fract((p.x + p.y) * p.x); } // без sin: нет полосатых артефактов на больших координатах
            float wnoise(vec2 p) {
                vec2 i = floor(p), f = fract(p);
                f = f * f * (3.0 - 2.0 * f);
                return mix(mix(whash(i), whash(i + vec2(1.0, 0.0)), f.x),
                           mix(whash(i + vec2(0.0, 1.0)), whash(i + vec2(1.0, 1.0)), f.x), f.y);
            }
            float wfbm(vec2 p) {
                float v = 0.0, a = 0.5;
                for (int i = 0; i < 4; i++) { v += a * wnoise(p); p = p * 2.03 + vec2(17.3, 9.1); a *= 0.5; }
                return v;
            }
            float wfbmLow(vec2 p) { // 2 октавы: длина волны в разы больше шага вершин — без алиасинга полосами
                float v = 0.0, a = 0.5;
                for (int i = 0; i < 2; i++) { v += a * wnoise(p); p = p * 2.03 + vec2(17.3, 9.1); a *= 0.5; }
                return v;
            }
            float waterHeight(vec2 xz, float t) {
                // Ходовые волны: направленные зыби разной длины (≥3.4 м — в разы больше шага вершин,
                // алиасинга по рядам нет в принципе) + шумовая модуляция амплитуды против «синусоидности».
                float h = sin(dot(xz, vec2(0.83, 0.31)) - t * 2.2) * 0.5
                        + sin(dot(xz, vec2(-0.52, 1.13)) - t * 3.0 + 1.7) * 0.32
                        + sin(dot(xz, vec2(1.71, -0.64)) - t * 4.0 + 4.1) * 0.18;
                float n = wfbmLow(xz * 0.35 + uDrift * t);
                return h * (0.55 + 0.7 * n) * uWaveAmp;
            }
`;
function makeWaterMaterial(baseRefl, edgeFade) {
    return new THREE.ShaderMaterial({
        transparent: true, depthWrite: false,
        uniforms: {
            tReflect: waterShared.tReflect, uTexMatrix: waterShared.uTexMatrix, uTime: waterShared.uTime, uPlaneY: waterShared.uPlaneY, uTanks: waterShared.uTanks,
            uBaseRefl: { value: baseRefl }, uEdgeFade: { value: edgeFade },
            uWaveAmp: { value: edgeFade > 1.5 ? 0.26 : 0.05 }, uDrift: { value: edgeFade > 1.5 ? new THREE.Vector2(-0.85, 0.1) : new THREE.Vector2(0.3, 0.18) },
            uFogColor: { value: new THREE.Color(0x9db2c2) }
        },
        vertexShader: `
            uniform mat4 uTexMatrix;
            uniform float uPlaneY, uTime, uWaveAmp, uEdgeFade;
            uniform vec2 uDrift;
            uniform vec4 uTanks[6];
            varying vec3 vWorldPos;
            varying vec4 vProj;
            varying vec2 vUv;
            ${WAVE_GLSL}
            void main() {
                vUv = uv;
                vec4 wp = modelMatrix * vec4(position, 1.0);
                float env = 1.0;
                if (uEdgeFade > 0.5 && uEdgeFade < 1.5) {
                    float d = length(uv - 0.5) * 2.0;
                    env = 1.0 - smoothstep(0.60, 1.02, d);
                } else if (uEdgeFade > 1.5) {
                    env = smoothstep(0.0, 0.20, uv.x) * (1.0 - smoothstep(0.80, 1.0, uv.x));
                }
                float h = waterHeight(wp.xz, uTime) * env;
                for (int i = 0; i < 6; i++) {
                    vec4 tk = uTanks[i];
                    if (tk.z < 0.01) continue;
                    vec2 dv = wp.xz - tk.xy;
                    float td = length(dv);
                    vec2 fwd = vec2(sin(tk.w), cos(tk.w));
                    vec2 rgt = vec2(fwd.y, -fwd.x);
                    float lx = dot(dv, fwd), lz = dot(dv, rgt);
                    float ringH = sin(td * 6.5 - uTime * 7.0) * exp(-td * 0.3) * tk.z;
                    float bow = exp(-((lx - 2.6) * (lx - 2.6) + lz * lz) * 0.35) * tk.z;
                    float stern = exp(-((lx + 2.4) * (lx + 2.4) + lz * lz) * 0.3) * tk.z;
                    h += (ringH * 0.045 + bow * 0.11 - stern * 0.08) * env;
                }
                wp.y += h; // НАСТОЯЩАЯ волна: вершины поверхности реально ходят вверх-вниз
                vWorldPos = wp.xyz;
                vec4 rp = wp;
                rp.y = 2.0 * uPlaneY - wp.y;
                vProj = uTexMatrix * rp;
                gl_Position = projectionMatrix * viewMatrix * wp;
            }
        `,
        fragmentShader: `
            uniform sampler2D tReflect;
            uniform float uTime, uBaseRefl, uEdgeFade, uWaveAmp;
            uniform vec2 uDrift;
            uniform vec4 uTanks[6];
            uniform vec3 uFogColor;
            varying vec3 vWorldPos;
            varying vec4 vProj;
            varying vec2 vUv;
            ${WAVE_GLSL}
            void main() {
                vec3 wp = vWorldPos;
                // --- Волны: шумовая модель (fbm + доменный варп + градиент-база нормали).
                // Никаких чистых синусоид: нет периода — глаз не находит «рисунок». ---
                vec2 fp = wp.xz * 0.5;
                vec2 drift = (uEdgeFade > 1.5) ? vec2(-uTime * 0.9, uTime * 0.1)  // река: поле плывёт вниз по течению (+x)
                                              : vec2(uTime * 0.3, uTime * 0.18);   // лужи: медленный ветровой дрейф
                vec2 warp = vec2(wfbm(fp * 1.35 + 7.7), wfbm(fp * 1.35 - 3.1)) * 1.7;
                vec2 baseP = fp + drift + warp;
                float n0 = wfbm(baseP);
                float ew = 0.4;
                float nxw = wfbm(baseP + vec2(ew, 0.0));
                float nzw = wfbm(baseP + vec2(0.0, ew));
                vec2 grad = vec2(nxw - n0, nzw - n0) / ew;
                float waveN = clamp((n0 - 0.5) * 1.7 + (nxw + nzw - 2.0 * n0) * 0.9, -1.2, 1.2);
                // Второй слой — мелкая ветровая рябь: волна видна на поверхности, а не только дисторсией
                float camD = length(cameraPosition - wp);
                float aliasFade = exp(-camD * 0.05);
                vec2 fp2 = wp.xz * 1.8;
                vec2 drift2 = (uEdgeFade > 1.5) ? vec2(-uTime * 1.4, uTime * 0.35) : vec2(uTime * 0.8, uTime * 0.55);
                vec2 baseP2 = fp2 + drift2 + warp * 0.8;
                float c0 = wfbm(baseP2);
                float e2 = 0.35;
                grad += vec2(wfbm(baseP2 + vec2(e2, 0.0)) - c0, wfbm(baseP2 + vec2(0.0, e2)) - c0) / e2 * 0.55 * aliasFade;
                waveN = clamp(waveN + (c0 - 0.5) * 1.1 * aliasFade, -1.3, 1.3);
                float swellN = clamp(waterHeight(wp.xz, uTime) / max(uWaveAmp, 0.001), -1.4, 1.4);
                waveN = clamp(swellN * 0.85 + waveN * 0.35, -1.4, 1.4); // затенение по гребням ТОЙ Ж волны, что и геометрия — без интерференции полос
                // Дождевая рябь: кольца ячеек, разбитые шумом по фазе и амплитуде (не ровная сетка)
                vec2 cell = fract(wp.xz * 1.35 + vec2(uTime * 0.18, uTime * 0.13)) - 0.5;
                float ring = sin(length(cell) * 26.0 - uTime * 9.0 + n0 * 7.0) * 0.5 + 0.5;
                float ringAmp = 0.35 + 0.65 * wnoise(wp.xz * 0.7 + vec2(uTime * 0.05, -uTime * 0.04));
                vec4 proj = vProj;
                proj.xy += clamp(grad * 0.017 + vec2(ring - 0.5) * 0.006 * ringAmp, vec2(-0.03), vec2(0.03)) * proj.w; // сдвиг ограничен в UV: на дальней воде сэмплы не прыгают по текстуре (полосы)
                // Танки в воде: кольца и пена, разорванные шумом (фаза/амплитуда зависят от направления) — не идеальные окружности
                float foam = 0.0;
                for (int i = 0; i < 6; i++) {
                    vec4 tk = uTanks[i];
                    if (tk.z < 0.01) continue;
                    vec2 dv = wp.xz - tk.xy;
                    float td = length(dv);
                    vec2 dirv = dv / max(td, 0.05);
                    float angN = wnoise(dirv * 2.3 + vec2(td * 0.25 - uTime * 0.55, uTime * 0.45));
                    vec2 fwd = vec2(sin(tk.w), cos(tk.w));
                    vec2 rgt = vec2(fwd.y, -fwd.x);
                    float lx = dot(dv, fwd); // вдоль корпуса: + нос
                    float lz = dot(dv, rgt); // поперёк
                    // Кольца давления от корпуса (источник движется — за кормой тянутся)
                    float tw = sin(td * 6.5 - uTime * 7.0 + (angN - 0.5) * 5.0) * exp(-td * 0.3) * tk.z * (0.3 + 0.7 * angN);
                    proj.xy += vec2(tw * 0.011) * proj.w;
                    // V-волна за кормой: рукава под углом расходятся назад, волны бегут по ним от танка
                    float wakeArm = abs(lz) - max(-lx, 0.0) * 0.36;
                    float behindF = (1.0 - smoothstep(-0.8, 0.8, lx)) * exp(-max(-lx - 1.0, 0.0) * 0.16);
                    float armWave = sin(wakeArm * 6.0 - uTime * 6.5 + (angN - 0.5) * 3.0) * 0.5 + 0.5;
                    float wakeBand = behindF * (1.0 - smoothstep(0.2, 1.6, abs(wakeArm))) * tk.z;
                    proj.xy += vec2(armWave - 0.5) * wakeBand * 0.016 * proj.w;
                    foam += wakeBand * armWave * (0.2 + 0.3 * angN);
                    // Носовая волна: гребень у форштевня
                    float bowF = smoothstep(1.2, 2.6, lx) * (1.0 - smoothstep(2.6, 3.8, lx)) * (1.0 - smoothstep(1.2, 2.4, abs(lz)));
                    foam += bowF * tk.z * (0.3 + 0.4 * angN) * (0.7 + 0.3 * sin(uTime * 7.0 + td * 3.0));
                    proj.xy += vec2(bowF * tk.z * 0.007) * proj.w;
                    // Лёгкая пена у бортов
                    foam += smoothstep(3.4, 1.7, td) * tk.z * (0.25 + 0.55 * angN) * (0.65 + 0.35 * sin(td * 8.0 - uTime * 8.0 + (angN - 0.5) * 4.0)) * 0.6;
                }
                foam = clamp(foam * 0.5, 0.0, 0.38); // пена у бортов лёгкая, без светящегося гало
                vec2 rawUv = (proj.w > 0.0) ? proj.xy / max(proj.w, 0.0001) : vec2(-1.0);
                vec2 ruv = clamp(rawUv, 0.002, 0.998);
                vec3 refl = texture2D(tReflect, ruv).rgb;
                float rl = dot(refl, vec3(0.299, 0.587, 0.114));
                refl = mix(vec3(rl), refl, 0.62) * vec3(1.03, 0.99, 0.94); // небо в отражении серо-тёплое, цвета избушек/танков читаются
                vec3 V = normalize(cameraPosition - wp);
                // За краями зеркального кадра clamp мажет кромкой (бежевой землёй) — на скользящих углах
                // это и было «пропавшим отражением». Подменяем процедурным небом по отражённому лучу.
                float edgeF = smoothstep(-0.02, 0.10, rawUv.x) * (1.0 - smoothstep(0.90, 1.02, rawUv.x))
                            * smoothstep(-0.02, 0.10, rawUv.y) * (1.0 - smoothstep(0.90, 1.02, rawUv.y));
                if (proj.w <= 0.0) edgeF = 0.0;
                vec3 Rr = normalize(vec3(-V.x, abs(V.y), -V.z));
                vec3 skyFallback = mix(vec3(0.47, 0.53, 0.58), vec3(0.23, 0.29, 0.35), pow(clamp(Rr.y, 0.0, 1.0), 0.55));
                refl = mix(skyFallback, refl, edgeF);
                refl *= clamp(0.84 + waveN * 0.34 + grad.x * 0.30 + grad.y * 0.20, 0.45, 1.55); // блики по склонам волн — контрастнее
                float fres = pow(1.0 - max(V.y, 0.0), 3.0);
                float reflective = clamp(uBaseRefl + (0.95 - uBaseRefl) * fres, 0.0, 0.95);
                vec3 deep = vec3(0.030, 0.034, 0.026);
                float patchN = (wnoise(wp.xz * 0.32 + 4.7) - 0.5) * 2.0; // грязевые пятна тоже шумом, не синусами
                deep *= 0.86 + 0.20 * patchN; // пятна светлее/темнее: поверхность не монотонная (имя не patch: это ключевое слово GLSL ES 3.0)
                deep *= 0.86 + 0.26 * waveN; // рельеф волн виден и там, где отражение слабое
                float alpha = 0.82;
                if (uEdgeFade > 0.5 && uEdgeFade < 1.5) {
                    float d = length(vUv - 0.5) * 2.0 + (wnoise(wp.xz * 0.9 + 3.7) - 0.5) * 0.45; // неровный берег — шумом
                    float ef = smoothstep(1.05, 0.62, d); // широкий мягкий край неровной геометрии лужи
                    alpha *= ef;
                    deep *= mix(0.55, 1.0, ef); // тёмная мокрая кромка
                } else if (uEdgeFade > 1.5) {
                    float ef = smoothstep(0.0, 0.20, vUv.x) * smoothstep(1.0, 0.80, vUv.x); // лента реки: растворяется у берегов
                    alpha *= ef;
                    deep *= mix(0.6, 1.0, ef);
                }
                alpha *= mix(0.72, 1.0, reflective); // сверху вниз лужа прозрачнее: виден мокрый грунт, а не бумага
                vec3 col = mix(deep, refl * 0.95, reflective);
                col = mix(col, vec3(0.72, 0.78, 0.78), foam); // пена у корпуса танка
                float dist = length(cameraPosition - wp);
                float fogF = 1.0 - exp(-0.0042 * 0.0042 * dist * dist);
                col = mix(col, uFogColor, clamp(fogF, 0.0, 1.0));
                gl_FragColor = vec4(col, alpha);
                #include <tonemapping_fragment>
                #include <encodings_fragment>
            }
        `
    });
}

// (Пруд на всю карту из прошлой версии убран по скриншоту пользователя: вода заливала
// всё поле. Остаются только лужи — отражения у них теперь приглушённые, см. шейдер ниже.)

// Лужи: плоские места без склона и выше пруда, тот же материал с мягкой кромкой.
const puddleGroup = new THREE.Group();
scene.add(puddleGroup);
const mPuddle = makeWaterMaterial(0.40, 1);
for (let i = 0; i < 44; i++) {
    let x = 0, z = 0, y = 0, rad = 2, sy = 0.8, ok = false;
    for (let tr = 0; tr < 8 && !ok; tr++) {
        rad = 1.6 + Math.random() * 2.8;
        sy = 0.6 + Math.random() * 0.5;
        x = (Math.random() - 0.5) * (ARENA - 14);
        z = (Math.random() - 0.5) * (ARENA - 14);
        y = getGroundY(x, z);
        ok = y > WATER_Y + 0.06 && Math.abs(z - riverCenterZ(x)) > 10; // лужи — вне русла реки
        if (ok) {
            for (const p of [[x + rad, z], [x - rad, z], [x, z + rad * sy], [x, z - rad * sy]]) {
                const hy = getGroundY(p[0], p[1]);
                if (hy < y - 0.28 || hy < WATER_Y + 0.02) { ok = false; break; }
            }
        }
    }
    const pg = new THREE.PlaneGeometry(rad * 2.1, rad * 2.1, 20, 20);
    pg.rotateX(-Math.PI / 2);
    { // вершины ложатся на рельеф (+0.07), иначе плоская плоскость режется буграми полосами
        const rotY = Math.random() * Math.PI, cosR = Math.cos(rotY), sinR = Math.sin(rotY);
        const pa = pg.attributes.position;
        for (let vi = 0; vi < pa.count; vi++) {
            const lx = pa.getX(vi), lz = pa.getZ(vi) * sy;
            const wx = x + lx * cosR + lz * sinR;
            const wz = z - lx * sinR + lz * cosR;
            pa.setXYZ(vi, wx, getGroundY(wx, wz) + 0.07, wz);
        }
        pa.needsUpdate = true;
    }
    const p = new THREE.Mesh(pg, mPuddle);
    p.renderOrder = 2;
    puddleGroup.add(p);
    puddleData.push({ x, z, y: y + 0.07, r: rad, sx: 1, syz: sy });
}

// Кольца дождя в КАЖДОЙ луже: по 2 кольца на лужицу, расходятся по кругу фазы.
const puddleSplashes = [];
for (const pd of puddleData) {
    for (let i = 0; i < 2; i++) {
        const mat = new THREE.MeshBasicMaterial({ map: splashTex || undefined, color: 0xe4f0f7, transparent: true, opacity: 0, depthWrite: false });
        const mesh = new THREE.Mesh(splashTex ? splashPlaneGeo : splashRingGeo, mat);
        mesh.frustumCulled = false;
        mesh.renderOrder = 3;
        const ang = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random() * 0.55);
        mesh.position.set(pd.x + Math.cos(ang) * rr * pd.r * pd.sx, pd.y + 0.03, pd.z + Math.sin(ang) * rr * pd.r * pd.syz);
        mesh.rotation.y = Math.random() * Math.PI;
        scene.add(mesh);
        puddleSplashes.push({ mesh, size: 0.24 + Math.random() * 0.2, life: Math.random() * 0.9, maxLife: 0.75 + Math.random() * 0.5 });
    }
}

// Речка: лента воды по руслу. Уровень — дно осевой линии + 0.55 м, края уходят под берега.
const riverMesh = (() => {
    const SEG = 300, ACROSS = 18, HW = 7.5;
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= SEG; i++) {
        const x = -90 + 180 * i / SEG;
        const cz = riverCenterZ(x);
        const dz = (riverCenterZ(x + 1) - riverCenterZ(x - 1)) / 2;
        const tl = Math.hypot(1, dz), tx = 1 / tl, tz = dz / tl;
        const nx = -tz, nz = tx;
        const wy = getGroundY(x, cz) + 0.55;
        for (let k = 0; k <= ACROSS; k++) {
            const s = -HW + 2 * HW * k / ACROSS;
            const wx = x + nx * s, wz = cz + nz * s;
            const bedY = getGroundY(wx, wz);
            pos.push(wx, Math.min(wy, bedY + 0.5), wz); // лента обнимает дно: бугры дна не протыкают полоса́ми
            uv.push(k / ACROSS, i / SEG * 24);
        }
        if (i < SEG) {
            const a = i * (ACROSS + 1);
            for (let k = 0; k < ACROSS; k++) idx.push(a + k, a + k + 1, a + ACROSS + 1, a + k + 1, a + ACROSS + 2, a + ACROSS + 1);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, makeWaterMaterial(0.40, 2));
    m.renderOrder = 1;
    m.frustumCulled = false;
    scene.add(m);
    return m;
})();

// Глубина/поверхность воды под точкой: река или лужа (для брызг, следа и колец от танков).
function waterInfoAt(x, z) {
    const rw = riverWaterY(x, z);
    const rd = rw - getGroundY(x, z);
    if (rd > 0.05) return { depth: rd, y: rw };
    for (const pd of puddleData) {
        const ex = (x - pd.x) / (pd.r * pd.sx), ez = (z - pd.z) / (pd.r * pd.syz);
        if (ex * ex + ez * ez < 1) return { depth: 0.18, y: pd.y };
    }
    return { depth: 0, y: 0 };
}
function updateTankWaterUniforms() {
    if (typeof allTanks === 'undefined' || !waterShared.uTanks) return;
    const arr = waterShared.uTanks.value;
    for (let i = 0; i < arr.length; i++) {
        const t = allTanks[i];
        if (t && t.alive && t.pos) {
            const wi = waterInfoAt(t.pos.x, t.pos.z);
            const sp = t.vel ? t.vel.length() : 0;
            arr[i].set(t.pos.x, t.pos.z, wi.depth > 0.05 ? Math.max(0.14, Math.min(1, sp / 7)) : 0, t.yaw || 0); // zw = курс: носу/корме нужна ориентация
        } else arr[i].set(0, 0, 0, 0);
    }
}

function updateWaterReflection() {
    const lvl = (typeof FX !== 'undefined' && FX) ? FX.level : null;
    const interval = isCoarseWeather ? 4 : (lvl === 'performance' ? 3 : 2);
    reflFrame++;
    if (reflFrame % interval !== 0) return;
    { // плавно ведём зеркальную плоскость к высоте воды у игрока и синхронизируем шейдер/клип
        const targetY = Math.max(-2.5, Math.min(2.5, reflectionPlaneYAtFocus()));
        reflPlaneY += (targetY - reflPlaneY) * 0.25;
        if (Math.abs(targetY - reflPlaneY) < 0.01) reflPlaneY = targetY;
        waterShared.uPlaneY.value = reflPlaneY;
        reflClipPlane.constant = -reflPlaneY;
    }
    updateTankWaterUniforms();
    camera.getWorldDirection(_reflDir);
    reflCamera.fov = camera.fov;
    reflCamera.aspect = camera.aspect;
    reflCamera.updateProjectionMatrix();
    reflCamera.position.set(camera.position.x, 2 * reflPlaneY - camera.position.y, camera.position.z);
    _reflTarget.copy(camera.position).addScaledVector(_reflDir, 12);
    _reflTarget.y = 2 * reflPlaneY - _reflTarget.y;
    _reflUp.set(camera.up.x, -camera.up.y, camera.up.z);
    reflCamera.up.copy(_reflUp);
    reflCamera.lookAt(_reflTarget);
    reflCamera.updateMatrixWorld();
    waterShared.uTexMatrix.value.copy(reflBias).multiply(reflCamera.projectionMatrix).multiply(reflCamera.matrixWorldInverse);
    const hidden = [puddleGroup, rainMesh, riverMesh];
    mists.forEach(sp => hidden.push(sp));
    splashes.forEach(s => hidden.push(s.mesh));
    if (typeof puddleSplashes !== 'undefined') puddleSplashes.forEach(s => hidden.push(s.mesh));
    const prevVis = hidden.map(o => o.visible);
    hidden.forEach(o => o.visible = false);
    const prevTone = renderer.toneMapping;
    const prevClip = renderer.clippingPlanes;
    const prevShadow = renderer.shadowMap ? renderer.shadowMap.autoUpdate : null;
    try {
        renderer.toneMapping = THREE.NoToneMapping;
        if ('clippingPlanes' in renderer) renderer.clippingPlanes = [reflClipPlane];
        if (renderer.shadowMap) renderer.shadowMap.autoUpdate = false; // тени прошлого кадра в размытом отражении не видны
        renderer.setRenderTarget(reflectionRT);
        renderer.render(scene, reflCamera);
    } catch (e) { /* отражение опционально */ }
    try { renderer.setRenderTarget(null); } catch (e) {}
    renderer.toneMapping = prevTone;
    if ('clippingPlanes' in renderer) renderer.clippingPlanes = prevClip || [];
    if (renderer.shadowMap && prevShadow !== null) renderer.shadowMap.autoUpdate = prevShadow;
    hidden.forEach((o, i) => { o.visible = prevVis[i]; });
    waterRefl.frames++;
}

// --- ТУМАН сухой дымкой: большие мягкие спрайты у земли ---
const mists = [];
for (let i = 0; i < 12; i++) {
    const mat = new THREE.SpriteMaterial({ map: glowTex, color: 0xc7d3dd, transparent: true, opacity: 0.012 + Math.random() * 0.02, depthWrite: false });
    const sp = new THREE.Sprite(mat);
    const size = 18 + Math.random() * 16;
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
    waterShared.uTime.value += dt;
    updateRain(dt, focus);
    updateWaterReflection();
    updateSplashes(dt);
    updateMist(dt, focus);
    updateLightning(dt);
}
