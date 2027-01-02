// Boom Tanks — постобработка: bloom + motion blur, пресеты качества.
// Классические скрипты с общей областью видимости: порядок тегов в boom-tanks.html важен, не переставлять.
// --- ПОСТОБРАБОТКА: BLOOM + MOTION BLUR (HDR-пайплайн) ---
// Сцена рендерится в текстуру (две пинг-понг, с depth-текстурой для motion blur),
// затем: многоуровневый гауссов bloom (bright-pass -> downsample -> blur H/V)
// и финальный композит: motion blur по перепараметризации через глубину и
// предыдущую VP-матрицу камеры, + bloom, ACES-тонемаппинг (в HDR-пути),
// лёгкая цветокоррекция и виньетка. Собственный композит вместо EffectComposer:
// в vendor лежит только ядро three r128, примеров с композером в репозитории нет.
const QUALITY_ORDER = ['ultra', 'high', 'balanced', 'performance'];
const QUALITY_RU = { ultra: 'Ультра', high: 'Высокое', balanced: 'Сбаланс.', performance: 'Быстро' };
function qualitySpec(name) {
    return {
        ultra:       { pr: 2,    ss: 1.3,  levels: 4, strength: 0.26, taps: 12, motion: 1.0 }, // v100: bloom тише (был 0.32)
        high:        { pr: 1.5,  ss: 1.15, levels: 3, strength: 0.23, taps: 10, motion: 0.9 },
        balanced:    { pr: 1.25, ss: 1.0,  levels: 3, strength: 0.20, taps: 8,  motion: 0.8 },
        performance: { pr: 1,    ss: 0.85, levels: 2, strength: 0.18, taps: 6,  motion: 0.6 }
    }[name] || { pr: 1.25, ss: 1.0, levels: 3, strength: 0.45, taps: 8, motion: 0.8 };
}
const FX = { bloom: true, motion: true, quality: 'auto', level: null };
const isCoarsePointer = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
function autoStartLevel() { return isCoarsePointer ? 'balanced' : 'high'; }

const FS_VERT = `
    varying vec2 vUv;
    void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
    }
`;
const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const fsScene = new THREE.Scene();
const fsQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
fsQuad.frustumCulled = false;
fsScene.add(fsQuad);
function drawQuad(mat, target) {
    fsQuad.material = mat;
    renderer.setRenderTarget(target);
    renderer.render(fsScene, fsCam);
}
function fsMaterial(uniforms, fragmentShader) {
    return new THREE.ShaderMaterial({ uniforms, vertexShader: FS_VERT, fragmentShader, depthTest: false, depthWrite: false });
}

const brightMat = fsMaterial({
    tInput: { value: null },
    uThreshold: { value: HDR_OK ? 2.0 : 1.0 }, // v103: порог ещё выше — светятся только огонь, выстрелы и солнце
    uKnee: { value: HDR_OK ? 0.25 : 0.22 } // v103: переход уже — полублики не подсвечиваются
}, `
    uniform sampler2D tInput;
    uniform float uThreshold;
    uniform float uKnee;
    varying vec2 vUv;
    void main() {
        vec3 col = texture2D(tInput, vUv).rgb;
        float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
        float t = clamp((l - uThreshold + uKnee) / (2.0 * uKnee), 0.0, 1.0);
        t = t * t * (3.0 - 2.0 * t);
        gl_FragColor = vec4(col * t, 1.0);
    }
`);

