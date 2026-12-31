// Boom Tanks — боты: дуэли 1 на 1, укрытия, уклонения.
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

// --- Дуэли 1 на 1: у каждого танка ровно один противник, и наоборот ---
// Раньше каждый бот сам выбирал «лучшую» цель по близости/видимости, поэтому
// все вражеские боты независимо сходились на игроке. Теперь танки разбиваются
// на взаимные пары (симметрично: противник участника — тоже он), и бот ведёт
// огонь только по своему парному противнику, пока тот жив.
const duelOpponent = new Map();

function clearBrokenDuels() {
    for (const [tank, foe] of [...duelOpponent]) {
        if (!tank.alive || !foe.alive || duelOpponent.get(foe) !== tank) duelOpponent.delete(tank);
    }
}

function clearDuelPairs() { duelOpponent.clear(); }

function getDuelOpponent(bot, foes) {
    clearBrokenDuels();
    const current = duelOpponent.get(bot);
    if (current && current.alive) return current;

    let best = null, bestScore = -Infinity;
    for (let f of foes) {
        if (!f.alive || duelOpponent.has(f)) continue; // занят в паре с кем-то ещё
        const d = bot.pos.distanceTo(f.pos);
        const score = -d + (hasLineOfSight(bot.pos, f.pos) ? 45 : 0);
        if (score > bestScore) { bestScore = score; best = f; }
    }
    if (best) {
        duelOpponent.set(bot, best);
        duelOpponent.set(best, bot); // пара взаимна: у противника тот же участник
        return best;
    }
    // Свободных противников не осталось (эндгейм: кто-то уже погиб) —
    // тогда ближайший живой, иначе матч встанет. Пара при этом не ломается:
    // его настоящий дуэль-защитник остаётся у своего противника.
    bestScore = Infinity;
    for (let f of foes) {
        if (!f.alive) continue;
        const d = bot.pos.distanceTo(f.pos);
        if (d < bestScore) { bestScore = d; best = f; }
    }
    return best;
}

