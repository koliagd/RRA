// Boom Tanks — рельеф, земля, избушки, трамплины, блоки.
// Классические скрипты с общей областью видимости: порядок тегов в boom-tanks.html важен, не переставлять.
const colliders = [], obstacles = [], ramps = [];
const ARENA = 180;

// --- ЕСТЕСТВЕННЫЙ МНОГОСЛОЙНЫЙ РЕЛЬЕФ МЕСТНОСТИ (FBM-ШУМ) ---
function hash2(x, z) {
    const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
    return s - Math.floor(s);
}
function valueNoise(x, z) {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
    const a = hash2(ix, iz), b = hash2(ix + 1, iz);
    const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
    return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}
function fbm(x, z) {
    let val = 0, amp = 0.55, freq = 1.0;
    for (let i = 0; i < 4; i++) {
        val += (valueNoise(x * freq, z * freq) * 2 - 1) * amp;
        const nx = x * 0.8 - z * 0.6, nz = x * 0.6 + z * 0.8;
        x = nx; z = nz;
        freq *= 2.05;
        amp *= 0.48;
    }
    return val;
}

// --- РЕЧКА: извилистое русло через середину поля (ложбина + вода в weather.js) ---
const RIVER_DEPTH = 1.5, RIVER_BED_HALF = 3.5, RIVER_BANK_HALF = 8.5;
function riverCenterZ(x) { return -14 + 6 * Math.sin(x * 0.05) + 3 * Math.sin(x * 0.13 + 1.0); }
function riverProfile(x, z) {
    const d = Math.abs(z - riverCenterZ(x));
    const t = Math.max(0, Math.min(1, (d - RIVER_BED_HALF) / (RIVER_BANK_HALF - RIVER_BED_HALF)));
    const s = t * t * (3 - 2 * t);
    return { d, p: 1 - s };
}
function riverWaterY(x, z) { return getGroundY(x, riverCenterZ(x)) + 0.55; } // глубина брода ~0.55 м: танк не тонет

function getGroundY(x, z) {
    const spawnFade = Math.min(1, Math.max(0, (66 - Math.abs(z)) / 24));
    const macro = fbm(x * 0.022 + 3.1, z * 0.022 - 1.7) * 2.55;
    const detail = fbm(x * 0.075 - 4.2, z * 0.075 + 2.4) * 0.45;
    const gully = -Math.exp(-Math.pow((x * 0.55 + z * 0.83 - 8) / 14, 2)) * 1.15;
    let h = (macro + detail + gully) * spawnFade;
    const rp = riverProfile(x, z);
    if (rp.p > 0) h -= RIVER_DEPTH * rp.p; // русло: в центре поля, избушку в (0,0) не трогает (ось русла там z≈-11)

    for (let r of ramps) {
        const dx = x - r.x, dz = z - r.z, c = Math.cos(-r.rotY), s = Math.sin(-r.rotY);
        const lx = dx * c - dz * s, lz = dx * s + dz * c;
        if (Math.abs(lx) <= r.l / 2 && Math.abs(lz) <= r.w / 2) h = Math.max(h, ((lx + r.l / 2) / r.l) * r.h);
    }
    return h;
}

const hutCoords = [
    [-22, -20, 6.8, 4.6, 5.6, 0.25],
    [24, 20, 6.8, 4.6, 5.6, -0.3],
    [25, -22, 5.8, 4.3, 6.4, 1.35],
    [-25, 22, 5.8, 4.3, 6.4, -1.4],
    [-52, -4, 6.4, 4.8, 8.2, 0.1],
    [52, 4, 6.4, 4.8, 8.2, -0.15],
    [-12, -52, 7.2, 4.5, 5.4, 0.08],
    [14, 52, 7.2, 4.5, 5.4, -0.12],
    [0, 0, 5.6, 4.4, 5.6, 0.78]
];

const groundGeo = new THREE.PlaneGeometry(ARENA, ARENA, 128, 128);
groundGeo.rotateX(-Math.PI / 2);
const posAttr = groundGeo.attributes.position;
const colors = new Float32Array(posAttr.count * 3);
const cGrass = new THREE.Color(0x4f8a3a), cSoil = new THREE.Color(0x77603f), cDryEarth = new THREE.Color(0x8a744e), cDarkMud = new THREE.Color(0x6e563c), tmpC = new THREE.Color(); // v100: зелень чуть холоднее — на закате меньше желтизны