const blurMat = fsMaterial({
    tInput: { value: null },
    uDir: { value: new THREE.Vector2(1, 0) },
    uTexel: { value: new THREE.Vector2(1, 1) }
}, `
    uniform sampler2D tInput;
    uniform vec2 uDir;
    uniform vec2 uTexel;
    varying vec2 vUv;
    void main() {
        vec3 c = texture2D(tInput, vUv).rgb * 0.227027;
        vec2 o1 = uDir * uTexel * 1.0, o2 = uDir * uTexel * 2.0;
        vec2 o3 = uDir * uTexel * 3.0, o4 = uDir * uTexel * 4.0;
        c += (texture2D(tInput, vUv + o1).rgb + texture2D(tInput, vUv - o1).rgb) * 0.1945946;
        c += (texture2D(tInput, vUv + o2).rgb + texture2D(tInput, vUv - o2).rgb) * 0.1216216;
        c += (texture2D(tInput, vUv + o3).rgb + texture2D(tInput, vUv - o3).rgb) * 0.0540541;
        c += (texture2D(tInput, vUv + o4).rgb + texture2D(tInput, vUv - o4).rgb) * 0.0162162;
        gl_FragColor = vec4(c, 1.0);
    }
`);

const downMat = fsMaterial({
    tInput: { value: null },
    uTexel: { value: new THREE.Vector2(1, 1) }
}, `
    uniform sampler2D tInput;
    uniform vec2 uTexel;
    varying vec2 vUv;
    void main() {
        vec2 o = uTexel * 0.5;
        vec3 c = texture2D(tInput, vUv + vec2(-o.x, -o.y)).rgb
               + texture2D(tInput, vUv + vec2( o.x, -o.y)).rgb
               + texture2D(tInput, vUv + vec2(-o.x,  o.y)).rgb
               + texture2D(tInput, vUv + vec2( o.x,  o.y)).rgb;
        gl_FragColor = vec4(c * 0.25, 1.0);
    }
`);

const dummyTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat);
dummyTex.needsUpdate = true;

