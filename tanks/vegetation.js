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
        const palette = ['#2f6b2e', '#3d7d33', '#27703f', '#2e6630', '#3a7d3a', '#2b7040']; // v100: зелень холоднее и глубже — меньше желтизны на закате
        for (let i = 0; i < 64; i++) { // v102: травинок вдвое больше — пучок густой
            const x0 = 64 + (trnd() + trnd() - 1) * 54, bend = (trnd() - 0.5) * 30, hh = (46 + trnd() * 38) * (1 - Math.abs(x0 - 64) / 64 * 0.30), wdt = 1.9 + trnd() * 1.8; // v102: травинки ниже и тоньше — пучок густой, не длинные стебли
            tg.fillStyle = palette[i % palette.length];
            tg.beginPath();
            tg.moveTo(x0 - wdt, 128);
            tg.quadraticCurveTo(x0 - wdt * 0.3 + bend * 0.4, 128 - hh * 0.6, x0 + bend, 128 - hh);
            tg.lineTo(x0 + bend + wdt * 0.4, 128 - hh * 0.97);
            tg.quadraticCurveTo(x0 + wdt * 0.3 + bend * 0.4, 128 - hh * 0.6, x0 + wdt, 128);
            tg.closePath(); tg.fill();
        }
        const shade = tg.createLinearGradient(0, 128, 0, 30);
        shade.addColorStop(0, 'rgba(14, 24, 8, 0.24)'); // v99: тень корней тише — иначе вдали пучок слипался в тёмную коробку
        shade.addColorStop(0.55, 'rgba(18, 26, 10, 0.06)'); // v99
        shade.addColorStop(1, 'rgba(18, 26, 10, 0)');
        tg.fillStyle = shade; tg.fillRect(0, 0, 128, 128);
    }
    const tuftTex = new THREE.CanvasTexture(tuftCanvas); tuftTex.encoding = THREE.sRGBEncoding; tuftTex.generateMipmaps = true; tuftTex.minFilter = THREE.LinearMipmapLinearFilter; // v103
    const bladeGeo = (() => {
        const pos = [], uv = [], col = [], idx = [];
        for (const ang3 of [0, Math.PI / 3, 2 * Math.PI / 3]) { // v98: три плашки звездой — пучок читается с любого угла
            const ax = Math.cos(ang3), az = Math.sin(ang3);
            const base = pos.length / 3, w = 0.88, h = 0.40; // v102: пучок шире и ниже
            pos.push(-ax * w / 2, 0, -az * w / 2, ax * w / 2, 0, az * w / 2, ax * w / 2, h, az * w / 2, -ax * w / 2, h, -az * w / 2);
            uv.push(0, 0, 1, 0, 1, 1, 0, 1);
            col.push(0.62, 0.68, 0.50, 0.62, 0.68, 0.50, 1, 1, 1, 1, 1, 1); // v99: корни лишь чуть темнее вершин (вершинный цвет)
            idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        g.setIndex(idx); g.computeVertexNormals();
        return g;
    })();
    const bladeMat = new THREE.MeshStandardMaterial({ map: tuftTex, alphaTest: 0.36, side: THREE.DoubleSide, vertexColors: true, roughness: 1.0, metalness: 0, envMapIntensity: 0.2 }); // v101: alphaTest выше — в мип-дали плашка не заливается сплошной коробкой
    applyAerialPerspective(bladeMat);

    const COUNT = 9000; // v102: гуще — редкие точки по полю убраны плотностью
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
        const s = 0.55 + vegRnd() * 0.5; // v102
        sc.set(s, s * (0.7 + vegRnd() * 0.4), s); // v102: ниже прежнего
        pv.set(x, y - 0.03, z);
        m4.compose(pv, q, sc);
        grass.setMatrixAt(placed, m4);
        col.setHSL(0.33 + vegRnd() * 0.06, 0.42 + vegRnd() * 0.18, 0.52 + vegRnd() * 0.24); // v101: светлота пучков ближе к полю — на расстоянии не тёмные точки/коробки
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
    const reedGeo = new THREE.ConeGeometry(0.09, 1.15, 5); // v99: толще и ниже — не бледные колья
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
        sc.set(s, s * (0.55 + vegRnd() * 0.35), s); // v99: камыш ниже (был до 2.4 м)
        pv.set(px, getGroundY(px, pz) - 0.06, pz);
        m4.compose(pv, q, sc);
        reeds.setMatrixAt(i, m4);
        if (vegRnd() < 0.18) col.setHSL(0.08, 0.3, 0.11 + vegRnd() * 0.05); // сухой камыш
        else col.setHSL(0.23 + vegRnd() * 0.06, 0.38 + vegRnd() * 0.14, 0.08 + vegRnd() * 0.05); // v99: камыш темнее и зеленее — не светится бледным на солнце
        reeds.setColorAt(i, col);
    }
    reeds.receiveShadow = true;
    if (reeds.instanceColor) reeds.instanceColor.needsUpdate = true;
    scene.add(reeds);
}