for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i), vz = posAttr.getZ(i);
    const vy = getGroundY(vx, vz);
    posAttr.setY(i, vy);

    const road1 = Math.abs(vx - (Math.sin(vz * 0.042) * 13 + fbm(vx * 0.03, vz * 0.03) * 6));
    const road2 = Math.abs(vz - (Math.cos(vx * 0.038) * 11 + fbm(vx * 0.025 + 2, vz * 0.025) * 5));
    const distToRoad = Math.min(road1, road2 * 1.25);

    let nearHut = 999;
    for (let h of hutCoords) nearHut = Math.min(nearHut, Math.hypot(vx - h[0], vz - h[1]));

    const soilNoise = 0.5 + fbm(vx * 0.045 + 4.1, vz * 0.045 - 2.7) * 0.95;
    const soilMix = Math.max(0, Math.min(1, (soilNoise - 0.55) * 1.9)); // v99: сухая почва — лишь редкие пятна, почти всё поле зелёное

    tmpC.copy(cGrass).lerp(cSoil, soilMix * 0.4); // v99
    if (soilMix > 0.62) tmpC.lerp(cDryEarth, (soilMix - 0.62) * 0.75); // v98: зелень доминирует, сухая земля — лишь редкие пятна
    if (vy < -0.45) tmpC.lerp(cDarkMud, Math.min(0.65, (-0.45 - vy) * 0.55));
    const rpRiver = riverProfile(vx, vz); // v95: трава плавно переходит в грязь у русла и на мокром берегу
    if (rpRiver.p > 0) tmpC.lerp(cDarkMud, rpRiver.p * 0.8);
    const bankWet = Math.max(0, Math.min(1, (13 - rpRiver.d) / 5));
    if (bankWet > 0) tmpC.lerp(cDarkMud, bankWet * 0.35);

    if (nearHut < 10.5) {
        const hBlend = Math.max(0, Math.min(1, (10.5 - nearHut) / 5.5));
        tmpC.lerp(cSoil, hBlend * 0.85);
    }
    if (distToRoad < 6.4) {
        const rBlend = Math.max(0, Math.min(1, (6.4 - distToRoad) / 3.4));
        tmpC.lerp(cDarkMud, rBlend * 0.9);
    }

    colors[i * 3] = tmpC.r; colors[i * 3 + 1] = tmpC.g; colors[i * 3 + 2] = tmpC.b;
}
groundGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
groundGeo.computeVertexNormals();

const groundMat = new THREE.MeshStandardMaterial({
    color: 0xe6ead9, // v98: тинт почти белый холодно-зелёный — бежевый красил поле в песок
    vertexColors: true,
    map: fieldMaps.map,
    bumpMap: fieldMaps.bumpMap,
    bumpScale: 0.04, // v100: bump земли почти выключен — его зерно на закате давало блики-шары «снега» по всему полю
    roughnessMap: fieldMaps.roughnessMap,
    roughness: 1.0, // v99: мокрый блеск грунта убран — зеркало неба на дальней земле вымывало зелень в кремовый и давало блики-снег
    metalnessMap: fieldMaps.metalnessMap,
    metalness: 0.08,
    envMapIntensity: 0.18 // v100: отражения неба на земле ещё тише
});
applyAerialPerspective(groundMat);
const groundMesh = new THREE.Mesh(groundGeo, groundMat);
groundMesh.receiveShadow = true;
scene.add(groundMesh);
colliders.push(groundMesh);