const finalMat = fsMaterial({
    tScene: { value: null },
    tPrev: { value: null },
    tDepth: { value: null },
    tBloom0: { value: dummyTex },
    tBloom1: { value: dummyTex },
    tBloom2: { value: dummyTex },
    tBloom3: { value: dummyTex },
    uPrevVP: { value: new THREE.Matrix4() },
    uInvProj: { value: new THREE.Matrix4() },
    uInvView: { value: new THREE.Matrix4() },
    uResolution: { value: new THREE.Vector2(2, 2) },
    uBloomStrength: { value: 0.28 }, // v95
    uMotionStrength: { value: 0.9 },
    uTaps: { value: 10 },
    uHDR: { value: HDR_OK ? 1 : 0 },
    uExposure: { value: HDR_OK ? 0.95 : 0.95 },
    uHasPrev: { value: 0 }
}, `
    uniform sampler2D tScene;
    uniform sampler2D tPrev;
    uniform sampler2D tDepth;
    uniform sampler2D tBloom0;
    uniform sampler2D tBloom1;
    uniform sampler2D tBloom2;
    uniform sampler2D tBloom3;
    uniform mat4 uPrevVP;
    uniform mat4 uInvProj;
    uniform mat4 uInvView;
    uniform vec2 uResolution;
    uniform float uBloomStrength;
    uniform float uMotionStrength;
    uniform float uTaps;
    uniform float uHDR;
    uniform float uExposure;
    uniform float uHasPrev;
    varying vec2 vUv;

    vec3 aces(vec3 x) {
        return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }
    vec3 toDisplay(vec3 c) {
        if (uHDR > 0.5) c = aces(c * uExposure);
        else c = c * uExposure;
        return pow(clamp(c, 0.0, 1.0), vec3(0.4545));
    }

    void main() {
        vec3 cur = texture2D(tScene, vUv).rgb;
        vec3 col = cur;

        // Motion blur: реконструкция мировой точки по глубине -> проекция
        // предыдущей VP-матрицей -> экранная скорость пикселя за кадр.
        // Цвет набирается сэмплами вдоль вектора скорости (текущий кадр)
        // + один перепроецированный сэмпл из прошлого кадра (шлейф объектов).
        if (uHasPrev > 0.5 && uMotionStrength > 0.003) {
            float depth = texture2D(tDepth, vUv).x;
            vec3 ndc = vec3(vUv * 2.0 - 1.0, depth * 2.0 - 1.0);
            vec4 viewPos4 = uInvProj * vec4(ndc, 1.0);
            vec3 viewPos = viewPos4.xyz / max(viewPos4.w, 1e-5);
            vec4 worldPos = uInvView * vec4(viewPos, 1.0);
            vec4 prevClip = uPrevVP * worldPos;
            if (prevClip.w > 0.0) {
                vec2 prevUv = (prevClip.xy / prevClip.w) * 0.5 + 0.5;
                if (all(greaterThan(prevUv, vec2(-0.25))) && all(lessThan(prevUv, vec2(1.25)))) {
                    vec2 vel = vUv - prevUv;
                    float velPx = length(vel * uResolution);
                    float wgt = clamp(velPx / 24.0, 0.0, 1.0) * uMotionStrength * 0.65;
                    if (wgt > 0.003) {
                        vec3 acc = vec3(0.0);
                        float wsum = 0.0;
                        for (int i = 0; i < 12; i++) {
                            float fi = float(i);
                            float tw = step(fi, uTaps - 1.0);
                            float tt = fi / 11.0;
                            vec2 suv = clamp(vUv - vel * tt, vec2(0.001), vec2(0.999));
                            acc += texture2D(tScene, suv).rgb * tw;
                            wsum += tw;
                        }
                        acc /= max(wsum, 1.0);
                        vec3 hist = texture2D(tPrev, clamp(prevUv, vec2(0.001), vec2(0.999))).rgb;
                        acc = mix(acc, hist, 0.35);
                        col = mix(cur, acc, wgt);
                    }
                }
            }
        }

        if (uBloomStrength > 0.001) {
            vec3 bloom = texture2D(tBloom0, vUv).rgb * 1.0
                       + texture2D(tBloom1, vUv).rgb * 0.65
                       + texture2D(tBloom2, vUv).rgb * 0.4
                       + texture2D(tBloom3, vUv).rgb * 0.22;
            col += bloom * uBloomStrength;
        }

        float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(vec3(luma), col, 1.07);
        col = toDisplay(col);
        // Цветокоррекция дождливого дня: холодные синеватые тени, тёплые света, мягкий контраст
        float lum2 = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col *= mix(vec3(0.93, 1.0, 1.1), vec3(1.04, 1.0, 0.95), smoothstep(0.08, 0.92, lum2)); // v100: верхняя часть кадра теплее лишь слегка — меньше жёлтого налёта на траве
        col = mix(col, smoothstep(vec3(0.0), vec3(1.0), col), 0.28);
        col = clamp(col, 0.0, 1.0);
        float d = length(vUv - 0.5);
        col *= 1.0 - 0.3 * smoothstep(0.45, 0.95, d);
        gl_FragColor = vec4(col, 1.0);
    }
`);

const rtType = HDR_OK ? THREE.HalfFloatType : THREE.UnsignedByteType;
const fxaaMat = fsMaterial({
    tInput: { value: null },
    uTexel: { value: new THREE.Vector2(1 / 1280, 1 / 720) }
}, `
    uniform sampler2D tInput;
    uniform vec2 uTexel;
    varying vec2 vUv;
    float lumOf(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
    void main() {
        vec3 cM = texture2D(tInput, vUv).rgb;
        float lM = lumOf(cM);
        float lN = lumOf(texture2D(tInput, vUv + vec2(0.0, uTexel.y)).rgb);
        float lS = lumOf(texture2D(tInput, vUv - vec2(0.0, uTexel.y)).rgb);
        float lE = lumOf(texture2D(tInput, vUv + vec2(uTexel.x, 0.0)).rgb);
        float lW = lumOf(texture2D(tInput, vUv - vec2(uTexel.x, 0.0)).rgb);
        float lumaMin = min(lM, min(min(lN, lS), min(lE, lW)));
        float lumaMax = max(lM, max(max(lN, lS), max(lE, lW)));
        float range = lumaMax - lumaMin;
        if (range < max(0.065, lumaMin * 0.25)) { gl_FragColor = vec4(cM, 1.0); return; }
        vec2 grad = vec2(lE - lW, lN - lS);
        vec2 edgeDir = vec2(-grad.y, grad.x);
        float gl2 = dot(edgeDir, edgeDir);
        vec2 stepUv = (gl2 > 0.00001) ? (edgeDir * inversesqrt(gl2) * uTexel * 1.5) : vec2(0.0);
        vec3 cA = texture2D(tInput, vUv + stepUv).rgb;
        vec3 cB = texture2D(tInput, vUv - stepUv).rgb;
        float blend = clamp(range * 1.6 - 0.10, 0.0, 0.42);
        vec3 col = mix(cM, (cA + cB) * 0.5, blend);
        gl_FragColor = vec4(col, 1.0);
    }
`);

