// Boom Tanks — растительность и небо: instanced-трава, деревья, облака, солнце.
//
// Порядок загрузки: после world.js (нужны getGroundY, hutCoords, obstacles,
// colliders) и до ai.js/units.js (деревья регистрируются как препятствия).
// Раскладка — детерминированная (seeded RNG), выглядит одинаково каждый бой.

let vegSeed = 987654321;
function vegRnd() {
    vegSeed = (vegSeed * 1103515245 + 12345) & 0x7fffffff;
    return vegSeed / 0x7fffffff;
}

// --- Трава: один InstancedMesh из ~2600 травинок-конусов вместо тысяч мешей ---
{
    // v96: пучки травы — крестовые плашки с нарисованными травинками и затемнением у корней (вместо конусов)
    const tuftCanvas = document.createElement('canvas'); tuftCanvas.width = tuftCanvas.height = 128;
    const tg = tuftCanvas.getContext('2d');
    {
        let seed = 777; const trnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
        const palette = ['#2e5d23', '#3f7a2e', '#27703f', '#1f4d2a', '#35823f', '#2b6b3a']; // v97: сочная тёмная зелень и изумруд, без жёлтых оливок
        for (let i = 0; i < 48; i++) { // v97: травинок больше — пучок гуще
            const x0 = 14 + trnd() * 100, bend = (trnd() - 0.5) * 42, hh = 62 + trnd() * 58, wdt = 2.2 + trnd() * 2.6;
            tg.fillStyle = palette[i % palette.length];
            tg.beginPath();
            tg.moveTo(x0 - wdt, 128);
            tg.quadraticCurveTo(x0 - wdt * 0.3 + bend * 0.4, 128 - hh * 0.6, x0 + bend, 128 - hh);
            tg.lineTo(x0 + bend + wdt * 0.4, 128 - hh * 0.97);
            tg.quadraticCurveTo(x0 + wdt * 0.3 + bend * 0.4, 128 - hh * 0.6, x0 + wdt, 128);
            tg.closePath(); tg.fill();
        }
        const shade = tg.createLinearGradient(0, 128, 0, 30);
        shade.addColorStop(0, 'rgba(14, 24, 8, 0.72)'); // v97: корни темнее
        shade.addColorStop(0.55, 'rgba(18, 26, 10, 0.18)');
        shade.addColorStop(1, 'rgba(18, 26, 10, 0)');
        tg.fillStyle = shade; tg.fillRect(0, 0, 128, 128);
    }
    const tuftTex = new THREE.CanvasTexture(tuftCanvas); tuftTex.encoding = THREE.sRGBEncoding;
    const bladeGeo = (() => {
        const pos = [], uv = [], col = [], idx = [];
        [[1, 0], [0, 1]].forEach(([ax, az]) => {
            const base = pos.length / 3, w = 0.55, h = 0.34; // v97: пучок ниже
            pos.push(-ax * w / 2, 0, -az * w / 2, ax * w / 2, 0, az * w / 2, ax * w / 2, h, az * w / 2, -ax * w / 2, h, -az * w / 2);
            uv.push(0, 0, 1, 0, 1, 1, 0, 1);
            col.push(0.30, 0.38, 0.28, 0.30, 0.38, 0.28, 1, 1, 1, 1, 1, 1); // v97: корни темнее и зеленее (вершинный цвет)
            idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        });
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        g.setIndex(idx); g.computeVertexNormals();
        return g;
    })();
    const bladeMat = new THREE.MeshStandardMaterial({ map: tuftTex, alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true, roughness: 1.0, metalness: 0, envMapIntensity: 0.2 });
    applyAerialPerspective(bladeMat);

    const COUNT = 6400; // v97: гуще
    const grass = new THREE.InstancedMesh(bladeGeo, bladeMat, COUNT);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const sc = new THREE.Vector3();
    const pv = new THREE.Vector3();
    const col = new THREE.Color();
    let placed = 0, guard = 0;
    while (placed < COUNT && guard++ < COUNT * 5) {
        const x = (vegRnd() * 2 - 1) * (ARENA / 2 - 3);
        const z = (vegRnd() * 2 - 1) * (ARENA / 2 - 3);
        let nearHut = false;
        for (let h of hutCoords) {
            if (Math.hypot(x - h[0], z - h[1]) < 8) { nearHut = true; break; }
        }
        if (nearHut) continue;
        const y = getGroundY(x, z);
        e.set((vegRnd() - 0.5) * 0.35, vegRnd() * Math.PI, (vegRnd() - 0.5) * 0.35);
        q.setFromEuler(e);
        const s = 0.5 + vegRnd() * 0.55; // v97: ниже
        sc.set(s, s * (0.7 + vegRnd() * 0.5), s);
        pv.set(x, y - 0.03, z);
        m4.compose(pv, q, sc);
        grass.setMatrixAt(placed, m4);
        col.setHSL(0.31 + vegRnd() * 0.07, 0.38 + vegRnd() * 0.2, 0.52 + vegRnd() * 0.26); // v97: зелень→изумруд насыщенно — на закате не желтеет
        grass.setColorAt(placed, col);
        placed++;
    }
    grass.count = placed;
    grass.receiveShadow = true;
    if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
    scene.add(grass);
}

