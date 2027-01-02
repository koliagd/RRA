// Boom Tanks — ядро: рендерер, камера, небо, свет.
// Классические скрипты с общей областью видимости: порядок тегов в boom-tanks.html важен, не переставлять.
const container = document.getElementById('game');
const scene = new THREE.Scene();

const FOV_NORM = 52, FOV_ZOOM = 24;
let sniper = false;
const camera = new THREE.PerspectiveCamera(FOV_NORM, container.clientWidth / container.clientHeight, 0.4, 480);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(container.clientWidth, container.clientHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputEncoding = THREE.sRGBEncoding;
// HDR-рендер в целевую текстуру нужен для честного bloom: если устройство
// умеет half-float буферы — сцена пишется без тона-маппинга, а ACES
// применяется уже в финальном композите после bloom/motion blur.
// Иначе — запасной LDR-путь со встроенным ACES Three.js.
const glCtx = renderer.getContext();
let HDR_OK = false;
try {
    const isWebGL2 = typeof WebGL2RenderingContext !== 'undefined' && glCtx instanceof WebGL2RenderingContext;
    HDR_OK = isWebGL2
        ? !!(glCtx.getExtension('EXT_color_buffer_float') || glCtx.getExtension('EXT_color_buffer_half_float'))
        : !!(glCtx.getExtension('OES_texture_half_float') && glCtx.getExtension('OES_texture_half_float_linear'));
} catch (e) { HDR_OK = false; }
renderer.toneMapping = HDR_OK ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
container.appendChild(renderer.domElement);

// --- ФИЗИЧЕСКОЕ АТМОСФЕРНОЕ РАССЕЯНИЕ (RAYLEIGH + MIE SCATTERING SHADER) ---
const sunDir = new THREE.Vector3(72, 13, 40).normalize(); // вечер: солнце низко к горизонту
const skyUniforms = {
    uSunDir: { value: sunDir.clone() },
    uRayleighCoeff: { value: new THREE.Vector3(0.17, 0.14, 0.27) }, // вечер: сумеречное небо, тёплый горизонт
    uMieCoeff: { value: 0.09 }, // вечерняя дымка: широкое тёплое гало низкого солнца
    uMieG: { value: 0.85 },
    uSunIntensity: { value: 16.0 },
    uHorizonColor: { value: new THREE.Color(0x9a7f66) },
    uGroundColor: { value: new THREE.Color(0x3f4438) }, // мокрая земля в сумерках
    uTime: { value: 0 } // v96: дрейф облаков
};

const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: skyUniforms,
    vertexShader: `
        varying vec3 vWorldDir;
        void main() {
            vWorldDir = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
    `,
    fragmentShader: `
        uniform vec3 uSunDir;
        uniform vec3 uRayleighCoeff;
        uniform float uMieCoeff;
        uniform float uMieG;
        uniform float uSunIntensity;
        uniform vec3 uHorizonColor;
        uniform vec3 uGroundColor;
        uniform float uTime;
        varying vec3 vWorldDir;

        float skyHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
        float skyNoise(vec2 p){
            vec2 i = floor(p), f = fract(p);
            vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(mix(skyHash(i), skyHash(i + vec2(1.0, 0.0)), u.x),
                       mix(skyHash(i + vec2(0.0, 1.0)), skyHash(i + vec2(1.0, 1.0)), u.x), u.y);
        }
        float skyFbm(vec2 p){
            float v = 0.0, amp = 0.55;
            for (int i = 0; i < 4; i++) { v += (skyNoise(p) * 2.0 - 1.0) * amp; p = vec2(p.x * 0.8 - p.y * 0.6, p.x * 0.6 + p.y * 0.8) * 2.05; amp *= 0.5; }
            return v;
        }

        void main() {
            vec3 dir = normalize(vWorldDir);
            float cosTheta = dot(dir, normalize(uSunDir));
            float y = dir.y;

            float zenith = max(y, 0.0);
            float opticalDepth = 1.0 / (zenith + 0.14);

            float rayleighPhase = 0.75 * (1.0 + cosTheta * cosTheta);

            float g = uMieG;
            float g2 = g * g;
            float miePhase = (1.0 - g2) / (4.0 * 3.14159265 * pow(max(0.001, 1.0 + g2 - 2.0 * g * cosTheta), 1.5));

            vec3 extinction = exp(-uRayleighCoeff * opticalDepth * 0.68);
            vec3 rayleigh = uRayleighCoeff * rayleighPhase * (1.0 - extinction) * 2.15;
            vec3 mie = vec3(1.0, 0.94, 0.84) * uMieCoeff * miePhase * opticalDepth * 0.55;

            float sunDisk = smoothstep(0.9991, 0.9997, cosTheta) * 24.0;
            float sunGlow = pow(max(0.0, cosTheta), 16.0) * 0.55;

            vec3 skyCol = (rayleigh + mie + vec3(1.0, 0.92, 0.78) * (sunDisk + sunGlow)) * (uSunIntensity * 0.11);

            { // v96: процедурные облака на плоскости неба + слоистая дымка у горизонта
                vec2 cuv = dir.xz / max(dir.y + 0.18, 0.05) * 1.35 + vec2(uTime * 0.006, uTime * 0.0015);
                float dens = skyFbm(cuv * 1.7) * 0.5 + 0.5;
                float cloudCover = smoothstep(0.56, 0.74, dens);
                float cloudFade = smoothstep(0.01, 0.1, y) * (1.0 - smoothstep(0.4, 0.75, y) * 0.3);
                float sunLit = pow(max(dot(dir, normalize(uSunDir)), 0.0), 3.0);
                vec3 cloudCol = mix(vec3(0.29, 0.27, 0.38), vec3(1.08, 0.8, 0.6), clamp(sunLit * 0.85 + 0.12, 0.0, 1.0)); // v98: теневые облака глубже — небо не молочное
                cloudCol += vec3(1.0, 0.75, 0.45) * cloudCover * (1.0 - cloudCover) * 4.0 * sunLit * 0.35;
                skyCol = mix(skyCol, cloudCol, cloudCover * cloudFade * 0.8);
                float hazN = skyFbm(vec2((dir.x + dir.z) * 2.6 + uTime * 0.01, y * 26.0)) * 0.5 + 0.5;
                float hazeAmt = exp(-abs(y) * 15.0) * (0.45 + 0.55 * hazN);
                skyCol = mix(skyCol, uHorizonColor * (0.92 + 0.3 * max(cosTheta, 0.0)), hazeAmt * 0.4);
            }
            float horizonMix = exp(-abs(y) * 9.5);
            skyCol = mix(skyCol, uHorizonColor * (1.0 + max(0.0, cosTheta) * 0.22), horizonMix * 0.82); // v95: горизонт сильнее уходит в цвет дымки
            if (y < 0.0) {
                skyCol = mix(uHorizonColor, uGroundColor, smoothstep(0.0, -0.25, y));
            }

            skyCol = skyCol / (1.0 + skyCol * 0.35);
            gl_FragColor = vec4(skyCol, 1.0);
        }
    `
});