function makeRT(w, h, withDepth) {
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
    const opts = {
        minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
        wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping,
        format: THREE.RGBAFormat, type: rtType,
        depthBuffer: !!withDepth, stencilBuffer: false
    };
    if (withDepth) opts.depthTexture = new THREE.DepthTexture(w, h);
    return new THREE.WebGLRenderTarget(w, h, opts);
}

let sceneRTs = [], bloomRTs = [], aaRT = null;
let frameIdx = 0, hasPrev = false, lastFps = 0;
const prevVP = new THREE.Matrix4();
const prevCamPos = new THREE.Vector3();
let prevFov = 0;
const _vpTmp = new THREE.Matrix4();
const _dbVec = new THREE.Vector2();

function buildRenderTargets() {
    sceneRTs.forEach(rt => rt.dispose());
    bloomRTs.forEach(l => { l.a.dispose(); l.b.dispose(); });
    if (aaRT) aaRT.dispose();
    const spec = qualitySpec(FX.level);
    renderer.getDrawingBufferSize(_dbVec);
    const w = Math.max(2, _dbVec.x * spec.ss), h = Math.max(2, _dbVec.y * spec.ss);
    sceneRTs = [makeRT(w, h, true), makeRT(w, h, true)];
    aaRT = makeRT(w, h, false); // промежуточная мишень финального композита для FXAA
    bloomRTs = [];
    let bw = w / 2, bh = h / 2;
    for (let i = 0; i < 4; i++) {
        bloomRTs.push({ a: makeRT(bw, bh, false), b: makeRT(bw, bh, false), w: Math.max(2, Math.round(bw)), h: Math.max(2, Math.round(bh)) });
        bw = Math.max(2, bw / 2); bh = Math.max(2, bh / 2);
    }
    finalMat.uniforms.uResolution.value.set(sceneRTs[0].width, sceneRTs[0].height);
    hasPrev = false;
    updateFxInfo();
}

function blurPass(inputTexture, level) {
    blurMat.uniforms.uTexel.value.set(1 / level.w, 1 / level.h);
    blurMat.uniforms.uDir.value.set(1, 0);
    blurMat.uniforms.tInput.value = inputTexture;
    drawQuad(blurMat, level.b);
    blurMat.uniforms.uDir.value.set(0, 1);
    blurMat.uniforms.tInput.value = level.b.texture;
    drawQuad(blurMat, level.a);
}

function updateFxInfo() {
    const el = document.getElementById('fx-info');
    if (!el) return;
    el.textContent = (HDR_OK ? 'HDR · ACES' : 'LDR · ACES') + ' · ' + (QUALITY_RU[FX.level] || '')
        + (FX.quality === 'auto' ? ' (авто)' : '')
        + (lastFps ? ' · ' + Math.round(lastFps) + ' FPS' : '')
        + ' · bloom ' + (FX.bloom ? 'вкл' : 'выкл') + ' · motion ' + (FX.motion ? 'вкл' : 'выкл');
}

function applyQuality(level) {
    FX.level = level;
    const spec = qualitySpec(level);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, spec.pr));
    renderer.setSize(container.clientWidth, container.clientHeight);
    // Размер shadow-карты под пресет: на «Быстро» тени в 1024px.
    const shadowRes = level === 'performance' ? 1024 : 2048;
    if (dirLight.shadow.mapSize.x !== shadowRes) {
        dirLight.shadow.mapSize.set(shadowRes, shadowRes);
        if (dirLight.shadow.map) { dirLight.shadow.map.dispose(); dirLight.shadow.map = null; }
    }
    buildRenderTargets();
}