function updateBot(bot, dt) {
    if (!bot.alive) return;
    const foes = bot.team === 'ally' ? enemies : allies;
    const friends = bot.team === 'ally' ? allies : enemies;

    // Только свой дуэльный противник — никаких «все на одного».
    const bestTarget = getDuelOpponent(bot, foes);
    const bestDist = bestTarget ? bot.pos.distanceTo(bestTarget.pos) : Infinity;
    const canSeeTarget = bestTarget ? hasLineOfSight(bot.pos, bestTarget.pos) : false;

    // Пугливость по доле здоровья и варианту: лёгкие трусливее и держат дистанцию,
    // тяжёлые смелее. Напуганный — убегает/прячется, паникующий (HP < 18%) — за укрытие.
    const hpFrac = bot.hp / bot.specs.hp;
    const rangeWant = bot.variant === 'light' ? 36 : bot.variant === 'heavy' ? 24 : 30;
    const terrified = hpFrac < 0.18;
    const scared = hpFrac < 0.38 && !terrified;

    if (bot.vel.length() < 1.2 && bot.reverseTimer <= 0) {
        bot.stuckTimer += dt;
        if (bot.stuckTimer > 1.1) { bot.reverseTimer = 1.0; bot.dodgeDir = Math.random() > 0.5 ? 1 : -1; bot.stuckTimer = 0; }
    } else bot.stuckTimer = Math.max(0, bot.stuckTimer - dt);

    bot.aiTimer -= dt;
    if (bot.aiTimer <= 0 || !bestTarget) {
        bot.aiTimer = terrified || scared ? 1.2 + Math.random() * 0.9 : 2.2 + Math.random() * 1.6; // напуганный решает чаще — дёргается быстрее
        if (bestTarget) {
            const recentlyHit = performance.now() - (bot.lastHitAt || 0) < 1600;
            if (terrified) {
                // Паника: прячемся за укрытием подальше от глаз врага; просидели >5 с — переезжаем в другое.
                let bestCover = null, bestScore = Infinity;
                for (let o of obstacles) {
                    const coverPos = new THREE.Vector3(o.x, 0, o.z);
                    const awayDir = new THREE.Vector3().subVectors(coverPos, bestTarget.pos).normalize();
                    const hideSpot = coverPos.clone().addScaledVector(awayDir, Math.max(o.hw, o.hd) + 4.5);
                    let score = bot.pos.distanceTo(hideSpot) + (hasLineOfSight(hideSpot, bestTarget.pos) ? 70 : 0);
                    if ((bot.hideT || 0) > 5 && hideSpot.distanceTo(bot.aiGoal) < 4) score += 50;
                    if (score < bestScore) { bestScore = score; bestCover = hideSpot; }
                }
                if (bestCover) { if (bestCover.distanceTo(bot.aiGoal) > 3) bot.hideT = 0; bot.aiGoal.copy(bestCover); }
            } else if (recentlyHit) {
                // Только что попали — резкий уход вбок перпендикулярно линии огня.
                const toEnemy = new THREE.Vector3().subVectors(bestTarget.pos, bot.pos).normalize();
                const juke = new THREE.Vector3(-toEnemy.z, 0, toEnemy.x).multiplyScalar(bot.dodgeDir * 15);
                bot.aiGoal.copy(bot.pos).add(juke);
            } else if (!canSeeTarget) {
                const toEnemy = new THREE.Vector3().subVectors(bestTarget.pos, bot.pos).normalize();
                const flankSide = new THREE.Vector3(-toEnemy.z, 0, toEnemy.x).multiplyScalar(bot.dodgeDir * 18);
                bot.aiGoal.copy(bestTarget.pos).add(flankSide);
                if (scared) { // напуганный вокруг врага не крутится — отползает по диагонали прочь
                    const away = new THREE.Vector3().subVectors(bot.pos, bestTarget.pos).normalize();
                    bot.aiGoal.addScaledVector(away, 14);
                }
            } else if (bestDist < rangeWant * (scared ? 1.3 : 0.85)) {
                const away = new THREE.Vector3().subVectors(bot.pos, bestTarget.pos).normalize();
                bot.aiGoal.copy(bot.pos).addScaledVector(away, scared ? 20 : 16);
            } else if (!scared && bestDist > rangeWant * 1.7) {
                // Подходим только на свою дистанцию — вплотную не лезем.
                const toBot = new THREE.Vector3().subVectors(bot.pos, bestTarget.pos).normalize();
                bot.aiGoal.copy(bestTarget.pos).addScaledVector(toBot, rangeWant);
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

        let enemyAiming = false;
        if (bestTarget && canSeeTarget && bestDist < 70) {
            // Башня врага смотрит прямо на нас и почти готова выстрелить — уходим из-под удара.
            const wantYaw = Math.atan2(bot.pos.x - bestTarget.pos.x, bot.pos.z - bestTarget.pos.z);
            let e = wantYaw - (bestTarget.yaw + bestTarget.turretYaw);
            while (e > Math.PI) e -= Math.PI*2; while (e < -Math.PI) e += Math.PI*2;
            enemyAiming = Math.abs(e) < 0.12 && bestTarget.cd > 0.4;
        }
        if (bestTarget && canSeeTarget && (distToGoal < 5 || enemyAiming) && bestDist < 120) {
            const enemyYaw = Math.atan2(bestTarget.pos.x - bot.pos.x, bestTarget.pos.z - bot.pos.z);
            const diamondYaw = enemyYaw + 0.6 * bot.dodgeDir;
            let diff = diamondYaw - bot.yaw;
            while (diff > Math.PI) diff -= Math.PI*2; while (diff < -Math.PI) diff += Math.PI*2;
            steer = Math.max(-1, Math.min(1, diff * 2.2));
            bot.strafeT = (bot.strafeT || 0) + dt;
            bot.hideT = 0;
            thr = Math.sin(bot.strafeT * (scared || terrified ? 2.1 : 1.3) + bot.x) * (scared || terrified ? 0.55 : 0.35); // напуганный «ромбит» быстрее и шире
        } else if (terrified && bestTarget && !canSeeTarget && distToGoal < 4) {
            bot.hideT = (bot.hideT || 0) + dt; thr = 0; steer = 0; // тихо сидим за укрытием, пока не заметят/не усидимся
        } else {
            bot.hideT = 0;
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

    if (bestTarget && canSeeTarget && bestDist < 175 && bot.cd <= 0 && aimPoint && bot.aimSeenT > (terrified ? 1.15 : scared ? 0.8 : 0.55)) { // пугливый дольше целится, прежде чем выстрелить
        const desiredTurretYaw = Math.atan2(aimPoint.x - bot.pos.x, aimPoint.z - bot.pos.z);
        const currentTurretYaw = bot.yaw + bot.turretYaw;
        let err = desiredTurretYaw - currentTurretYaw;
        while (err > Math.PI) err -= Math.PI*2; while (err < -Math.PI) err += Math.PI*2;
        if (Math.abs(err) < 0.05) { bot.shoot(); bot.aimSeenT = 0; }
    }
}