const skyDome = new THREE.Mesh(new THREE.SphereGeometry(420, 48, 32), skyMat);
scene.add(skyDome);

// Процедурная Equirectangular-текстура неба для PBR-отражений
const envCanvas = document.createElement('canvas');
envCanvas.width = 512; envCanvas.height = 256; // v95: глаже PMREM-размытие
const eCtx = envCanvas.getContext('2d');
const eGrad = eCtx.createLinearGradient(0, 0, 0, 256); // v95: окружение под закат (было дневное синее) — отражения PBR в тон сцены
eGrad.addColorStop(0.0, '#4b5b8f');
eGrad.addColorStop(0.42, '#9a7f7d');
eGrad.addColorStop(0.5, '#e9b183');
eGrad.addColorStop(0.54, '#7a6a52');
eGrad.addColorStop(1.0, '#3d4433');
eCtx.fillStyle = eGrad;
eCtx.fillRect(0, 0, 512, 256);
const sunGlowWide = eCtx.createRadialGradient(296, 96, 8, 296, 96, 170);
sunGlowWide.addColorStop(0, 'rgba(255, 190, 120, 0.5)');
sunGlowWide.addColorStop(1, 'rgba(255, 190, 120, 0)');
eCtx.fillStyle = sunGlowWide;
eCtx.fillRect(0, 0, 512, 256);
const sunGrad = eCtx.createRadialGradient(296, 96, 2, 296, 96, 72);
sunGrad.addColorStop(0, 'rgba(255, 240, 205, 1)');
sunGrad.addColorStop(0.35, 'rgba(255, 205, 140, 0.55)');
sunGrad.addColorStop(1, 'rgba(255, 190, 120, 0)');
eCtx.fillStyle = sunGrad;
eCtx.fillRect(0, 0, 512, 256);

