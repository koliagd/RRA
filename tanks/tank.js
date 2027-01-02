// Boom Tanks — модель танка и класс Tank.
// Классические скрипты с общей областью видимости: порядок тегов в boom-tanks.html важен, не переставлять.
// Темп боя: перезарядка длиннее, снаряды медленнее и легче по урону, башни поворачиваются
// спокойнее — перестрелки тянутся дольше и дают время уклониться. Ходовые качества
// (force/maxSpd/turn) специально не трогаем: медленнее стал геймплей, а не танки.
const BOT_SPECS = { hp: 440, dmg: 20, reload: 2.25, force: 19.5, maxSpd: 10.5, turn: 1.85, turret: 1.9, shellSpd: 62, shellGrav: 4.4, shellLife: 3.6 }; // HP намного больше: перестрелки длиннее
const PLAYER_SPECS = { hp: 520, dmg: 38, reload: 0.85, force: 21.2, maxSpd: 11.4, turn: 2.0, turret: 2.3, shellSpd: 66, shellGrav: 4.2, shellLife: 3.6 }; // перезарядка игрока — быстрая, только у него
const wheelOffsets = [new THREE.Vector3(-1.05,0,1.35), new THREE.Vector3(1.05,0,1.35), new THREE.Vector3(-1.05,0,-1.35), new THREE.Vector3(1.05,0,-1.35)];

// --- РЕМАДЕЛЬ ТАНКА: три размерных варианта корпуса/башни/ствола ---
// Варианты: лёгкий (узкий, короткий ствол, юркий), стандартный, тяжёлый
// (широкий, длинный ствол, бортовые экраны и блоки динамической защиты).
// Материалы — физические: карта металличности со сколами до голого металла,
// прозрачный «лак» clearcoat для мокрого блеска и envMapIntensity ~1+,
// чтобы броня честно отражала небо в дождь.
const TANK_VARIANT_DIMS = {
    light:    { hullL: 2.75, hullW: 1.42, trackX: 0.86, trackL: 2.62, turret: 0.84, barrelLen: 1.7,  barrelR: 0.9,  skirts: false },
    standard: { hullL: 3.24, hullW: 1.66, trackX: 1.08, trackL: 3.12, turret: 1.0,  barrelLen: 2.05, barrelR: 1.0,  skirts: true },
    heavy:    { hullL: 3.62, hullW: 1.98, trackX: 1.27, trackL: 3.46, turret: 1.22, barrelLen: 2.5,  barrelR: 1.28, skirts: true }
};
// Варианты — это про модель и роль в бою: лёгкий быстрее и вертче, тяжёлый
// живучее и больнее бьёт, но медленнее поворачивается и перезаряжается.
const VARIANT_MODS = {
    light:    { hp: 0.78, dmg: 0.8,  reload: 0.85, force: 1.12, maxSpd: 1.6,  turn: 1.25, turret: 1.2,  shellSpd: 4 },
    standard: null,
    heavy:    { hp: 1.45, dmg: 1.25, reload: 1.3,  force: 0.88, maxSpd: -1.8, turn: 0.8,  turret: 0.75, shellSpd: -4 }
};
function variantSpecs(base, variant) {
    const m = VARIANT_MODS[variant];
    if (!m) return { ...base };
    const s = { ...base };
    s.hp = Math.round(base.hp * m.hp);
    s.dmg = Math.round(base.dmg * m.dmg);
    s.reload = +(base.reload * m.reload).toFixed(2);
    s.force = +(base.force * m.force).toFixed(1);
    s.maxSpd = +(base.maxSpd + m.maxSpd).toFixed(1);
    s.turn = +(base.turn * m.turn).toFixed(2);
    s.turret = +(base.turret * m.turret).toFixed(2);
    s.shellSpd = base.shellSpd + m.shellSpd;
    return s;
}

