// Boom Tanks — процедурные PBR-текстуры.
// Классические скрипты с общей областью видимости: порядок тегов в boom-tanks.html важен, не переставлять.
// --- ПРОЦЕДУРНЫЕ PBR-ТЕКСТУРЫ ---
function createPBRMaps(type, c1, c2) {
    const size = type === 'field' ? 512 : 256;
    const cAlb = document.createElement('canvas'), cBum = document.createElement('canvas'), cRgh = document.createElement('canvas');
    cAlb.width = cBum.width = cRgh.width = size;
    cAlb.height = cBum.height = cRgh.height = size;
    const a = cAlb.getContext('2d'), b = cBum.getContext('2d'), r = cRgh.getContext('2d');

    a.fillStyle = '#' + c1.toString(16).padStart(6, '0'); a.fillRect(0, 0, size, size);
    b.fillStyle = '#808080'; b.fillRect(0, 0, size, size);
    r.fillStyle = type === 'armor' ? '#d8d8d8' : '#ebebeb'; r.fillRect(0, 0, size, size);

    if (type === 'armor') {
        a.fillStyle = '#' + c2.toString(16).padStart(6, '0');
        for (let i = 0; i < 12; i++) {
            a.beginPath();
            a.ellipse((i * 53) % size, (i * 89) % size, 42, 22, i * 0.8, 0, Math.PI * 2);
            a.fill();
        }
        for (let i = 0; i < 520; i++) {
            const x = (i * 73) % size, y = (i * 131) % size, rad = 1.5 + (i % 7);
            a.fillStyle = i % 3 === 0 ? 'rgba(84, 66, 46, 0.58)' : (i % 3 === 1 ? 'rgba(112, 92, 66, 0.48)' : 'rgba(58, 45, 32, 0.55)');
            a.beginPath(); a.ellipse(x, y, rad * 1.4, rad * 0.85, (i % 5) * 0.6, 0, Math.PI * 2); a.fill();
            b.fillStyle = '#a6a6a6';
            b.beginPath(); b.arc(x, y, rad, 0, Math.PI * 2); b.fill();
            r.fillStyle = '#f5f5f5';
            r.beginPath(); r.arc(x, y, rad * 1.2, 0, Math.PI * 2); r.fill();
        }
        a.fillStyle = 'rgba(130, 114, 88, 0.16)';
        a.fillRect(0, 0, size, size);

        for (let i = 0; i < 70; i++) {
            const x = (i * 97) % size, y = (i * 43) % size, len = 5 + (i % 12);
            a.strokeStyle = 'rgba(175,180,175,0.18)'; a.lineWidth = 1;
            a.beginPath(); a.moveTo(x, y); a.lineTo(x + len, y + (i % 5) - 2); a.stroke();
            r.strokeStyle = '#9a9a9a'; r.lineWidth = 1;
            r.beginPath(); r.moveTo(x, y); r.lineTo(x + len, y + (i % 5) - 2); r.stroke();
        }
        for (let x = 16; x < size; x += 32) {
            b.fillStyle = '#c8c8c8'; b.beginPath(); b.arc(x, 12, 2.2, 0, Math.PI * 2); b.fill();
            b.beginPath(); b.arc(x, size - 12, 2.2, 0, Math.PI * 2); b.fill();
        }
    } else if (type === 'wood') {
        const logs = 8, lh = size / logs;
        for (let i = 0; i < logs; i++) {
            const y = i * lh;
            const gradA = a.createLinearGradient(0, y, 0, y + lh);
            gradA.addColorStop(0, '#5a3a22'); gradA.addColorStop(0.5, '#8c5e3c'); gradA.addColorStop(1, '#4a2e19');
            a.fillStyle = gradA; a.fillRect(0, y, size, lh);

            const gradB = b.createLinearGradient(0, y, 0, y + lh);
            gradB.addColorStop(0, '#181818'); gradB.addColorStop(0.5, '#f0f0f0'); gradB.addColorStop(1, '#181818');
            b.fillStyle = gradB; b.fillRect(0, y, size, lh);

            a.strokeStyle = 'rgba(40,22,10,0.28)'; a.lineWidth = 1;
            for (let k = 0; k < 5; k++) {
                a.beginPath(); a.moveTo(0, y + 4 + k * 5);
                a.bezierCurveTo(85, y + 2 + k * 5, 170, y + 7 + k * 5, size, y + 4 + k * 5);
                a.stroke();
            }
        }
    } else if (type === 'roof') {
        const rows = 8, rh = size / rows;
        for (let row = 0; row < rows; row++) {
            const y = row * rh;
            const grad = a.createLinearGradient(0, y, 0, y + rh);
            grad.addColorStop(0, '#684a38');
            grad.addColorStop(0.85, '#543a2b');
            grad.addColorStop(1, '#362319');
            a.fillStyle = grad;
            a.fillRect(0, y, size, rh);

            const bGrad = b.createLinearGradient(0, y, 0, y + rh);
            bGrad.addColorStop(0, '#b5b5b5');
            bGrad.addColorStop(0.85, '#787878');
            bGrad.addColorStop(1, '#303030');
            b.fillStyle = bGrad;
            b.fillRect(0, y, size, rh);

            r.fillStyle = row % 2 === 0 ? '#cfcfcf' : '#dcdcdc';
            r.fillRect(0, y, size, rh);

            const cols = 8, cw = size / cols;
            const offset = (row % 2) * (cw * 0.5);
            for (let col = -1; col <= cols; col++) {
                const x = col * cw + offset;
                a.fillStyle = 'rgba(28, 16, 10, 0.38)';
                a.fillRect(x, y, 2, rh);
                b.fillStyle = '#454545';
                b.fillRect(x, y, 2, rh);
                a.strokeStyle = 'rgba(35, 20, 12, 0.16)';
                a.lineWidth = 1;
                a.beginPath(); a.moveTo(x + cw * 0.35, y + 2); a.lineTo(x + cw * 0.35, y + rh - 2); a.stroke();
            }
        }
    } else if (type === 'field') {
        let seed = 1337;
        const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

        const baseColors = ['rgba(118, 98, 70, 0.34)', 'rgba(96, 118, 56, 0.32)', 'rgba(136, 114, 82, 0.28)', 'rgba(82, 102, 46, 0.3)'];
        for (let i = 0; i < 500; i++) {
            const cx = rand() * size, cy = rand() * size, rad = 14 + rand() * 34;
            a.fillStyle = baseColors[i % baseColors.length];
            a.beginPath();
            a.ellipse(cx, cy, rad, rad * (0.6 + rand() * 0.5), rand() * Math.PI, 0, Math.PI * 2);
            a.fill();
        }

        for (let i = 0; i < 9000; i++) {
            const gx = rand() * size, gy = rand() * size, gr = 0.8 + rand() * 1.8;
            a.fillStyle = i % 3 === 0 ? 'rgba(92, 74, 52, 0.42)' : (i % 3 === 1 ? 'rgba(148, 128, 96, 0.36)' : 'rgba(68, 54, 38, 0.4)');
            a.fillRect(gx, gy, gr, gr);
            const bv = 70 + Math.floor(rand() * 140);
            b.fillStyle = `rgb(${bv},${bv},${bv})`;
            b.fillRect(gx, gy, gr, gr);
        }

        const bladePalette = ['#5e7d38', '#739144', '#869e4e', '#4d692c', '#9aa656', '#7d7846'];
        for (let i = 0; i < 9500; i++) {
            const x = rand() * size;
            const y = rand() * size;
            const len = 4 + rand() * 9;
            const tilt = (rand() - 0.5) * 7;
            const col = bladePalette[Math.floor(rand() * bladePalette.length)];
            const bVal = 100 + Math.floor(rand() * 120);

            for (let ox of [0, x < 14 ? size : (x > size - 14 ? -size : 0)]) {
                for (let oy of [0, y < 14 ? size : (y > size - 14 ? -size : 0)]) {
                    if (ox !== 0 && oy !== 0) continue;
                    const px = x + ox, py = y + oy;

                    a.strokeStyle = col;
                    a.lineWidth = 0.8 + rand() * 1.0;
                    a.beginPath();
                    a.moveTo(px, py);
                    a.quadraticCurveTo(px + tilt * 0.5, py - len * 0.5, px + tilt, py - len);
                    a.stroke();

                    b.strokeStyle = `rgb(${bVal},${bVal},${bVal})`;
                    b.lineWidth = 1.1;
                    b.beginPath();
                    b.moveTo(px, py);
                    b.lineTo(px + tilt, py - len);
                    b.stroke();
                }
            }
        }
    }

    const map = new THREE.CanvasTexture(cAlb); map.encoding = THREE.sRGBEncoding;
    const bumpMap = new THREE.CanvasTexture(cBum);
    const roughnessMap = new THREE.CanvasTexture(cRgh);
    [map, bumpMap, roughnessMap].forEach(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; });
    return { map, bumpMap, roughnessMap };
}

const fieldMaps = createPBRMaps('field', 0x7a8a4c, 0x8c7356);
[fieldMaps.map, fieldMaps.bumpMap, fieldMaps.roughnessMap].forEach(t => t.repeat.set(34, 34));
const woodMaps = createPBRMaps('wood', 0x8c5e3c, 0x5a3a22);
const roofMaps = createPBRMaps('roof', 0x5c4033, 0x3e2a20);
[roofMaps.map, roofMaps.bumpMap, roofMaps.roughnessMap].forEach(t => t.repeat.set(2.5, 2));