const envTex = new THREE.CanvasTexture(envCanvas);
envTex.mapping = THREE.EquirectangularReflectionMapping;
envTex.encoding = THREE.sRGBEncoding;
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromEquirectangular(envTex).texture;
envTex.dispose();

scene.fog = new THREE.FogExp2(0x8a7a66, 0.0045); // v95: вечерняя тёплая дымка чуть плотнее (горизонт мягче)

// --- ИНЪЕКЦИЯ АТМОСФЕРНОГО РАССЕЯНИЯ ВДАЛИ (AERIAL PERSPECTIVE) ---
function applyAerialPerspective(mat) {
    mat.onBeforeCompile = shader => {
        shader.uniforms.uSunDir = skyUniforms.uSunDir;
        shader.uniforms.uAerialFogColor = { value: new THREE.Color(0x8a7a66) };
        shader.uniforms.uAerialDensity = { value: 0.0045 }; // v95: в тон туману сцены
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vAerialWorldPos;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAerialWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <fog_pars_fragment>', 'uniform vec3 uSunDir;\nuniform vec3 uAerialFogColor;\nuniform float uAerialDensity;\nvarying vec3 vAerialWorldPos;')
            .replace('#include <fog_fragment>', `
                vec3 aerialVec = vAerialWorldPos - cameraPosition;
                float aerialDist = length(aerialVec);
                vec3 worldViewDir = aerialVec / max(aerialDist, 0.0001);
                float sunScatter = pow(max(0.0, dot(worldViewDir, normalize(uSunDir))), 6.0);
                vec3 scatterColor = mix(uAerialFogColor, vec3(1.0, 0.94, 0.82), sunScatter * 0.42);
                float fogFactorA = 1.0 - exp(-uAerialDensity * uAerialDensity * aerialDist * aerialDist);
                gl_FragColor.rgb = mix(gl_FragColor.rgb, scatterColor, clamp(fogFactorA, 0.0, 1.0));
            `);
    };
}

const hemiLight = new THREE.HemisphereLight(0x8a93b8, 0x4a4238, 0.55); // вечер: сумеречное небо, тёплая земля
scene.add(hemiLight);

const ambLight = new THREE.AmbientLight(0xc4cfc8, 0.20); // v98: голубой вуали меньше — зелень не умывается в оливку
scene.add(ambLight);

const dirLight = new THREE.DirectionalLight(0xffc07f, 1.15); // v100: солнце чуть менее оранжевое — зелень не уходит в жёлтое
dirLight.position.copy(sunDir).multiplyScalar(115);
dirLight.castShadow = true;
dirLight.shadow.mapSize.set((window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ? 2048 : 4096, (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ? 2048 : 4096); // v90: десктоп-тени 4096 — резче длинные закатные тени; мобильные 2048
// Теневая камера уже не растянута на всю арену (210 м), а следует за игроком
// (см. updateShadowFollow): 4096px на десктопе дают ~3 см/тексель у места боя
// вместо ~10 см — тени заметно резче, без роста стоимости.
Object.assign(dirLight.shadow.camera, { near: 10, far: 280, left: -62, right: 62, top: 62, bottom: -62 });
dirLight.shadow.bias = -0.0002;
dirLight.shadow.normalBias = 0.03; // без normalBias — acne на наклонных поверхностях, с ним тени чистые
scene.add(dirLight);
scene.add(dirLight.target);
const _shadowSnap = new THREE.Vector2(1e9, 1e9);
function updateShadowFollow(cx, cz) {
    // Снап к сетке 0.5 м: тень не «ползёт» каждый кадр при микродвижениях.
    const sx = Math.round(cx * 2) / 2, sz = Math.round(cz * 2) / 2;
    if (sx === _shadowSnap.x && sz === _shadowSnap.y) return;
    _shadowSnap.set(sx, sz);
    dirLight.target.position.set(sx, 0, sz);
    dirLight.position.set(sx + sunDir.x * 115, sunDir.y * 115, sz + sunDir.z * 115);
    dirLight.target.updateMatrixWorld();
}
