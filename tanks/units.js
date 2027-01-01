// Boom Tanks — создание боевых машин (3 на 3).
// Классические скрипты с общей областью видимости: порядок тегов в boom-tanks.html важен, не переставлять.
const player = new Tank({ isPlayer: true, team: 'ally', variant: 'standard', mark: '01', color: 0x3b6e52, accent: 0x264735, x: 0, z: 72, yaw: Math.PI, spawnYaw: Math.PI });
const allies = [
    player,
    new Tank({ team: 'ally', variant: 'heavy', mark: '02', color: 0x2f5240, accent: 0x1e3529, x: -26, z: 72, yaw: Math.PI, spawnYaw: Math.PI }),
    new Tank({ team: 'ally', variant: 'light', mark: '03', color: 0x41705d, accent: 0x274a3a, x: 26, z: 72, yaw: Math.PI, spawnYaw: Math.PI })
];
const enemies = [
    new Tank({ team: 'enemy', variant: 'standard', mark: '11', color: 0x7e352f, accent: 0x55231e, x: 0, z: -72, yaw: 0, spawnYaw: 0 }),
    new Tank({ team: 'enemy', variant: 'heavy', mark: '12', color: 0x6f2b26, accent: 0x481c17, x: -26, z: -72, yaw: 0, spawnYaw: 0 }),
    new Tank({ team: 'enemy', variant: 'light', mark: '13', color: 0x86403a, accent: 0x5d2823, x: 26, z: -72, yaw: 0, spawnYaw: 0 })
];
const allTanks = [...allies, ...enemies];
spawnBlocks();
