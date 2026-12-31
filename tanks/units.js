// Boom Tanks — создание боевых машин (3 на 3).
// Классические скрипты с общей областью видимости: порядок тегов в boom-tanks.html важен, не переставлять.
const player = new Tank({ isPlayer: true, team: 'ally', variant: 'standard', mark: '01', color: 0x3b6e52, accent: 0x264735, x: 0, z: 72, yaw: Math.PI, spawnYaw: Math.PI });
const allies = [
    player,
    new Tank({ team: 'ally', variant: 'heavy', mark: '02', color: 0x2f5240, accent: 0x1e3529, x: -26, z: 72, yaw: Math.PI, spawnYaw: Math.PI }),
    new Tank({ team: 'ally', variant: 'light', mark: '03', color: 0x41705d, accent: 0x274a3a, x: 26, z: 72, yaw: Math.PI, spawnYaw: Math.PI })
];
const enemies = [
    new Tank({ team: 'enemy', variant: 'standard', mark: '11', color: 0x9c423b, accent: 0x6b2b26, x: 0, z: -72, yaw: 0, spawnYaw: 0 }),
    new Tank({ team: 'enemy', variant: 'heavy', mark: '12', color: 0x8a3630, accent: 0x5c231e, x: -26, z: -72, yaw: 0, spawnYaw: 0 }),
    new Tank({ team: 'enemy', variant: 'light', mark: '13', color: 0xa84a41, accent: 0x74322b, x: 26, z: -72, yaw: 0, spawnYaw: 0 })
];
const allTanks = [...allies, ...enemies];
spawnBlocks();
