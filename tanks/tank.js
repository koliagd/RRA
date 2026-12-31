// Boom Tanks — модель танка и класс Tank.
// Классические скрипты с общей областью видимости: порядок тегов в boom-tanks.html важен, не переставлять.
// Темп боя: перезарядка длиннее, снаряды медленнее и легче по урону, башни поворачиваются
// спокойнее — перестрелки тянутся дольше и дают время уклониться. Ходовые качества
// (force/maxSpd/turn) специально не трогаем: медленнее стал геймплей, а не танки.
const BOT_SPECS = { hp: 100, dmg: 20, reload: 2.25, force: 19.5, maxSpd: 10.5, turn: 1.85, turret: 1.9, shellSpd: 62, shellGrav: 4.4, shellLife: 3.6 };
const PLAYER_SPECS = { hp: 120, dmg: 24, reload: 1.85, force: 21.2, maxSpd: 11.4, turn: 2.0, turret: 2.3, shellSpd: 66, shellGrav: 4.2, shellLife: 3.6 };
const wheelOffsets = [new THREE.Vector3(-1.05,0,1.35), new THREE.Vector3(1.05,0,1.35), new THREE.Vector3(-1.05,0,-1.35), new THREE.Vector3(1.05,0,-1.35)];

// --- ГРЯЗНАЯ МАТОВАЯ PBR-МОДЕЛЬ ТАНКА ---
function buildProceduralTank(tank) {
    const armorMaps = createPBRMaps('armor', tank.color, tank.accent);
    const mArmor = new THREE.MeshStandardMaterial({
        map: armorMaps.map,
        bumpMap: armorMaps.bumpMap,
        bumpScale: 0.075,
        roughnessMap: armorMaps.roughnessMap,
        roughness: 0.92,
        metalness: 0.14,
        envMapIntensity: 0.45
    });
    const mAccent = new THREE.MeshStandardMaterial({ color: tank.accent, roughness: 0.88, metalness: 0.16, envMapIntensity: 0.45 });
    const mMudParts = new THREE.MeshStandardMaterial({ color: 0x4f3f2d, roughness: 0.96, metalness: 0.05, envMapIntensity: 0.35 });
    const mSteel = new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.72, metalness: 0.45, envMapIntensity: 0.55 });
    const mRubber = new THREE.MeshStandardMaterial({ color: 0x26211c, roughness: 0.96, metalness: 0.04, envMapIntensity: 0.3 });
    [mArmor, mAccent, mMudParts, mSteel, mRubber].forEach(applyAerialPerspective);

    const mk = (geo, m, p, parent) => {
        const mesh = new THREE.Mesh(geo, m);
        mesh.position.set(...p);
        mesh.castShadow = mesh.receiveShadow = true;
        parent.add(mesh);
        return mesh;
    };

    const hullShape = new THREE.Shape();
    hullShape.moveTo(-1.58, -0.18); hullShape.lineTo(1.32, -0.18); hullShape.lineTo(1.66, 0.06);
    hullShape.lineTo(0.88, 0.42); hullShape.lineTo(-1.42, 0.42); hullShape.lineTo(-1.66, 0.14);
    hullShape.closePath();

    const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
        depth: 1.66, bevelEnabled: true, bevelSegments: 2, steps: 1, bevelSize: 0.06, bevelThickness: 0.06
    });
    hullGeo.translate(0, 0, -0.83);
    hullGeo.rotateY(-Math.PI / 2);
    tank.hull = mk(hullGeo, mArmor, [0, 0, 0], tank.root);

    [-1.08, 1.08].forEach(sx => {
        mk(new THREE.BoxGeometry(0.46, 0.08, 3.18), mMudParts, [sx, 0.18, -0.02], tank.hull);
        mk(new THREE.BoxGeometry(0.05, 0.22, 2.85), mArmor, [sx + Math.sign(sx) * 0.21, 0.06, -0.04], tank.hull);
        mk(new THREE.BoxGeometry(0.48, 0.24, 0.08), mMudParts, [sx, 0.04, 1.56], tank.hull);
        mk(new THREE.BoxGeometry(0.48, 0.24, 0.08), mMudParts, [sx, 0.04, -1.58], tank.hull);
    });

    [-0.48, 0.48].forEach(bx => {
        const drum = mk(new THREE.CylinderGeometry(0.18, 0.18, 0.62, 12), mAccent, [bx, 0.48, -1.32], tank.hull);
        drum.rotation.z = Math.PI / 2;
    });

    const mLamp = new THREE.MeshStandardMaterial({ color: 0xfff200, emissive: 0xffeaa7, emissiveIntensity: 2.6, roughness: 0.35 });
    const mTail = new THREE.MeshStandardMaterial({ color: 0xff3f34, emissive: 0xff3f34, emissiveIntensity: 1.9, roughness: 0.4 });
    [-0.68, 0.68].forEach(lx => {
        const l = mk(new THREE.CylinderGeometry(0.11, 0.13, 0.12, 10), mLamp, [lx, 0.28, 1.38], tank.hull);
        l.rotation.x = Math.PI / 2;
        mk(new THREE.BoxGeometry(0.28, 0.1, 0.07), mTail, [lx * 1.1, 0.24, -1.62], tank.hull);
    });

    const trackShape = new THREE.Shape();
    trackShape.moveTo(-1.28, -0.52); trackShape.lineTo(1.28, -0.52); trackShape.lineTo(1.56, -0.22);
    trackShape.lineTo(1.48, -0.02); trackShape.lineTo(-1.48, -0.02); trackShape.lineTo(-1.56, -0.22); trackShape.closePath();

    const trackHole = new THREE.Path();
    trackHole.moveTo(-1.24, -0.45); trackHole.lineTo(1.24, -0.45); trackHole.lineTo(1.46, -0.21);
    trackHole.lineTo(1.40, -0.09); trackHole.lineTo(-1.40, -0.09); trackHole.lineTo(-1.46, -0.21); trackHole.closePath();
    trackShape.holes.push(trackHole);

    const trackGeo = new THREE.ExtrudeGeometry(trackShape, { depth: 0.38, bevelEnabled: false });
    trackGeo.translate(0, 0, -0.19);
    trackGeo.rotateY(-Math.PI / 2);

    tank.wheels = [];
    [-1.08, 1.08].forEach(tx => {
        mk(trackGeo, mRubber, [tx, 0, 0], tank.hull);
        [-1.15, -0.58, 0, 0.58, 1.15].forEach(wz => {
            const w = mk(new THREE.CylinderGeometry(0.23, 0.23, 0.36, 12), mMudParts, [tx, -0.29, wz], tank.hull);
            w.rotation.z = Math.PI / 2;
            mk(new THREE.CylinderGeometry(0.11, 0.11, 0.38, 8), mAccent, [0, 0, 0], w);
            tank.wheels.push(w);
        });
        [-1.42, 1.42].forEach(sz => {
            const sp = mk(new THREE.CylinderGeometry(0.21, 0.21, 0.36, 10), mSteel, [tx, -0.18, sz], tank.hull);
            sp.rotation.z = Math.PI / 2;
            tank.wheels.push(sp);
        });
    });

    tank.turret = new THREE.Group();
    tank.turret.position.set(0, 0.44, -0.08);
    tank.hull.add(tank.turret);

    const tShape = new THREE.Shape();
    tShape.moveTo(-0.46, 0.72); tShape.lineTo(0.46, 0.72); tShape.lineTo(0.76, 0.24);
    tShape.lineTo(0.68, -0.68); tShape.lineTo(0.36, -0.92); tShape.lineTo(-0.36, -0.92);
    tShape.lineTo(-0.68, -0.68); tShape.lineTo(-0.76, 0.24); tShape.closePath();

    const turretGeo = new THREE.ExtrudeGeometry(tShape, {
        depth: 0.44, bevelEnabled: true, bevelSegments: 3, steps: 1, bevelSize: 0.12, bevelThickness: 0.12
    });
    turretGeo.rotateX(Math.PI / 2);
    mk(turretGeo, mArmor, [0, 0.52, 0], tank.turret);

    mk(new THREE.CylinderGeometry(0.24, 0.28, 0.16, 14), mAccent, [-0.28, 0.68, -0.25], tank.turret);
    mk(new THREE.CylinderGeometry(0.18, 0.2, 0.08, 12), mSteel, [0.28, 0.65, -0.2], tank.turret);
    mk(new THREE.CylinderGeometry(0.012, 0.022, 1.35, 6), mSteel, [-0.42, 1.25, -0.78], tank.turret);

    tank.pivot = new THREE.Group();
    tank.pivot.position.set(0, 0.32, 0.78);
    tank.turret.add(tank.pivot);
    tank.barrel = new THREE.Group();
    tank.pivot.add(tank.barrel);

    const mantlet = mk(new THREE.CylinderGeometry(0.24, 0.26, 0.56, 12), mAccent, [0, 0, 0.06], tank.barrel);
    mantlet.rotation.z = Math.PI / 2;
    const gunTube = mk(new THREE.CylinderGeometry(0.085, 0.125, 2.05, 14), mArmor, [0, 0, 1.05], tank.barrel);
    gunTube.rotation.x = Math.PI / 2;
    const fume = mk(new THREE.CylinderGeometry(0.135, 0.135, 0.36, 14), mSteel, [0, 0, 1.18], tank.barrel);
    fume.rotation.x = Math.PI / 2;
    mk(new THREE.BoxGeometry(0.22, 0.17, 0.32), mRubber, [0, 0, 2.12], tank.barrel);
}

