// Boom Tanks — создание боевых машин (3 на 3).
// Классические скрипты с общей областью видимости: порядок тегов в boom-tanks.html важен, не переставлять.
const player = new Tank({ isPlayer: true, team: 'ally', color: 0x3b6e52, accent: 0x264735, x: 0, z: 72, yaw: Math.PI, spawnYaw: Math.PI });
const allies = [
    player,
    new Tank({ team: 'ally', color: 0x366958, accent: 0x224539, x: -26, z: 72, yaw: Math.PI, spawnYaw: Math.PI }),
    new Tank({ team: 'ally', color: 0x366958, accent: 0x224539, x: 26, z: 72, yaw: Math.PI, spawnYaw: Math.PI })
];
const enemies = [
    new Tank({ team: 'enemy', color: 0x9c423b, accent: 0x6b2b26, x: 0, z: -72, yaw: 0, spawnYaw: 0 }),
    new Tank({ team: 'enemy', color: 0x9c423b, accent: 0x6b2b26, x: -26, z: -72, yaw: 0, spawnYaw: 0 }),
    new Tank({ team: 'enemy', color: 0x9c423b, accent: 0x6b2b26, x: 26, z: -72, yaw: 0, spawnYaw: 0 })
];
const allTanks = [...allies, ...enemies];
spawnBlocks();