// v93: траки-«пады» гусеницы — InstancedMesh по контуру ленты. UV экструзии не дают обхода
// верх/низ в правильных направлениях, поэтому движение ленты показывают сами пады:
// каждый борт едет со своей скоростью (на развороте — навстречу).
const trackPadGeo = new THREE.BoxGeometry(0.40, 0.07, 0.155);
const _padDummy = new THREE.Object3D();
function buildTrackPath(TL) {
    const raw = [[1.28, -0.52], [-1.28, -0.52], [-1.56, -0.22], [-1.48, -0.02], [1.48, -0.02], [1.56, -0.22]];
    const pts = raw.map(q => ({ z: q[0] * TL, y: q[1] }));
    const segs = []; let total = 0;
    for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        const len = Math.hypot(b.z - a.z, b.y - a.y);
        segs.push({ az: a.z, ay: a.y, bz: b.z, by: b.y, len, start: total }); total += len;
    }
    return { segs, total };
}
function trackPointAt(path, u) {
    u = ((u % path.total) + path.total) % path.total;
    let seg = path.segs[path.segs.length - 1];
    for (const s of path.segs) if (u <= s.start + s.len) { seg = s; break; }
    const k = seg.len ? Math.max(0, Math.min(1, (u - seg.start) / seg.len)) : 0;
    return { z: seg.az + (seg.bz - seg.az) * k, y: seg.ay + (seg.by - seg.ay) * k, tz: (seg.bz - seg.az) / (seg.len || 1), ty: (seg.by - seg.ay) / (seg.len || 1) };
}
function updateTrackPads(data, speed, dt) {
    data.dist += speed * dt;
    const off = ((data.dist % data.total) + data.total) % data.total;
    for (let i = 0; i < data.mesh.count; i++) {
        const q = trackPointAt(data.path, off + i * data.pitch);
        _padDummy.position.set(data.tx, q.y + q.tz * 0.015, q.z - q.ty * 0.015);
        _padDummy.rotation.set(Math.atan2(-q.ty, q.tz), 0, 0);
        _padDummy.updateMatrix();
        data.mesh.setMatrixAt(i, _padDummy.matrix);
    }
    data.mesh.instanceMatrix.needsUpdate = true;
}
function buildProceduralTank(tank) {
    const V = TANK_VARIANT_DIMS[tank.variant] || TANK_VARIANT_DIMS.standard;
    const HL = V.hullL / 2, HW = V.hullW / 2, TS = V.turret, BR = V.barrelR;
    const armorMaps = createPBRMaps('armor', tank.color, tank.accent);

    // Физика материалов под дождь: мокрая броня блестит (clearcoat + отражения неба),
    // сталь — почти зеркальная в бликах, резина/грязь — матовые, но с влажным отблеском.
    const mArmor = new THREE.MeshPhysicalMaterial({
        map: armorMaps.map,
        bumpMap: armorMaps.bumpMap, bumpScale: 0.05, // v103: рельеф брони тише
        roughnessMap: armorMaps.roughnessMap, roughness: 0.95, // v96: краска матовее (v95 — шире блик)
        metalnessMap: armorMaps.metalnessMap, metalness: 0.48,
        clearcoat: 0.18, clearcoatRoughness: 0.62, // v103: лак слабее и матовнее — камуфляж не ловит точечное солнце
        envMapIntensity: 0.6
    });
    const mAccent = new THREE.MeshPhysicalMaterial({ color: tank.accent, bumpMap: armorMaps.bumpMap, bumpScale: 0.04, roughness: 0.85, metalness: 0.25, clearcoat: 0.12, clearcoatRoughness: 0.6, envMapIntensity: 0.5 }); // v103
    const mMudParts = new THREE.MeshPhysicalMaterial({ color: 0x3d2f21, bumpMap: armorMaps.bumpMap, bumpScale: 0.08, roughness: 0.95, metalness: 0.05, envMapIntensity: 0.5 });
    const mSteel = new THREE.MeshPhysicalMaterial({ color: 0x3a4046, roughness: 0.68, metalness: 0.65, envMapIntensity: 0.45 }); // v103
    const mDarkSteel = new THREE.MeshPhysicalMaterial({ color: 0x2e3438, roughness: 0.7, metalness: 0.7, envMapIntensity: 0.45 }); // v103
    const mBarrel = new THREE.MeshPhysicalMaterial({ color: tank.accent, bumpMap: armorMaps.bumpMap, bumpScale: 0.03, roughness: 0.78, metalness: 0.35, clearcoat: 0.1, clearcoatRoughness: 0.65, envMapIntensity: 0.45 }); // v103: ствол матовнее
    const mTrack = new THREE.MeshPhysicalMaterial({
        map: trackMaps.map, bumpMap: trackMaps.bumpMap, bumpScale: 0.05,
        roughnessMap: trackMaps.roughnessMap, roughness: 0.85,
        metalnessMap: trackMaps.metalnessMap, metalness: 0.6,
        clearcoat: 0.1, clearcoatRoughness: 0.6, envMapIntensity: 0.55
    });
    const mTrackPad = new THREE.MeshPhysicalMaterial({ color: 0x38302a, bumpMap: trackMaps.bumpMap, bumpScale: 0.04, roughness: 0.9, metalness: 0.45, envMapIntensity: 0.5 }); // v93: траки-пады
    const mRubber = new THREE.MeshPhysicalMaterial({ color: 0x23201c, roughness: 0.82, metalness: 0.1, envMapIntensity: 0.7 });
    const mGlass = new THREE.MeshPhysicalMaterial({ color: 0x11161d, roughness: 0.3, metalness: 0.1, clearcoat: 0.3, clearcoatRoughness: 0.35, envMapIntensity: 0.5 }); // v103: оптика без белой искры
    const mLamp = new THREE.MeshStandardMaterial({ color: 0xffe9b0, emissive: 0xffdf8a, emissiveIntensity: 0.9, roughness: 0.35 });
    const mTail = new THREE.MeshStandardMaterial({ color: 0x6e1611, emissive: 0x7a1712, emissiveIntensity: 0.15, roughness: 0.45 }); // v101: фонари тёмно-красные, в покое почти не светятся
    const mBore = new THREE.MeshBasicMaterial({ color: 0x040404 });
    [mArmor, mAccent, mMudParts, mSteel, mDarkSteel, mTrack, mTrackPad, mRubber, mGlass, mLamp, mTail].forEach(applyAerialPerspective);

    const mk = (geo, m, p, parent) => {
        const mesh = new THREE.Mesh(geo, m);
        mesh.position.set(...p);
        mesh.castShadow = mesh.receiveShadow = true;
        parent.add(mesh);
        return mesh;
    };

    // Корпус: скошенный нос, размеры — по варианту
    const hullShape = new THREE.Shape();
    hullShape.moveTo(-HL * 0.97, -0.18); hullShape.lineTo(HL * 0.8, -0.18); hullShape.lineTo(HL, 0.04);
    hullShape.lineTo(HL * 0.52, 0.42); hullShape.lineTo(-HL * 0.88, 0.42); hullShape.lineTo(-HL, 0.14);
    hullShape.closePath();
    const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
        depth: V.hullW, bevelEnabled: true, bevelSegments: 2, steps: 1, bevelSize: 0.05, bevelThickness: 0.05
    });
    hullGeo.translate(0, 0, -HW);
    hullGeo.rotateY(-Math.PI / 2);
    tank.hull = mk(hullGeo, mArmor, [0, 0, 0], tank.root);

    // Надгусеничные крылья, наклонный лобовой лист, кормовые ящики и бочки
    [-1, 1].forEach(side => {
        const sx = side * V.trackX;
        mk(new THREE.BoxGeometry(0.52, 0.07, V.trackL + 0.3), mArmor, [sx, 0.15, 0], tank.hull);
        mk(new THREE.BoxGeometry(0.44, 0.2, 0.95), mAccent, [sx, 0.3, -HL * 0.52], tank.hull); // ящик ЗИП сзади
        mk(new THREE.BoxGeometry(0.46, 0.05, 0.99), mSteel, [sx, 0.42, -HL * 0.52], tank.hull); // его крышка
        const drum = mk(new THREE.CylinderGeometry(0.17, 0.17, 0.6, 12), mAccent, [side * HW * 0.55, 0.44, -HL * 0.84], tank.hull);
        drum.rotation.z = Math.PI / 2;
        // Выхлопная труба вдоль борта к корме
        const exh = mk(new THREE.CylinderGeometry(0.09, 0.09, HL * 1.1, 10), mDarkSteel, [side * (HW + 0.02), 0.3, -HL * 0.35], tank.hull);
        exh.rotation.x = Math.PI / 2;
    });
    const glacis = mk(new THREE.BoxGeometry(V.hullW * 0.74, 0.07, 0.85), mArmor, [0, 0.4, HL * 0.6], tank.hull);
    glacis.rotation.x = -0.48;
    // Буксирный трос вдоль правого борта (провисающий)
    const cableCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(V.trackX + 0.3, 0.18, HL * 0.72),
        new THREE.Vector3(V.trackX + 0.34, 0.02, HL * 0.25),
        new THREE.Vector3(V.trackX + 0.34, 0.0, -HL * 0.3),
        new THREE.Vector3(V.trackX + 0.3, 0.16, -HL * 0.72)
    ]);
    mk(new THREE.TubeGeometry(cableCurve, 20, 0.035, 6), mDarkSteel, [0, 0, 0], tank.hull);

    // Бортовые экраны (сегменты-«юбки») у стандарта и тяжёлого
    if (V.skirts) {
        [-1, 1].forEach(side => {
            for (let i = 0; i < 3; i++) {
                const z = (i - 1) * (V.trackL / 3);
                mk(new THREE.BoxGeometry(0.06, 0.36, V.trackL / 3 - 0.14), mAccent, [side * (V.trackX + 0.26), -0.06, z], tank.hull);
            }
        });
    }
    // Динамическая защита на лоб корпуса — только у тяжёлого
    if (tank.variant === 'heavy') {
        for (let i = 0; i < 4; i++) {
            const bx = (i - 1.5) * HW * 0.42;
            const blk = mk(new THREE.BoxGeometry(0.42, 0.1, 0.55), mAccent, [bx, 0.44, HL * 0.66], tank.hull);
            blk.rotation.x = -0.48;
        }
    }

    // Фары с защитной решёткой, задние фонари
    const lampX = HW * 0.82;
    [-1, 1].forEach(side => {
        const lx = side * lampX;
        const l = mk(new THREE.CylinderGeometry(0.11, 0.13, 0.12, 10), mLamp, [lx, 0.28, HL * 0.84], tank.hull);
        l.rotation.x = Math.PI / 2;
        [-0.08, 0, 0.08].forEach(off => mk(new THREE.BoxGeometry(0.03, 0.24, 0.03), mDarkSteel, [lx + off, 0.28, HL * 0.84 + 0.09], tank.hull));
        mk(new THREE.BoxGeometry(0.28, 0.1, 0.07), mTail, [lx * 1.1, 0.24, -HL * 0.99], tank.hull);
    });
    // Настоящий луч фар — только у игрока (один спот без тени, в дождь виден)
    if (tank.isPlayer) {
        const beam = new THREE.SpotLight(0xffe6b0, 1.6, 30, 0.52, 0.65, 1.4);
        beam.position.set(0, 0.35, HL * 0.9);
        const beamTarget = new THREE.Object3D();
        beamTarget.position.set(0, -0.4, 14);
        tank.hull.add(beamTarget);
        beam.target = beamTarget;
        tank.hull.add(beam);
    }

    // Гусеницы: лента с траками (track-текстура), катки и ведущие колёса по варианту
    const TL = V.trackL / 3.12;
    const trackShape = new THREE.Shape();
    trackShape.moveTo(-1.28 * TL, -0.52); trackShape.lineTo(1.28 * TL, -0.52); trackShape.lineTo(1.56 * TL, -0.22);
    trackShape.lineTo(1.48 * TL, -0.02); trackShape.lineTo(-1.48 * TL, -0.02); trackShape.lineTo(-1.56 * TL, -0.22); trackShape.closePath();
    const trackHole = new THREE.Path();
    trackHole.moveTo(-1.24 * TL, -0.45); trackHole.lineTo(1.24 * TL, -0.45); trackHole.lineTo(1.46 * TL, -0.21);
    trackHole.lineTo(1.40 * TL, -0.09); trackHole.lineTo(-1.40 * TL, -0.09); trackHole.lineTo(-1.46 * TL, -0.21); trackHole.closePath();
    trackShape.holes.push(trackHole);
    const trackGeo = new THREE.ExtrudeGeometry(trackShape, { depth: 0.38, bevelEnabled: false });
    trackGeo.translate(0, 0, -0.19);
    trackGeo.rotateY(-Math.PI / 2);

    const wheelR = 0.23 * (V.hullW / 1.66);
    tank.wheels = []; tank.trackPads = []; tank.tailMat = mTail; // v93: пады по бортам + стоп-сигналы
    [-1, 1].forEach(side => {
        const tx = side * V.trackX;
        mk(trackGeo, mTrack, [tx, 0, 0], tank.hull);
        [-0.37, -0.185, 0, 0.185, 0.37].forEach(fz => {
            const w = mk(new THREE.CylinderGeometry(wheelR, wheelR, 0.36, 14), mMudParts, [tx, -0.52 + wheelR, fz * V.trackL], tank.hull);
            w.rotation.z = Math.PI / 2;
            mk(new THREE.CylinderGeometry(0.11, 0.11, 0.4, 8), mAccent, [0, 0, 0], w);
            tank.wheels.push(w); w.userData.side = side; w.userData.radius = wheelR; // v93: каток знает борт и радиус
        });
        [-0.455, 0.455].forEach(fz => {
            const sp = mk(new THREE.CylinderGeometry(wheelR * 0.92, wheelR * 0.92, 0.36, 10), mDarkSteel, [tx, -0.18, fz * V.trackL], tank.hull);
            sp.rotation.z = Math.PI / 2;
            tank.wheels.push(sp); sp.userData.side = side; sp.userData.radius = wheelR * 0.92; // v93
        });
        { // v93: пады этого борта по контуру ленты
            const path = buildTrackPath(TL); const pitch = 0.17;
            const pads = new THREE.InstancedMesh(trackPadGeo, mTrackPad, Math.max(24, Math.floor(path.total / pitch)));
            pads.castShadow = pads.receiveShadow = true; pads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            tank.hull.add(pads);
            const data = { mesh: pads, path, total: path.total, pitch, tx, dist: 0, side };
            tank.trackPads.push(data); updateTrackPads(data, 0, 0);
        }
    });
    tank.trackX = V.trackX;
    tank.suspOffsets = [
        new THREE.Vector3(-V.trackX, 0, V.trackL * 0.38),
        new THREE.Vector3(V.trackX, 0, V.trackL * 0.38),
        new THREE.Vector3(-V.trackX, 0, -V.trackL * 0.38),
        new THREE.Vector3(V.trackX, 0, -V.trackL * 0.38)
    ];
    tank.collideR = V.trackX + 0.68;
    tank.hitHalf = { x: V.trackX + 0.35, z: HL + 0.18 }; // ориентированный хитбокс корпуса: снаряды пробивают со всех сторон — лоб, борт, корма, башня
    tank.barrelHitR = 0.22 + 0.08 * BR; // радиус «попадания по стволу» вокруг его оси
    tank.barrelA = new THREE.Vector3(); tank.barrelB = new THREE.Vector3(); // мировые концы ствола (обновляет Tank.update)
    tank.muzzleZ = V.barrelLen + 0.23;

    // Башня по варианту
    tank.turret = new THREE.Group();
    tank.turret.position.set(0, 0.44, -0.08);
    tank.hull.add(tank.turret);

    const tShape = new THREE.Shape();
    tShape.moveTo(-0.46 * TS, 0.72 * TS); tShape.lineTo(0.46 * TS, 0.72 * TS); tShape.lineTo(0.76 * TS, 0.24 * TS);
    tShape.lineTo(0.68 * TS, -0.68 * TS); tShape.lineTo(0.36 * TS, -0.92 * TS); tShape.lineTo(-0.36 * TS, -0.92 * TS);
    tShape.lineTo(-0.68 * TS, -0.68 * TS); tShape.lineTo(-0.76 * TS, 0.24 * TS); tShape.closePath();
    const turretGeo = new THREE.ExtrudeGeometry(tShape, {
        depth: 0.44 * TS, bevelEnabled: true, bevelSegments: 3, steps: 1, bevelSize: 0.12 * TS, bevelThickness: 0.12 * TS
    });
    turretGeo.rotateX(Math.PI / 2);
    mk(turretGeo, mArmor, [0, 0.52, 0], tank.turret);

    // Командирская башенка с люком и перископами, люк заряжающего
    mk(new THREE.CylinderGeometry(0.26 * TS, 0.29 * TS, 0.17 * TS, 14), mAccent, [-0.28 * TS, 0.66 * TS, -0.25 * TS], tank.turret);
    mk(new THREE.CylinderGeometry(0.24 * TS, 0.24 * TS, 0.05, 14), mArmor, [-0.28 * TS, 0.77 * TS, -0.25 * TS], tank.turret);
    mk(new THREE.CylinderGeometry(0.18 * TS, 0.2 * TS, 0.08, 12), mBarrel, [0.28 * TS, 0.64 * TS, -0.2 * TS], tank.turret);
    [-0.16, 0.16].forEach(off => mk(new THREE.BoxGeometry(0.18 * TS, 0.1 * TS, 0.12), mGlass, [off * TS - 0.28 * TS, 0.72 * TS, 0.05 * TS], tank.turret));
    // Антенна, рулон брезента сзади, запасные звенья гусеницы на левом борту башни
    const ant = mk(new THREE.CylinderGeometry(0.012, 0.022, 1.35 * TS, 6), mSteel, [-0.42 * TS, 1.2 * TS, -0.78 * TS], tank.turret);
    ant.rotation.z = 0.07;
    const tarp = mk(new THREE.CylinderGeometry(0.13 * TS, 0.13 * TS, 0.9 * TS, 10), mMudParts, [0.05 * TS, 0.58 * TS, -0.74 * TS], tank.turret);
    tarp.rotation.z = Math.PI / 2;
    for (let i = 0; i < 4; i++) {
        mk(new THREE.BoxGeometry(0.06, 0.17 * TS, 0.3 * TS), mTrack, [-0.79 * TS, 0.4 * TS, (-0.45 + i * 0.3) * TS], tank.turret);
    }
    // Блоки динамической защиты на скулах башни — тяжёлый вариант
    if (tank.variant === 'heavy') {
        [-1, 1].forEach(side => {
            const blk = mk(new THREE.BoxGeometry(0.34 * TS, 0.2 * TS, 0.09), mAccent, [side * 0.52 * TS, 0.48 * TS, 0.6 * TS], tank.turret);
            blk.rotation.x = -0.42;
            blk.rotation.y = side * 0.25;
        });
    }
    // Бортовой номер/метка варианта — краска, двусторонняя
    if (tank.mark) {
        const mc = document.createElement('canvas'); mc.width = 256; mc.height = 128;
        const mg = mc.getContext('2d');
        mg.font = '900 80px Arial'; mg.textAlign = 'center'; mg.textBaseline = 'middle';
        mg.fillStyle = 'rgba(0,0,0,0.5)'; mg.fillText(tank.mark, 131, 69);
        mg.fillStyle = tank.team === 'enemy' ? '#ffd9d4' : '#eaffea'; mg.fillText(tank.mark, 128, 65);
        const markTex = new THREE.CanvasTexture(mc); markTex.encoding = THREE.sRGBEncoding;
        const mMark = new THREE.MeshStandardMaterial({ map: markTex, transparent: true, roughness: 0.8, metalness: 0.15, envMapIntensity: 0.5, polygonOffset: true, polygonOffsetFactor: -1 });
        applyAerialPerspective(mMark);
        [-1, 1].forEach(side => {
            const decal = new THREE.Mesh(new THREE.PlaneGeometry(0.85 * TS, 0.42 * TS), mMark);
            decal.position.set(side * 0.83 * TS, 0.42, -0.05);
            decal.rotation.y = side * Math.PI / 2;
            tank.turret.add(decal);
        });
    }

    tank.pivot = new THREE.Group();
    tank.pivot.position.set(0, 0.32, 0.78 * TS);
    tank.turret.add(tank.pivot);
    tank.barrel = new THREE.Group();
    tank.pivot.add(tank.barrel);

    const mantlet = mk(new THREE.CylinderGeometry(0.24 * BR, 0.27 * BR, 0.56 * TS, 12), mAccent, [0, 0, 0.06], tank.barrel);
    mantlet.rotation.x = Math.PI / 2;
    const gunTube = mk(new THREE.CylinderGeometry(0.085 * BR, 0.125 * BR, V.barrelLen, 16), mBarrel, [0, 0, V.barrelLen / 2 + 0.03], tank.barrel);
    gunTube.rotation.x = Math.PI / 2;
    [0.35, 0.6, 0.85].forEach(f => { // теплозащитные муфты ствола
        const sleeve = mk(new THREE.CylinderGeometry(0.125 * BR, 0.125 * BR, 0.18, 14), mBarrel, [0, 0, V.barrelLen * f], tank.barrel);
        sleeve.rotation.x = Math.PI / 2;
    });
    const fume = mk(new THREE.CylinderGeometry(0.135 * BR, 0.135 * BR, 0.36, 14), mBarrel, [0, 0, V.barrelLen * 0.58], tank.barrel);
    fume.rotation.x = Math.PI / 2;
    mk(new THREE.BoxGeometry(0.22 * BR, 0.17 * BR, 0.32), mDarkSteel, [0, 0, V.barrelLen + 0.07], tank.barrel); // дульный тормоз
    const bore = new THREE.Mesh(new THREE.CircleGeometry(0.06 * BR, 12), mBore); // тёмный канал ствола
    bore.position.set(0, 0, V.barrelLen + 0.235);
    tank.barrel.add(bore);
}