class Tank {
    constructor(opt) {
        const specs = opt.isPlayer ? PLAYER_SPECS : BOT_SPECS;
        Object.assign(this, opt, { specs, hp: specs.hp, alive: true, pos: new THREE.Vector3(opt.x, 1.2, opt.z), spawn: new THREE.Vector3(opt.x, 1.2, opt.z),
            vel: new THREE.Vector3(), yawVel: 0, pitch: 0, pitchVel: 0, roll: 0, rollVel: 0, vVel: 0,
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
            const r = 1.65, minX = o.x - o.hw - r, maxX = o.x + o.hw + r, minZ = o.z - o.hd - r, maxZ = o.z + o.hd + r;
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
        const eul = new THREE.Euler(this.pitch, this.yaw, this.roll, 'YXZ');
        for (let i = 0; i < 4; i++) {
            const off = wheelOffsets[i], wp = off.clone().applyEuler(eul).add(this.pos);
            const comp = 0.85 - (wp.y - getGroundY(wp.x, wp.z));
            if (comp > 0) {
                const sf = Math.max(0, comp * 140 - (this.vVel - this.pitchVel * off.z + this.rollVel * off.x) * 14);
                fy += sf; tp -= sf * off.z * 0.45; tr += sf * off.x * 0.55;
            }
        }

        this.vVel = (this.vVel + fy * dt) * Math.pow(0.4, dt);
        this.pos.y += this.vVel * dt;
        const gy = getGroundY(this.pos.x, this.pos.z);
        if (this.pos.y < gy + 0.52) { this.pos.y = gy + 0.52; if (this.vVel < 0) this.vVel = 0; }

        this.pitchVel = (this.pitchVel + tp * dt) * Math.pow(0.04, dt);
        this.pitch = Math.max(-0.5, Math.min(0.5, this.pitch + this.pitchVel * dt));
        this.rollVel = (this.rollVel + tr * dt) * Math.pow(0.04, dt);
        this.roll = Math.max(-0.5, Math.min(0.5, this.roll + this.rollVel * dt));
        this.wheels.forEach(w => w.rotation.x += fSpd * dt * 3.6);
        if (Math.abs(fSpd) > 4) {
            this.dustT -= dt;
            if (this.dustT <= 0) {
                this.dustT = 0.08 + Math.random() * 0.05;
                const rear = this.pos.clone().addScaledVector(fwd, -1.7);
                rear.y = getGroundY(rear.x, rear.z) + 0.35;
                spawnFxSprite(rear, { color: 0xcbb489, size: 0.85, life: 0.55, opacity: 0.26, additive: false, grow: 1.6, vel: new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.7 + Math.random() * 0.5, (Math.random() - 0.5) * 0.8) });
            }
        }

        if (target) {
            const dx = target.x - this.pos.x, dz = target.z - this.pos.z;
            let loc = Math.atan2(dx, dz) - this.yaw;
            while (loc > Math.PI) loc -= Math.PI*2; while (loc < -Math.PI) loc += Math.PI*2;
            let diff = loc - this.turretYaw;
            while (diff > Math.PI) diff -= Math.PI*2; while (diff < -Math.PI) diff += Math.PI*2;
            const step = sp.turret * dt;
            this.turretYaw += Math.abs(diff) <= step ? diff : Math.sign(diff) * step;

            const hd = Math.max(2, Math.hypot(dx, dz));
            const dropComp = 0.5 * sp.shellGrav * Math.pow(hd / sp.shellSpd, 2);
            const dp = Math.max(-0.48, Math.min(0.22, -Math.atan2((target.y - (this.pos.y + 0.76)) + dropComp, hd) - this.pitch * Math.cos(this.turretYaw)));
            this.barrelPitch += (dp - this.barrelPitch) * Math.min(1, dt * 6);
        }

        this.recoil *= Math.pow(0.005, dt);
        this.barrel.position.z = -this.recoil;
        this.root.position.copy(this.pos);
        this.root.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');
        this.turret.rotation.y = this.turretYaw;
        this.pivot.rotation.x = this.barrelPitch;
    }

    shoot() {
        if (!this.alive || this.cd > 0) return;
        const sp = this.specs;
        this.cd = sp.reload; this.recoil = 0.42;
        this.root.updateMatrixWorld();
        const mzl = new THREE.Vector3(0,0,2.28), br = new THREE.Vector3(0,0,0);
        this.barrel.localToWorld(mzl); this.barrel.localToWorld(br);
        const dir = new THREE.Vector3().subVectors(mzl, br).normalize();

        this.pitchVel -= Math.cos(this.turretYaw) * 3.2;
        this.rollVel  -= Math.sin(this.turretYaw) * 3.2;
        this.vel.addScaledVector(dir, -2.2);

        spawnMuzzleFlash(mzl, dir);
        const sMesh = new THREE.Mesh(shellGeo, shellMat);
        sMesh.position.copy(mzl); sMesh.castShadow = true; scene.add(sMesh);
        shells.push({ mesh: sMesh, vel: dir.multiplyScalar(sp.shellSpd), grav: sp.shellGrav, dmg: sp.dmg, owner: this, life: sp.shellLife });
        spawnParticles(mzl, 0xffffff, 6, 3);
    }

    damage(amt, attacker) {
        if (!this.alive) return;
        this.hp -= amt;
        if (this.isPlayer) updateHUD(); else this.drawHp();
        if (!this.isPlayer && attacker) {
            this.aiTimer = 0;
            this.dodgeDir = Math.random() > 0.5 ? 1 : -1;
        }
        if (this.hp <= 0) {
            this.hp = 0; this.alive = false; this.root.visible = false;
            spawnParticles(this.pos, this.color, 24, 8); spawnParticles(this.pos, 0xff9f43, 14, 6);
            spawnExplosion(this.pos, 1.6);
            updateDots(); checkEnd();
        }
    }

    reset() {
        this.pos.copy(this.spawn); this.vel.set(0,0,0); this.yaw = this.spawnYaw;
        this.yawVel = this.pitch = this.roll = this.turretYaw = this.barrelPitch = this.cd = 0;
        this.aiTimer = 0; this.stuckTimer = 0; this.reverseTimer = 0;
        this.hp = this.specs.hp; this.alive = true; this.root.visible = true;
        if (!this.isPlayer) this.drawHp();
    }
}