// Деревянный плетень по границе поля
const borderMap = woodMaps.map.clone(); borderMap.repeat.set(28, 1); borderMap.needsUpdate = true; // v98: вдоль длинного забора текстура не растягивалась в полосы
const borderBump = woodMaps.bumpMap.clone(); borderBump.repeat.set(28, 1); borderBump.needsUpdate = true;
const mBorder = new THREE.MeshStandardMaterial({ map: borderMap, bumpMap: borderBump, bumpScale: 0.08, color: 0xa48f76, roughness: 0.9, envMapIntensity: 0.3 }); // v101/v103: забор темнее, bump тише — без искр
applyAerialPerspective(mBorder);
const wt = 2.4, wh = 1.6; // v101: забор ещё ниже — горизонт не режет сплошной полосой
[[0, wh/2-.4, -ARENA/2-wt/2, ARENA+wt*2, wh, wt], [0, wh/2-.4, ARENA/2+wt/2, ARENA+wt*2, wh, wt],
 [-ARENA/2-wt/2, wh/2-.4, 0, wt, wh, ARENA], [ARENA/2+wt/2, wh/2-.4, 0, wt, wh, ARENA]]
.forEach(([x, y, z, w, h, d]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mBorder);
    m.position.set(x, y, z); m.castShadow = m.receiveShadow = true;
    scene.add(m); colliders.push(m);
});

{ // v101: столбы частокола по периметру внутри стены — силуэт забора ломается и идёт за рельефом
    const postMat = new THREE.MeshStandardMaterial({ color: 0x5d4630, roughness: 0.92, envMapIntensity: 0.25 });
    applyAerialPerspective(postMat);
    const postGeo = new THREE.BoxGeometry(0.2, 2.0, 0.2);
    const postPos = [];
    for (let px = -ARENA / 2; px <= ARENA / 2; px += 7) { postPos.push([px, -ARENA / 2 + 0.45]); postPos.push([px, ARENA / 2 - 0.45]); }
    for (let pz = -ARENA / 2 + 7; pz < ARENA / 2; pz += 7) { postPos.push([-ARENA / 2 + 0.45, pz]); postPos.push([ARENA / 2 - 0.45, pz]); }
    const posts = new THREE.InstancedMesh(postGeo, postMat, postPos.length);
    const pm4 = new THREE.Matrix4();
    postPos.forEach(([px, pz], i) => { pm4.makeTranslation(px, getGroundY(px, pz) + 0.75, pz); posts.setMatrixAt(i, pm4); });
    posts.receiveShadow = true;
    scene.add(posts);
}