// --- Камыш по берегам речки: instanced конусы, в русле танк за ними прячется от глаз ---
{
    const reedGeo = new THREE.ConeGeometry(0.07, 1.15, 5);
    reedGeo.translate(0, 0.5, 0);
    const reedMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1.0, envMapIntensity: 0.3 });
    applyAerialPerspective(reedMat);
    const COUNT = 520;
    const reeds = new THREE.InstancedMesh(reedGeo, reedMat, COUNT);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), pv = new THREE.Vector3(), col = new THREE.Color();
    for (let i = 0; i < COUNT; i++) {
        const x = -88 + vegRnd() * 176;
        const side = vegRnd() < 0.5 ? -1 : 1;
        const off = 4.2 + vegRnd() * 2.8; // у кромки воды
        const cz = riverCenterZ(x);
        const dz = (riverCenterZ(x + 1) - riverCenterZ(x - 1)) / 2;
        const tl = Math.hypot(1, dz), nx = -dz / tl, nz = 1 / tl;
        const px = x + nx * side * off, pz = cz + nz * side * off;
        e.set((vegRnd() - 0.5) * 0.35, vegRnd() * Math.PI, (vegRnd() - 0.5) * 0.35);
        q.setFromEuler(e);
        const s = 0.7 + vegRnd() * 0.7;
        sc.set(s, s * (0.9 + vegRnd() * 0.6), s);
        pv.set(px, getGroundY(px, pz) - 0.06, pz);
        m4.compose(pv, q, sc);
        reeds.setMatrixAt(i, m4);
        if (vegRnd() < 0.22) col.setHSL(0.09, 0.28, 0.15 + vegRnd() * 0.07); // сухой камыш
        else col.setHSL(0.20 + vegRnd() * 0.07, 0.24 + vegRnd() * 0.12, 0.10 + vegRnd() * 0.07); // v90: камыш темнее и суше на вид
        reeds.setColorAt(i, col);
    }
    reeds.receiveShadow = true;
    if (reeds.instanceColor) reeds.instanceColor.needsUpdate = true;
    scene.add(reeds);
}

// --- Деревья по краям поля: ствол + плоские (flat-shading) кроны ---
{
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5d3f27, roughness: 0.95, bumpMap: woodMaps.bumpMap, bumpScale: 0.12, envMapIntensity: 0.5 });
    const leafMats = [0x2f4d20, 0x3e6128, 0x27401a].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 1.0, flatShading: true, envMapIntensity: 0.25 }));
    [trunkMat, ...leafMats].forEach(applyAerialPerspective);

    const treeSpots = [
        [-58, -34], [58, 30], [-62, 18], [64, -20], [-38, 58], [40, -60],
        [-70, -58], [72, 58], [-18, -68], [20, 66], [66, 4], [-66, -2],
        [-44, -58], [46, 62]
    ];
    treeSpots.forEach(([x, z], idx) => {
        const g = new THREE.Group();
        const y0 = getGroundY(x, z);
        const scaleAll = 0.95 + (idx % 3) * 0.22;
        g.position.set(x, y0 - 0.15, z);
        g.rotation.y = idx * 1.7;
        g.scale.setScalar(scaleAll);

        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.36, 2.6, 7), trunkMat);
        trunk.position.y = 1.3;
        trunk.castShadow = trunk.receiveShadow = true;
        g.add(trunk);

        const blobs = [[0, 3.5, 0, 1.75], [-1.15, 2.75, 0.4, 1.15], [1.05, 2.9, -0.3, 1.3], [0.2, 4.3, 0.55, 1.05]];
        blobs.forEach(([bx, by, bz, r], bi) => {
            const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), leafMats[(idx + bi) % leafMats.length]);
            blob.position.set(bx, by, bz);
            blob.rotation.set(bi * 1.3, bi * 2.1, bi * 0.7);
            blob.castShadow = blob.receiveShadow = true;
            g.add(blob);
        });

        scene.add(g);
        colliders.push(g);
        obstacles.push({ x, z, hw: 0.9, hd: 0.9, h: y0 + 5.4 * scaleAll, mesh: g });
    });
}

// --- Облака и свечение солнца ---
const cloudGroup = new THREE.Group();
scene.add(cloudGroup);
{
    const c = document.createElement('canvas');
    c.width = 256; c.height = 128;
    const ctx = c.getContext('2d');
    const puff = (x, y, r, a) => {
        const gr = ctx.createRadialGradient(x, y, 1, x, y, r);
        gr.addColorStop(0, 'rgba(255,255,255,' + a + ')');
        gr.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = gr;
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    };
    puff(128, 68, 58, 0.75);
    puff(82, 74, 40, 0.6);
    puff(176, 74, 42, 0.6);
    puff(108, 56, 36, 0.65);
    puff(150, 58, 34, 0.65);
    const cloudTex = new THREE.CanvasTexture(c);

    for (let i = 0; i < 10; i++) {
        const mat = new THREE.SpriteMaterial({
            map: cloudTex, transparent: true, depthWrite: false,
            opacity: 0.38 + vegRnd() * 0.22, color: 0xe8eff5
        });
        const sp = new THREE.Sprite(mat);
        const ang = vegRnd() * Math.PI * 2;
        const rad = 140 + vegRnd() * 140;
        sp.position.set(Math.cos(ang) * rad, 75 + vegRnd() * 40, Math.sin(ang) * rad);
        sp.scale.set(55 + vegRnd() * 55, 17 + vegRnd() * 10, 1);
        cloudGroup.add(sp);
    }

    // Солнце: аддитивный спрайт в направлении диска неба (значение цвета >1,
    // чтобы bloom давал настоящий ореол, а не плоский белый круг).
    const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: cloudTex, transparent: true, depthWrite: false, opacity: 0.55,
        color: new THREE.Color(1.9, 1.05, 0.45), blending: THREE.AdditiveBlending // закат: оранжевое гало
    }));
    sunSprite.position.copy(sunDir).multiplyScalar(385);
    sunSprite.scale.set(115, 115, 1); // вечер: большое тёплое пятно низкого солнца
    skyDome.add(sunSprite);
}
