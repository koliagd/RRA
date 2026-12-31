// Boom Tanks — боты: поиск цели, укрытия, уклонения.
// Классические скрипты с общей областью видимости: порядок тегов в boom-tanks.html важен, не переставлять.
const aiRay = new THREE.Raycaster();
const obsMeshes = obstacles.map(o => o.mesh);

function hasLineOfSight(fromPos, toPos) {
    const origin = new THREE.Vector3(fromPos.x, fromPos.y + 0.9, fromPos.z);
    const target = new THREE.Vector3(toPos.x, toPos.y + 0.9, toPos.z);
    const dir = new THREE.Vector3().subVectors(target, origin);
    const dist = dir.length();
    if (dist < 2) return true;
    dir.normalize();
    aiRay.set(origin, dir);
    aiRay.far = dist - 1.5;
    return aiRay.intersectObjects(obsMeshes, true).length === 0;
}

function updateBot(bot, dt) {
    if (!bot.alive) return;
    const foes = bot.team === 'ally' ? enemies : allies;
    const friends = bot.team === 'ally' ? allies : enemies;

    let bestTarget = null, bestScore = -Infinity, bestDist = Infinity, canSeeTarget = false;
    for (let f of foes) {
        if (!f.alive) continue;
        const d = bot.pos.distanceTo(f.pos);
        const visible = hasLineOfSight(bot.pos, f.pos);
        let score = -d + (visible ? 45 : 0) + (f.specs.hp - f.hp) * 0.45;
        if (score > bestScore) { bestScore = score; bestTarget = f; bestDist = d; canSeeTarget = visible; }
    }

    if (bot.vel.length() < 1.2 && bot.reverseTimer <= 0) {
        bot.stuckTimer += dt;
        if (bot.stuckTimer > 1.1) { bot.reverseTimer = 1.0; bot.dodgeDir = Math.random() > 0.5 ? 1 : -1; bot.stuckTimer = 0; }
    } else bot.stuckTimer = Math.max(0, bot.stuckTimer - dt);

    bot.aiTimer -= dt;
    if (bot.aiTimer <= 0 || !bestTarget) {
        bot.aiTimer = 2.2 + Math.random() * 1.6; // цели/манёвры меняем реже — бой спокойнее
        if (bestTarget) {
            if (bot.hp <= 25) {
                let bestCover = null, minCoverD = Infinity;
                for (let o of obstacles) {
                    const coverPos = new THREE.Vector3(o.x, 0, o.z);
                    const awayDir = new THREE.Vector3().subVectors(coverPos, bestTarget.pos).normalize();
                    const hideSpot = coverPos.clone().addScaledVector(awayDir, Math.max(o.hw, o.hd) + 4.5);
                    const d = bot.pos.distanceTo(hideSpot);
                    if (d < minCoverD) { minCoverD = d; bestCover = hideSpot; }
                }
                if (bestCover) bot.aiGoal.copy(bestCover);
            } else if (!canSeeTarget) {
                const toEnemy = new THREE.Vector3().subVectors(bestTarget.pos, bot.pos).normalize();
                const flankSide = new THREE.Vector3(-toEnemy.z, 0, toEnemy.x).multiplyScalar(bot.dodgeDir * 18);
                bot.aiGoal.copy(bestTarget.pos).add(flankSide);
            } else if (bestDist < 26) {
                const away = new THREE.Vector3().subVectors(bot.pos, bestTarget.pos).normalize();
                bot.aiGoal.copy(bot.pos).addScaledVector(away, 16);
            } else {
                bot.dodgeDir *= -1;
                const toEnemy = new THREE.Vector3().subVectors(bestTarget.pos, bot.pos).normalize();
                const strafe = new THREE.Vector3(-toEnemy.z, 0, toEnemy.x).multiplyScalar(bot.dodgeDir * 12);
                bot.aiGoal.copy(bot.pos).add(strafe);
            }
        } else bot.aiGoal.set((Math.random() - 0.5) * 60, 0, (Math.random() - 0.5) * 60);
        const lim = ARENA / 2 - 10;
        bot.aiGoal.x = Math.max(-lim, Math.min(lim, bot.aiGoal.x));
        bot.aiGoal.z = Math.max(-lim, Math.min(lim, bot.aiGoal.z));
    }

    let thr = 0.85, steer = 0;
    if (bot.reverseTimer > 0) {
        bot.reverseTimer -= dt; thr = -0.8; steer = bot.dodgeDir;
    } else {
        const dx = bot.aiGoal.x - bot.pos.x, dz = bot.aiGoal.z - bot.pos.z;
        const distToGoal = Math.hypot(dx, dz);

        if (bestTarget && canSeeTarget && distToGoal < 5 && bestDist < 120) {
            const enemyYaw = Math.atan2(bestTarget.pos.x - bot.pos.x, bestTarget.pos.z - bot.pos.z);
            const diamondYaw = enemyYaw + 0.6 * bot.dodgeDir;
            let diff = diamondYaw - bot.yaw;
            while (diff > Math.PI) diff -= Math.PI*2; while (diff < -Math.PI) diff += Math.PI*2;
            steer = Math.max(-1, Math.min(1, diff * 2.2));
            bot.strafeT = (bot.strafeT || 0) + dt;
            thr = Math.sin(bot.strafeT * 1.3 + bot.x) * 0.35; // медленный «ромб», без дёрганий туда-сюда
        } else {
            let desiredYaw = Math.atan2(dx, dz);
            const fwdVec = new THREE.Vector3(Math.sin(bot.yaw), 0, Math.cos(bot.yaw));
            const leftSensor = bot.pos.clone().addScaledVector(fwdVec, 6.5).add(new THREE.Vector3(Math.cos(bot.yaw)*2.2, 0, -Math.sin(bot.yaw)*2.2));
            const rightSensor = bot.pos.clone().addScaledVector(fwdVec, 6.5).add(new THREE.Vector3(-Math.cos(bot.yaw)*2.2, 0, Math.sin(bot.yaw)*2.2));

            let avoidBias = 0;
            for (let o of obstacles) {
                if (Math.abs(leftSensor.x - o.x) < o.hw + 2 && Math.abs(leftSensor.z - o.z) < o.hd + 2) avoidBias -= 1.2;
                if (Math.abs(rightSensor.x - o.x) < o.hw + 2 && Math.abs(rightSensor.z - o.z) < o.hd + 2) avoidBias += 1.2;
            }
            for (let fr of friends) {
                if (fr !== bot && fr.alive && bot.pos.distanceTo(fr.pos) < 6) {
                    const toFr = Math.atan2(fr.pos.x - bot.pos.x, fr.pos.z - bot.pos.z) - bot.yaw;
                    avoidBias -= Math.sign(Math.sin(toFr)) * 0.9;
                }
            }

            let diff = desiredYaw - bot.yaw;
            while (diff > Math.PI) diff -= Math.PI*2; while (diff < -Math.PI) diff += Math.PI*2;
            steer = Math.max(-1, Math.min(1, diff * 1.8 + avoidBias));
            thr = Math.abs(diff) > 1.2 ? 0.35 : 0.9;
        }
    }

    let aimPoint = null;
    if (bestTarget) {
        const flightTime = bestDist / bot.specs.shellSpd;
        aimPoint = bestTarget.pos.clone().addScaledVector(bestTarget.vel, flightTime * 0.85);
    }

    // Плавное руление бота: газ/руль догоняют задачу за ~0.3 с, а не меняются скачком.
    const smoothK = Math.min(1, dt * 3.5);
    bot.smoothThr = (bot.smoothThr || 0) + (thr - (bot.smoothThr || 0)) * smoothK;
    bot.smoothSteer = (bot.smoothSteer || 0) + (steer - (bot.smoothSteer || 0)) * smoothK;
    bot.update(dt, bot.smoothThr, bot.smoothSteer, aimPoint);

    // Реакция бота: цель нужно непрерывно видеть >0.55 с, пока башня довернётся
    // и «успокоится» (ошибка < 0.05) — мгновенных снайперских выстрелов больше нет.
    if (bestTarget && canSeeTarget && aimPoint) {
        if (bot.aimTarget !== bestTarget) { bot.aimTarget = bestTarget; bot.aimSeenT = 0; }
        bot.aimSeenT = (bot.aimSeenT || 0) + dt;
    } else { bot.aimTarget = null; bot.aimSeenT = 0; }

    if (bestTarget && canSeeTarget && bestDist < 175 && bot.cd <= 0 && aimPoint && bot.aimSeenT > 0.55) {
        const desiredTurretYaw = Math.atan2(aimPoint.x - bot.pos.x, aimPoint.z - bot.pos.z);
        const currentTurretYaw = bot.yaw + bot.turretYaw;
        let err = desiredTurretYaw - currentTurretYaw;
        while (err > Math.PI) err -= Math.PI*2; while (err < -Math.PI) err += Math.PI*2;
        if (Math.abs(err) < 0.05) { bot.shoot(); bot.aimSeenT = 0; }
    }
}