// --- ПРОЦЕДУРНЫЕ ДЕРЕВЕНСКИЕ ИЗБУШКИ ---
const mLog = new THREE.MeshStandardMaterial({ map: woodMaps.map, bumpMap: woodMaps.bumpMap, bumpScale: 0.12, color: 0xcdb59e, roughness: 0.86, metalness: 0.02, envMapIntensity: 0.45 }); // v103: брёвна матовнее, рельеф тише — сучки больше не искрят на солнце
const mRoof = new THREE.MeshStandardMaterial({ map: roofMaps.map, bumpMap: roofMaps.bumpMap, bumpScale: 0.09, color: 0xb8a898, roughnessMap: roofMaps.roughnessMap, roughness: 0.95, metalnessMap: roofMaps.metalnessMap, metalness: 0.5, envMapIntensity: 0.55 }); // v103: крыша почти матовая — гонт не даёт точечных бликов
function makeStoneTexture() { // v97: тёмная каменная кладка с грязным низом (цоколи и дымоходы)
    const c = document.createElement('canvas'); c.width = 256; c.height = 128;
    const g = c.getContext('2d');
    let seed = 31337; const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    g.fillStyle = '#26211c'; g.fillRect(0, 0, 256, 128); // швы
    const shades = ['#4a4238', '#3c362f', '#554a3d', '#443b31', '#51453a'];
    const rows = 5, rowH = 128 / rows;
    for (let r = 0; r < rows; r++) {
        let x = -(r % 2) * 30;
        while (x < 256) {
            const w = 34 + rnd() * 30, y = r * rowH;
            g.fillStyle = shades[Math.floor(rnd() * shades.length)];
            g.fillRect(x + 2, y + 2, w - 4, rowH - 4);
            g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(x + 2, y + 2, w - 4, 2); // верхняя грань камня
            g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x + 2, y + rowH - 4, w - 4, 2); // нижняя тень
            for (let i = 0; i < 10; i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.10)'; g.fillRect(x + 3 + rnd() * (w - 6), y + 3 + rnd() * (rowH - 6), 2, 2); }
            x += w;
        }
    }
    const wet = g.createLinearGradient(0, 128, 0, 70); // мокрый грязный низ кладки
    wet.addColorStop(0, 'rgba(24,20,14,0.6)'); wet.addColorStop(1, 'rgba(24,20,14,0)');
    g.fillStyle = wet; g.fillRect(0, 70, 256, 58);
    const tex = new THREE.CanvasTexture(c); tex.encoding = THREE.sRGBEncoding;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.repeat.set(2, 1); // v103: мипы явно
    return tex;
}
const stoneTex = makeStoneTexture();
const mBrick = new THREE.MeshStandardMaterial({ map: stoneTex, bumpMap: stoneTex, bumpScale: 0.16, color: 0xd8cfc2, roughness: 0.95, envMapIntensity: 0.25 }); // v103: bump камня убавлен втрое — кладка не искрит
// v96: грязь на цоколе (градиент брызг снизу) и притоптанное кольцо у дома
function makeMudSplashTexture() {
    const c = document.createElement('canvas'); c.width = 128; c.height = 64;
    const g = c.getContext('2d');
    let seed = 99; const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const gr = g.createLinearGradient(0, 64, 0, 0);
    gr.addColorStop(0, 'rgba(43,34,22,0.95)'); gr.addColorStop(0.45, 'rgba(43,34,22,0.55)'); gr.addColorStop(1, 'rgba(43,36,24,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 64);
    for (let i = 0; i < 240; i++) {
        const y = 64 - Math.pow(rnd(), 1.6) * 58;
        g.fillStyle = 'rgba(40,32,20,' + (0.25 + 0.5 * (y / 64)).toFixed(2) + ')';
        g.beginPath(); g.arc(rnd() * 128, y, 1 + rnd() * 3.5, 0, Math.PI * 2); g.fill();
    }
    return new THREE.CanvasTexture(c);
}
function makeMudRingTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d');
    let seed = 4242; const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const gr = g.createRadialGradient(128, 128, 20, 128, 128, 126);
    gr.addColorStop(0, 'rgba(52,42,28,0)');
    gr.addColorStop(0.45, 'rgba(52,42,28,0.5)');
    gr.addColorStop(0.78, 'rgba(46,38,26,0.45)');
    gr.addColorStop(1, 'rgba(46,38,26,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 500; i++) {
        const a = rnd() * Math.PI * 2, rr = 55 + rnd() * 68;
        g.fillStyle = 'rgba(42,34,22,' + (0.15 + rnd() * 0.4).toFixed(2) + ')';
        g.beginPath(); g.arc(128 + Math.cos(a) * rr, 128 + Math.sin(a) * rr, 1 + rnd() * 4, 0, Math.PI * 2); g.fill();
    }
    return new THREE.CanvasTexture(c);
}
const mMudBand = new THREE.MeshStandardMaterial({ map: makeMudSplashTexture(), transparent: true, roughness: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
const mMudRing = new THREE.MeshStandardMaterial({ map: makeMudRingTexture(), transparent: true, roughness: 1.0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
const mWindow = new THREE.MeshStandardMaterial({ color: 0x2e2419, emissive: 0xff8430, emissiveIntensity: 0.55, roughness: 0.5, metalness: 0.0, envMapIntensity: 0.4 }); // v101/v103: стекло темнее и шероховатее — без белого блика
const mFrame = new THREE.MeshStandardMaterial({ color: 0xbfae94, roughness: 0.85, envMapIntensity: 0.35 }); // v101: рама выцветшее дерево, не белая плита
[mLog, mRoof, mBrick, mWindow, mFrame, mMudBand, mMudRing].forEach(applyAerialPerspective);

function addHut(x, z, w, h, d, rotY = 0) {
    const group = new THREE.Group();
    const hutVar = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1; // v101: у каждой избушки свой оттенок брёвен и крыши
    const logM = mLog.clone(); logM.color.offsetHSL(0, 0, (hutVar - 0.5) * 0.07); applyAerialPerspective(logM);
    const roofM = mRoof.clone(); roofM.color.offsetHSL(0, 0, (hutVar - 0.5) * 0.05); applyAerialPerspective(roofM);
    const gy = getGroundY(x, z);
    group.position.set(x, gy - 0.18, z);
    group.rotation.y = rotY;

    const mk = (geo, m, px, py, pz, rx = 0, ry = 0, rz = 0) => {
        const mesh = new THREE.Mesh(geo, m);
        mesh.position.set(px, py, pz);
        mesh.rotation.set(rx, ry, rz);
        mesh.castShadow = mesh.receiveShadow = true;
        group.add(mesh);
        return mesh;
    };

    mk(new THREE.BoxGeometry(w + 0.25, 0.85, d + 0.25), mBrick, 0, 0.34, 0); // v98: каменный цоколь выше и виден целиком
    const mudBand = mk(new THREE.BoxGeometry(w + 0.34, 0.34, d + 0.34), mMudBand, 0, 0.02, 0); mudBand.castShadow = false; // v98: грязь только у земли, камень выше неё не закрыт
    const mudRing = new THREE.Mesh(new THREE.PlaneGeometry(w + 2.4, d + 2.4), mMudRing); // v96: притоптанная грязь у цоколя
    mudRing.rotation.x = -Math.PI / 2; mudRing.position.set(0, 0.13, 0); mudRing.receiveShadow = true; mudRing.renderOrder = 1; group.add(mudRing);

    const wallH = h * 0.62;
    mk(new THREE.BoxGeometry(w, wallH, d), logM, 0, 0.45 + wallH / 2, 0);

    const cX = w / 2 + 0.12, cZ = d / 2 + 0.12;
    [[-cX, -cZ], [cX, -cZ], [-cX, cZ], [cX, cZ]].forEach(([bx, bz]) => {
        mk(new THREE.CylinderGeometry(0.18, 0.18, wallH + 0.1, 8), logM, bx, 0.45 + wallH / 2, bz);
    });

    const roofH = h * 0.48;
    const gShape = new THREE.Shape();
    gShape.moveTo(-w / 2, 0);
    gShape.lineTo(w / 2, 0);
    gShape.lineTo(0, roofH);
    gShape.closePath();

    const gableGeo = new THREE.ExtrudeGeometry(gShape, { depth: d, bevelEnabled: false });
    gableGeo.translate(0, 0, -d / 2);
    mk(gableGeo, logM, 0, 0.44 + wallH, 0);

    const halfSpan = w / 2 + 0.55;
    const slopeLen = Math.hypot(halfSpan, roofH);
    const slopeAngle = Math.atan2(roofH, halfSpan);
    const roofLen = d + 0.9;
    const slabGeo = new THREE.BoxGeometry(slopeLen, 0.16, roofLen);

    [-1, 1].forEach(side => {
        const sx = side * (halfSpan * 0.5 - 0.04);
        const sy = 0.44 + wallH + roofH * 0.5 + 0.04;
        mk(slabGeo, roofM, sx, sy, 0, 0, 0, -side * slopeAngle);
    });
    mk(new THREE.BoxGeometry(0.24, 0.18, roofLen + 0.06), logM, 0, 0.44 + wallH + roofH + 0.08, 0);

    mk(new THREE.BoxGeometry(0.65, roofH * 0.95, 0.65), mBrick, w * 0.22, 0.42 + wallH + roofH * 0.65, -d * 0.18);
    mk(new THREE.BoxGeometry(0.82, 0.16, 0.82), mFrame, w * 0.22, 0.42 + wallH + roofH * 1.15, -d * 0.18);

    const winY = 0.45 + wallH * 0.52;
    [-w * 0.24, w * 0.24].forEach(wx => {
        mk(new THREE.BoxGeometry(0.78, 0.92, 0.1), mFrame, wx, winY, d / 2 + 0.02);
        mk(new THREE.BoxGeometry(0.56, 0.7, 0.08), mWindow, wx, winY, d / 2 + 0.08); // v101: стекло ПЕРЕД плитой рамы (было за ней — виднелась только белая плита)
        mk(new THREE.BoxGeometry(0.06, 0.7, 0.03), mFrame, wx, winY, d / 2 + 0.125); // переплёт: окно из 4 стёкол
        mk(new THREE.BoxGeometry(0.56, 0.06, 0.03), mFrame, wx, winY, d / 2 + 0.125);
    });
    mk(new THREE.BoxGeometry(0.1, 0.92, 0.78), mFrame, w / 2 + 0.02, winY, 0);
    mk(new THREE.BoxGeometry(0.08, 0.7, 0.56), mWindow, w / 2 + 0.08, winY, 0); // v101: стекло перед рамой и на боковой стене
    mk(new THREE.BoxGeometry(0.03, 0.7, 0.06), mFrame, w / 2 + 0.125, winY, 0);
    mk(new THREE.BoxGeometry(0.03, 0.06, 0.56), mFrame, w / 2 + 0.125, winY, 0);

    mk(new THREE.BoxGeometry(1.4, 0.35, 1.1), logM, 0, 0.32, d / 2 + 0.55);

    scene.add(group);
    colliders.push(group);

    const cos = Math.abs(Math.cos(rotY)), sin = Math.abs(Math.sin(rotY));
    const hw = (w * cos + d * sin) / 2 + 0.25;
    const hd = (w * sin + d * cos) / 2 + 0.25;
    obstacles.push({ x, z, hw, hd, h: gy + wallH + roofH, mesh: group });
}

hutCoords.forEach(h => addHut(...h));

// Деревянные мостки-трамплины
[[-40,-38,0], [40,38,Math.PI], [40,-38,Math.PI], [-40,38,0]].forEach(([x, z, rotY]) => {
    const s = new THREE.Shape();
    s.moveTo(0,0); s.lineTo(14,0); s.lineTo(14,2.0); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 9.5, bevelEnabled: true, bevelSegments: 2, steps: 1, bevelSize: 0.08, bevelThickness: 0.08 });
    g.translate(-7, 0, -4.75);
    const m = new THREE.Mesh(g, mLog);
    m.position.set(x, getGroundY(x, z) - 0.1, z); m.rotation.y = rotY;
    m.castShadow = m.receiveShadow = true;
    scene.add(m); colliders.push(m);
    ramps.push({ x, z, w: 9.5, l: 14, h: 2.0, rotY });
});

// Разрушаемые стога сена и деревянные бочки
let blocks = [];
const mHay = new THREE.MeshStandardMaterial({ color: 0x63502c, bumpMap: fieldMaps.bumpMap, bumpScale: 0.18, roughness: 1.0, envMapIntensity: 0.04 }); // v101/v103: bump соломы тише
const mBarrel = new THREE.MeshStandardMaterial({ color: 0x5d3d24, roughness: 0.78, metalness: 0.18, envMapIntensity: 0.45 }); // v98: ржавое дерево темнее, без жёлтого блеска
[mHay, mBarrel].forEach(applyAerialPerspective);
function spawnBlocks() {
    blocks.forEach(b => scene.remove(b.mesh));
    blocks = [[-11,2,-11],[11,2,-11],[-11,2,11],[11,2,11],[-36,2,6],[36,2,-6],[-18,2,-38],[18,2,38],[6,2,-28],[-6,2,28]].map((p, i) => {
        const isHay = i % 2 === 0;
        const geo = isHay ? new THREE.CylinderGeometry(0.85, 0.95, 1.35, 12) : new THREE.CylinderGeometry(0.55, 0.55, 1.25, 12);
        const mesh = new THREE.Mesh(geo, isHay ? mHay : mBarrel);
        mesh.position.set(p[0], getGroundY(p[0], p[2]) + 1.0, p[2]);
        mesh.castShadow = mesh.receiveShadow = true;
        if (isHay) [-0.38, 0.38].forEach(by => { const band = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.045, 6, 20), mBarrel); band.rotation.x = Math.PI / 2; band.position.y = by; band.castShadow = true; mesh.add(band); }); // v101: перевязи — стог не гладкое ведро
        scene.add(mesh);
        return { mesh, size: isHay ? 1.5 : 1.15, vel: new THREE.Vector3(), angVel: new THREE.Vector3() };
    });
}