class Tank {
    constructor(opt) {
        const specs = variantSpecs(opt.isPlayer ? PLAYER_SPECS : BOT_SPECS, opt.variant);
        Object.assign(this, opt, { specs, hp: specs.hp, alive: true, pos: new THREE.Vector3(opt.x, 1.2, opt.z), spawn: new THREE.Vector3(opt.x, 1.2, opt.z),
            vel: new THREE.Vector3(), yawVel: 0, pitch: 0, pitchVel: 0, roll: 0, rollVel: 0, vVel: 0, respawnAt: 0,
            turretYaw: 0, barrelPitch: 0, recoil: 0, cd: 0, dustT: Math.random() * 0.1,
            aiState: 'advance', aiTimer: 0, aiGoal: new THREE.Vector3(), stuckTimer: 0, reverseTimer: 0, dodgeDir: 1 });

        this.root = new THREE.Group();
        this.root.position.copy(this.pos);
        scene.add(this.root);

        buildProceduralTank(this);

        if (!this.isPlayer) {
            const c = document.createElement('canvas'); c.width = 128; c.height = 24;
            this.hpCtx = c.getContext('2d'); this.hpTex = new THREE.CanvasTexture(c);
            const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.hpTex, transparent: true }));
            sp.position.set(0, 2.35, 0); sp.scale.set(2.6, 0.48, 1);
            this.root.add(sp); this.drawHp();
        }
    }

    drawHp() {
        if (!this.hpCtx) return;
        this.hpCtx.clearRect(0, 0, 128, 24);
        this.hpCtx.fillStyle = 'rgba(0,0,0,.55)'; this.hpCtx.fillRect(4, 4, 120, 16);
        this.hpCtx.fillStyle = this.team === 'ally' ? '#2ecc71' : '#ff4757';
        this.hpCtx.fillRect(6, 6, 116 * Math.max(0, this.hp / this.specs.hp), 12);
        this.hpTex.needsUpdate = true;
    }

    update(dt, thr, steer, target) {
        if (!this.alive) return;
        if (this.cd > 0) this.cd = Math.max(0, this.cd - dt);

        const sp = this.specs;
        const fwd = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
        const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
        let fSpd = Math.max(-sp.maxSpd * 0.55, Math.min(sp.maxSpd, this.vel.dot(fwd) + thr * sp.force * dt)) * Math.pow(0.16, dt);
        let lSpd = this.vel.dot(right) * Math.pow(0.005, dt);

        this.vel.copy(fwd).multiplyScalar(fSpd).addScaledVector(right, lSpd);
        this.yawVel += (steer * sp.turn - this.yawVel) * Math.min(1, dt * 8);
        this.yaw += this.yawVel * dt;
        this.pitchVel -= thr * 0.9 * dt;
        this.pos.x += this.vel.x * dt;
        this.pos.z += this.vel.z * dt;

        const lim = ARENA / 2 - 1.8;
        if (Math.abs(this.pos.x) > lim) { this.pos.x = Math.sign(this.pos.x) * lim; this.vel.x *= -0.3; }
        if (Math.abs(this.pos.z) > lim) { this.pos.z = Math.sign(this.pos.z) * lim; this.vel.z *= -0.3; }

        for (let o of obstacles) {
            const r = this.collideR || 1.65, minX = o.x - o.hw - r, maxX = o.x + o.hw + r, minZ = o.z - o.hd - r, maxZ = o.z + o.hd + r;
            if (this.pos.x > minX && this.pos.x < maxX && this.pos.z > minZ && this.pos.z < maxZ) {
                const pL = this.pos.x - minX, pR = maxX - this.pos.x, pT = this.pos.z - minZ, pB = maxZ - this.pos.z;
                const m = Math.min(pL, pR, pT, pB);
                if (m === pL) { this.pos.x = minX; this.vel.x = Math.min(0, this.vel.x); }
                else if (m === pR) { this.pos.x = maxX; this.vel.x = Math.max(0, this.vel.x); }
                else if (m === pT) { this.pos.z = minZ; this.vel.z = Math.min(0, this.vel.z); }
                else { this.pos.z = maxZ; this.vel.z = Math.max(0, this.vel.z); }
            }
        }

        let fy = -28, tp = 0, tr = 0;
        let inWaterNow = false;
        try { // в воде притяжение слабее + лёгкая плавучесть: танк оседает мягче и не «камнем»
            if (typeof waterInfoAt !== 'undefined') {
                const wi0 = waterInfoAt(this.pos.x, this.pos.z);
                if (wi0.depth > 0.05) { inWaterNow = true; fy = -15.5 + Math.min(6, wi0.depth * 10); }
            }
        } catch (e) { /* без воды — обычная гравитация */ }
        const eul = new THREE.Euler(this.pitch, this.yaw, this.roll, 'YXZ');
        for (let i = 0; i < 4; i++) {
            const off = (this.suspOffsets || wheelOffsets)[i], wp = off.clone().applyEuler(eul).add(this.pos);
            const comp = 0.85 - (wp.y - getGroundY(wp.x, wp.z));
            if (comp > 0) {
                const sf = Math.max(0, comp * 140 - (this.vVel - this.pitchVel * off.z + this.rollVel * off.x) * 14);
                fy += sf; tp -= sf * off.z * 0.45; tr += sf * off.x * 0.55;
            }
        }

        this.vVel = (this.vVel + fy * dt) * Math.pow(inWaterNow ? 0.12 : 0.4, dt); // в воде вертикаль гасится сильнее
        this.pos.y += this.vVel * dt;
        const gy = getGroundY(this.pos.x, this.pos.z);
        if (this.pos.y < gy + 0.52) { this.pos.y = gy + 0.52; if (this.vVel < 0) this.vVel = 0; }

        this.pitchVel = (this.pitchVel + tp * dt) * Math.pow(0.04, dt);
        this.pitch = Math.max(-0.5, Math.min(0.5, this.pitch + this.pitchVel * dt));
        this.rollVel = (this.rollVel + tr * dt) * Math.pow(0.04, dt);
        this.roll = Math.max(-0.5, Math.min(0.5, this.roll + this.rollVel * dt));
        { // v93: скорости бортов гусениц (левый/правый расходятся в повороте, на месте — навстречу)
            const trackHalf = this.trackX || (this.hitHalf ? this.hitHalf.x - 0.35 : 1.08);
            const spdL = fSpd + trackHalf * this.yawVel, spdR = fSpd - trackHalf * this.yawVel;
            this._spdL = spdL; this._spdR = spdR;
            this._slip = Math.min(1, Math.abs(lSpd) / Math.max(1, Math.abs(fSpd)) + Math.abs(this.yawVel) * 0.12);
            this.wheels.forEach(w => { const v = (w.userData.side || 0) < 0 ? spdL : spdR; w.rotation.x += v * dt / Math.max(0.05, w.userData.radius || 0.23); });
            if (this.trackPads) { updateTrackPads(this.trackPads[0], spdL, dt); updateTrackPads(this.trackPads[1], spdR, dt); }
            // v93: стоп-сигналы при торможении/смене направления + визуальное качание корпуса (прицел и хитбокс не трогаем)
            const braking = (thr < 0 && fSpd > 0.4) || (thr > 0 && fSpd < -0.4) || Math.abs(this.yawVel) > 0.9;
            if (this.tailMat) this.tailMat.emissiveIntensity += ((braking ? 1.7 : 0.15) - this.tailMat.emissiveIntensity) * Math.min(1, dt * 10); // v101
            if (this.hull) {
                const k = Math.min(1, dt * 6);
                this.hull.rotation.x += (THREE.MathUtils.clamp(-thr * 0.014, -0.02, 0.02) - this.hull.rotation.x) * k;
                this.hull.rotation.z += (THREE.MathUtils.clamp(this.yawVel * 0.012, -0.025, 0.025) - this.hull.rotation.z) * k;
            }
        }
        if (target) {
            const dx = target.x - this.pos.x, dz = target.z - this.pos.z;
            let loc = Math.atan2(dx, dz) - this.yaw;
            while (loc > Math.PI) loc -= Math.PI*2; while (loc < -Math.PI) loc += Math.PI*2;
            let diff = loc - this.turretYaw;
            while (diff > Math.PI) diff -= Math.PI*2; while (diff < -Math.PI) diff += Math.PI*2;
            const step = this.isPlayer ? Infinity : sp.turret * dt; // игроку башня доворачивается мгновенно под любым углом
            this.turretYaw += Math.abs(diff) <= step ? diff : Math.sign(diff) * step;

            const hd = Math.max(2, Math.hypot(dx, dz));
            const dropComp = 0.5 * sp.shellGrav * Math.pow(hd / sp.shellSpd, 2);
            // Башня вниз не опускается — КРОМЕ прицела игрока: там цель ниже дула
            // иначе недостижима (прицел физически не мог опуститься ниже горизонта).
            const dpMaxDown = (this.isPlayer && sniper) ? 0.68 : 0;
            const dp = this.isPlayer
                ? Math.max(-0.85, Math.min(dpMaxDown, -Math.atan2((target.y - (this.pos.y + 0.76)) + dropComp, hd) - this.pitch * Math.cos(this.turretYaw)))
                : Math.max(-0.48, Math.min(0, -Math.atan2((target.y - (this.pos.y + 0.76)) + dropComp, hd) - this.pitch * Math.cos(this.turretYaw)));
            this.barrelPitch += (dp - this.barrelPitch) * Math.min(1, dt * (this.isPlayer ? 20 : 6)); // ствол игрока следует за прицелом почти сразу
        }

        if (this.barrelPitch > 0 && !(this.isPlayer && sniper)) this.barrelPitch = 0; // без прицела ствол вниз не опускается; в прицеле — можно
        this.recoil *= Math.pow(0.005, dt);
        this.barrel.position.z = -this.recoil;
        this.root.position.copy(this.pos);
        this.root.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');
        this.turret.rotation.y = this.turretYaw;
        this.pivot.rotation.x = this.barrelPitch;
        // Мировые концы ствола для хит-теста снарядов: ствол торчит за корпус —
        // по нему тоже должно попадать (см. shellHitsTank в game.js).
        this.barrel.updateWorldMatrix(true, false);
        this.barrelA.set(0, 0, 0.15); this.barrel.localToWorld(this.barrelA);
        this.barrelB.set(0, 0, this.muzzleZ || 2.28); this.barrel.localToWorld(this.barrelB);
    }

    shoot() {
        if (!this.alive || this.cd > 0 || (typeof paused !== 'undefined' && paused)) return; // на паузе огонь не работает
        const sp = this.specs;
        this.cd = sp.reload; this.recoil = 0.42;
        this.root.updateMatrixWorld();
        const mzl = new THREE.Vector3(0, 0, this.muzzleZ || 2.28), br = new THREE.Vector3(0, 0, 0);
        this.barrel.localToWorld(mzl); this.barrel.localToWorld(br);
        const dir = new THREE.Vector3().subVectors(mzl, br).normalize();

        this.pitchVel -= Math.cos(this.turretYaw) * 3.2;
        this.rollVel  -= Math.sin(this.turretYaw) * 3.2;
        this.vel.addScaledVector(dir, -2.2);

        // Гарантированное попадание — только у игрока и только по захваченной в прицеле цели:
        // первый выстрел целится в точку упреждения, дальше снаряд сам подруливает (см. game.js).
        let homingTank = null;
        if (this.isPlayer && typeof reticleLockTank !== 'undefined' && reticleLockTank && reticleLockTank.alive && reticleLockTank.team !== this.team) {
            homingTank = reticleLockTank;
            const tp = homingTank.pos.clone(); tp.y += 0.9;
            let flight = mzl.distanceTo(tp) / sp.shellSpd;
            for (let i = 0; i < 2; i++) {
                const aim = tp.clone().addScaledVector(homingTank.vel, flight);
                aim.y += 0.5 * sp.shellGrav * flight * flight; // на падение снаряда за время полёта
                dir.subVectors(aim, mzl).normalize();
                flight = mzl.distanceTo(aim) / sp.shellSpd;
            }
        }
        else if (this.isPlayer && typeof currentAimPt !== 'undefined' && currentAimPt && currentAimPt.lengthSq() > 0) {
            // Без снайпера снаряд стабильно уходил выше точки прицела (высота пивота
            // в формуле наведения башни выдуманная): сводим выстрел точно в точку
            // луча камеры с компенсацией падения снаряда — куда прицел, туда летит.
            let flight = mzl.distanceTo(currentAimPt) / sp.shellSpd;
            for (let i = 0; i < 2; i++) {
                const aim = currentAimPt.clone();
                aim.y += 0.5 * sp.shellGrav * flight * flight;
                dir.subVectors(aim, mzl).normalize();
                flight = mzl.distanceTo(aim) / sp.shellSpd;
            }
        }
        spawnMuzzleFlash(mzl, dir);
        const sMesh = makeShellMesh(); // v91: снаряд-«пуля» вместо шарика
        sMesh.position.copy(mzl); scene.add(sMesh);
        shells.push({ mesh: sMesh, vel: dir.multiplyScalar(sp.shellSpd), grav: sp.shellGrav, dmg: sp.dmg, owner: this, life: sp.shellLife, homing: homingTank, speed: sp.shellSpd, tracerMat: sMesh.userData.tracerMat, dist: 0 }); // v92: dist — пройденный путь для задержки зажигания трассера
        sMesh.lookAt(mzl.x + dir.x, mzl.y + dir.y, mzl.z + dir.z); // нос по вектору полёта с первого кадра (дальше — в game.js)
        spawnParticles(mzl, 0xffffff, 6, 3);
    }

    damage(amt, attacker) {
        if (!this.alive) return;
        this.lastHitAt = performance.now(); // бот-«трусишка» услышит попадание и дёрнется/убежит
        this.hp -= amt;
        if (this.isPlayer) updateHUD(); else this.drawHp();
        if (!this.isPlayer && attacker) {
            this.aiTimer = 0;
            this.dodgeDir = Math.random() > 0.5 ? 1 : -1;
        }
        if (this.hp <= 0) {
            this.hp = 0; this.alive = false; this.root.visible = false; this.respawnAt = performance.now() + (this.isPlayer ? 3000 : 5000); // возрождение: игрок быстрее ботов
            spawnParticles(this.pos, this.color, 24, 8); spawnParticles(this.pos, 0xff9f43, 14, 6);
            spawnExplosion(this.pos, 1.6);
            updateDots(); checkEnd();
        }
    }

    reset() {
        this.pos.copy(this.spawn); this.vel.set(0,0,0); this.yaw = this.spawnYaw;
        this.yawVel = this.pitch = this.roll = this.turretYaw = this.barrelPitch = this.cd = 0;
        this.aiTimer = 0; this.stuckTimer = 0; this.reverseTimer = 0;
        this.hp = this.specs.hp; this.alive = true; this.root.visible = true; this.respawnAt = 0;
        if (!this.isPlayer) this.drawHp();
    }
}