// --- Деревья по краям поля: ствол + плоские (flat-shading) кроны ---
{
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5d3f27, roughness: 0.95, bumpMap: woodMaps.bumpMap, bumpScale: 0.12, envMapIntensity: 0.5 });
    const leafMats = [0x243d1e, 0x2e4a22, 0x1e3319].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 1.0, flatShading: true, envMapIntensity: 0.05 })); // v101: кроны заметно темнее — вдали не мятные шары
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
        [[-0.7, 2.6, 0.3, 0.5], [0.75, 2.7, -0.25, -0.55]].forEach(([bx, by, bz, rz]) => { // v98: ветки в крону
            const br = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.13, 1.7, 6), trunkMat);
            br.position.set(bx, by, bz); br.rotation.z = rz; br.castShadow = br.receiveShadow = true; g.add(br);
        });

        const blobs = [[0, 3.4, 0, 1.55], [-1.25, 2.7, 0.45, 1.05], [1.15, 2.85, -0.35, 1.2], [0.25, 4.15, 0.5, 0.95], [-0.55, 3.15, -0.85, 0.85], [0.85, 3.55, 0.75, 0.8], [-1.0, 2.35, -0.5, 0.7]]; // v98: крона из семи комков мельче и irregularнее
        blobs.forEach(([bx, by, bz, r], bi) => {
            const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), leafMats[(idx + bi) % leafMats.length]);
            blob.position.set(bx, by, bz);
            blob.rotation.set(bi * 1.3, bi * 2.1, bi * 0.7);
            blob.scale.set(1 + ((idx + bi) % 3) * 0.18, 0.78 + ((bi + idx) % 2) * 0.22, 1 + ((bi * 2 + idx) % 3) * 0.14); // v98: некруглые комки кроны
            blob.castShadow = blob.receiveShadow = true;
            g.add(blob);
        });

        scene.add(g);
        colliders.push(g);
        obstacles.push({ x, z, hw: 0.9, hd: 0.9, h: y0 + 5.4 * scaleAll, mesh: g });
    });
}

{ // v102: дальний лес за забором — тёмные силуэты елей в дымке (чистый вид: за границей арены, коллизий нет)
    const forestMat = new THREE.MeshBasicMaterial({ color: 0x2f4038 }); // плоский тёмный силуэт; туман сцены красит по расстоянию сам
    const coneGeo = new THREE.ConeGeometry(1, 1, 7); coneGeo.translate(0, 0.5, 0);
    const trunkGeo = new THREE.CylinderGeometry(0.06, 0.09, 1, 5); trunkGeo.translate(0, 0.5, 0);
    const FC = 170;
    const cones = new THREE.InstancedMesh(coneGeo, forestMat, FC);
    const trunks = new THREE.InstancedMesh(trunkGeo, forestMat, FC);
    const fm4 = new THREE.Matrix4(), fq = new THREE.Quaternion(), fe = new THREE.Euler(), fsc = new THREE.Vector3(), fpv = new THREE.Vector3();
    for (let i = 0; i < FC; i++) {
        const side = Math.floor(vegRnd() * 4);
        const along = (vegRnd() * 2 - 1) * 125;
        const out = 100 + vegRnd() * 42; // за забором: арена ±90, стена на ±91
        let fx, fz;
        if (side === 0) { fx = along; fz = -out; } else if (side === 1) { fx = along; fz = out; }
        else if (side === 2) { fx = -out; fz = along; } else { fx = out; fz = along; }
        const fh = 6.5 + vegRnd() * 5.5, fr = 1.7 + vegRnd() * 1.6;
        const fy = getGroundY(fx, fz) - 0.4;
        fe.set(0, vegRnd() * Math.PI, 0); fq.setFromEuler(fe);
        fsc.set(fr, fh, fr); fpv.set(fx, fy + fh * 0.16, fz); fm4.compose(fpv, fq, fsc); cones.setMatrixAt(i, fm4);
        fsc.set(fr, fh * 0.22, fr); fpv.set(fx, fy, fz); fm4.compose(fpv, fq, fsc); trunks.setMatrixAt(i, fm4);
    }
    cones.instanceMatrix.needsUpdate = true; trunks.instanceMatrix.needsUpdate = true;
    scene.add(cones); scene.add(trunks);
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
            opacity: 0.06 + vegRnd() * 0.08, color: 0xcbb9a8 // v101: спрайт-облака едва видны — небо держат шейдерные облака, пятна-мазки убраны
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
        map: cloudTex, transparent: true, depthWrite: false, opacity: 0.32, // v99: гало солнца тише — не белый шар в небе и в отражении воды
        color: new THREE.Color(1.9, 1.05, 0.45), blending: THREE.AdditiveBlending // закат: оранжевое гало
    }));
    sunSprite.position.copy(sunDir).multiplyScalar(385);
    sunSprite.scale.set(82, 82, 1); // v99: пятно солнца меньше
    skyDome.add(sunSprite);
}