let fpsFrames = 0, fpsLastT = 0;
function fpsMonitor() {
    const now = performance.now();
    if (!fpsLastT) fpsLastT = now;
    fpsFrames++;
    if (now - fpsLastT >= 2500) {
        lastFps = fpsFrames * 1000 / (now - fpsLastT);
        fpsFrames = 0; fpsLastT = now;
        if (FX.quality === 'auto' && lastFps < 42) {
            const idx = QUALITY_ORDER.indexOf(FX.level);
            if (idx >= 0 && idx < QUALITY_ORDER.length - 1) applyQuality(QUALITY_ORDER[idx + 1]);
        }
        updateFxInfo();
    }
}

function renderBoomFrame() {
    const spec = qualitySpec(FX.level);
    const curIdx = frameIdx % 2, prevIdx = 1 - curIdx;
    frameIdx++;
    const curRT = sceneRTs[curIdx], prevRT = sceneRTs[prevIdx];

    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    _vpTmp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);

    let validPrev = hasPrev;
    if (validPrev && (camera.position.distanceTo(prevCamPos) > 8 || Math.abs(camera.fov - prevFov) > 3)) validPrev = false;

    renderer.setRenderTarget(curRT);
    renderer.render(scene, camera);

    if (FX.bloom) {
        const useLevels = Math.min(spec.levels, bloomRTs.length);
        brightMat.uniforms.tInput.value = curRT.texture;
        drawQuad(brightMat, bloomRTs[0].a);
        blurPass(bloomRTs[0].a.texture, bloomRTs[0]);
        for (let i = 1; i < useLevels; i++) {
            downMat.uniforms.tInput.value = bloomRTs[i - 1].a.texture;
            downMat.uniforms.uTexel.value.set(1 / bloomRTs[i - 1].w, 1 / bloomRTs[i - 1].h);
            drawQuad(downMat, bloomRTs[i].a);
            blurPass(bloomRTs[i].a.texture, bloomRTs[i]);
        }
    }

    const U = finalMat.uniforms;
    U.tScene.value = curRT.texture;
    U.tPrev.value = prevRT.texture;
    U.tDepth.value = curRT.depthTexture;
    for (let i = 0; i < 4; i++) U['tBloom' + i].value = (FX.bloom && i < spec.levels) ? bloomRTs[i].a.texture : dummyTex;
    U.uPrevVP.value.copy(prevVP);
    U.uInvProj.value.copy(camera.projectionMatrixInverse);
    U.uInvView.value.copy(camera.matrixWorld);
    U.uBloomStrength.value = FX.bloom ? spec.strength : 0;
    U.uMotionStrength.value = (FX.motion && validPrev) ? spec.motion : 0;
    U.uTaps.value = spec.taps;
    U.uHasPrev.value = validPrev ? 1 : 0;
    drawQuad(finalMat, aaRT);
    fxaaMat.uniforms.tInput.value = aaRT.texture;
    fxaaMat.uniforms.uTexel.value.set(1 / aaRT.width, 1 / aaRT.height);
    drawQuad(fxaaMat, null); // FXAA — уже по тонированной картинке, как принято

    prevVP.copy(_vpTmp);
    prevCamPos.copy(camera.position);
    prevFov = camera.fov;
    hasPrev = true;
    fpsMonitor();
}

document.getElementById('fx-bloom').addEventListener('change', e => { FX.bloom = e.target.checked; updateFxInfo(); });
document.getElementById('fx-motion').addEventListener('change', e => { FX.motion = e.target.checked; updateFxInfo(); });
document.getElementById('fx-quality').addEventListener('change', e => {
    FX.quality = e.target.value;
    applyQuality(FX.quality === 'auto' ? autoStartLevel() : FX.quality);
});
FX.level = autoStartLevel();
applyQuality(FX.level);
