// Boom Tanks — процедурные PBR-текстуры.
// Классические скрипты с общей областью видимости: порядок тегов в boom-tanks.html важен, не переставлять.
// --- ПРОЦЕДУРНЫЕ PBR-ТЕКСТУРЫ ---
function createPBRMaps(type, c1, c2) {
    const size = type === 'field' ? 512 : (type === 'armor' ? 384 : 256); // v96: броня — крупнее холст, камуфляж мельче
    const cAlb = document.createElement('canvas'), cBum = document.createElement('canvas'), cRgh = document.createElement('canvas'), cMet = document.createElement('canvas');
    cAlb.width = cBum.width = cRgh.width = cMet.width = size;
    cAlb.height = cBum.height = cRgh.height = cMet.height = size;
    const a = cAlb.getContext('2d'), b = cBum.getContext('2d'), r = cRgh.getContext('2d'), m = cMet.getContext('2d');

    a.fillStyle = '#' + c1.toString(16).padStart(6, '0'); a.fillRect(0, 0, size, size);
    b.fillStyle = '#808080'; b.fillRect(0, 0, size, size);
    r.fillStyle = type === 'armor' ? '#e6e6e6' : '#ebebeb'; // v96: матовее r.fillRect(0, 0, size, size);
    // Металличность: крашеная броня — почти диэлектрик, голый металл на сколах/царапинах — яркий.
    m.fillStyle = type === 'armor' ? '#2e2e2e' : (type === 'track' ? '#555555' : '#141414'); m.fillRect(0, 0, size, size);

    if (type === 'armor') {
        a.fillStyle = '#' + c2.toString(16).padStart(6, '0');
        for (let i = 0; i < 12; i++) {
            a.beginPath();
            a.ellipse((i * 53) % size, (i * 89) % size, 42, 22, i * 0.8, 0, Math.PI * 2);
            a.fill();
        }
        for (let i = 0; i < 380; i++) { // v96: крапин меньше, мельче и прозрачнее — без резкого шума
            const x = (i * 73) % size, y = (i * 131) % size, rad = 1 + (i % 4);
            a.fillStyle = i % 3 === 0 ? 'rgba(84, 66, 46, 0.34)' : (i % 3 === 1 ? 'rgba(112, 92, 66, 0.28)' : 'rgba(58, 45, 32, 0.32)');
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
            a.strokeStyle = 'rgba(175,180,175,0.12)'; // v96: царапины тише a.lineWidth = 1;
            a.beginPath(); a.moveTo(x, y); a.lineTo(x + len, y + (i % 5) - 2); a.stroke();
            r.strokeStyle = '#9a9a9a'; r.lineWidth = 1;
            r.beginPath(); r.moveTo(x, y); r.lineTo(x + len, y + (i % 5) - 2); r.stroke();
        }
        for (let x = 16; x < size; x += 32) {
            b.fillStyle = '#c8c8c8'; b.beginPath(); b.arc(x, 12, 2.2, 0, Math.PI * 2); b.fill();
            b.beginPath(); b.arc(x, size - 12, 2.2, 0, Math.PI * 2); b.fill();
        }
        // --- Реалистичная броня: камуфляж, швы, заклёпки, сколы до металла, ржавчина, мокрые пятна ---
        let aseed = 424243;
        const arand = () => { aseed = (aseed * 16807) % 2147483647; return (aseed - 1) / 2147483646; };
        const cAccentHex = '#' + c2.toString(16).padStart(6, '0');
        // Камуфляжные пятна неправильной формы (кластеры эллипсов)
        for (let i = 0; i < 34; i++) { // v96: камуфляжные пятна мельче и мягче по контрасту
            const cx = arand() * size, cy = arand() * size;
            a.fillStyle = i % 3 === 0 ? ('rgba(' + ((c2 >> 16) & 255) + ',' + ((c2 >> 8) & 255) + ',' + (c2 & 255) + ',0.62)') : 'rgba(30,34,28,0.30)'; // v101: камуфляж мягче — броня не рябит пятнами
            for (let j = 0; j < 4; j++) {
                a.beginPath();
                a.ellipse(cx + (arand() - 0.5) * 26, cy + (arand() - 0.5) * 16, 7 + arand() * 13, 4 + arand() * 8, arand() * Math.PI, 0, Math.PI * 2);
                a.fill();
            }
            r.fillStyle = 'rgba(200,200,200,0.35)';
            r.beginPath(); r.ellipse(cx, cy, 34, 20, arand() * Math.PI, 0, Math.PI * 2); r.fill();
        }
        // Швы броневых плит + заклёпки вдоль них
        for (let x = 32; x < size; x += 64) {
            a.fillStyle = 'rgba(12,14,12,0.5)'; a.fillRect(x, 0, 2, size);
            a.fillStyle = 'rgba(255,255,255,0.10)'; a.fillRect(x + 2, 0, 1, size);
            b.fillStyle = '#3a3a3a'; b.fillRect(x, 0, 2, size);
            for (let y = 10; y < size; y += 18) {
                a.fillStyle = 'rgba(210,214,210,0.5)'; a.beginPath(); a.arc(x + 7, y, 1.6, 0, Math.PI * 2); a.fill();
                b.fillStyle = '#d8d8d8'; b.beginPath(); b.arc(x + 7, y, 1.8, 0, Math.PI * 2); b.fill();
                m.fillStyle = '#9a9a9a'; m.beginPath(); m.arc(x + 7, y, 1.6, 0, Math.PI * 2); m.fill();
            }
        }
        for (let y = 48; y < size; y += 96) {
            a.fillStyle = 'rgba(12,14,12,0.45)'; a.fillRect(0, y, size, 2);
            b.fillStyle = '#404040'; b.fillRect(0, y, size, 2);
        }
        // Сколы краски до голого металла: светлое пятно + яркая металличность
        for (let i = 0; i < 170; i++) {
            const x = arand() * size, y = arand() * size, w = 2 + arand() * 6, h = 1.5 + arand() * 4;
            a.fillStyle = 'rgba(178,184,188,0.75)'; a.fillRect(x, y, w, h);
            m.fillStyle = '#e2e2e2'; m.fillRect(x, y, w, h);
            r.fillStyle = '#7a7a7a'; r.fillRect(x, y, w, h);
            b.fillStyle = '#5a5a5a'; b.fillRect(x, y, w, h);
        }
        // Царапины до металла
        for (let i = 0; i < 90; i++) {
            const x = arand() * size, y = arand() * size, ang = arand() * Math.PI, len = 6 + arand() * 26;
            const dx = Math.cos(ang) * len, dy = Math.sin(ang) * len;
            a.strokeStyle = 'rgba(195,200,204,0.7)'; a.lineWidth = 1;
            a.beginPath(); a.moveTo(x, y); a.lineTo(x + dx, y + dy); a.stroke();
            m.strokeStyle = '#dcdcdc'; m.beginPath(); m.moveTo(x, y); m.lineTo(x + dx, y + dy); m.stroke();
            b.strokeStyle = '#4a4a4a'; b.beginPath(); b.moveTo(x, y); b.lineTo(x + dx, y + dy); b.stroke();
        }
        // Ржавые потёки
        for (let i = 0; i < 42; i++) {
            const x = arand() * size, y = arand() * size, len = 14 + arand() * 44, w = 1.5 + arand() * 2.5;
            const gr = a.createLinearGradient(0, y, 0, y + len);
            gr.addColorStop(0, 'rgba(122,72,40,0.55)'); gr.addColorStop(1, 'rgba(122,72,40,0)');
            a.fillStyle = gr; a.fillRect(x, y, w, len);
            r.fillStyle = 'rgba(240,240,240,0.5)'; r.fillRect(x, y, w, len);
            m.fillStyle = '#0a0a0a'; m.fillRect(x, y, w, len);
        }
        // Мокрые пятна: темнее в альбедо, гладче (блестят в отражениях)
        for (let i = 0; i < 30; i++) {
            const x = arand() * size, y = arand() * size, rad = 18 + arand() * 44;
            a.fillStyle = 'rgba(24,30,28,0.20)';
            a.beginPath(); a.ellipse(x, y, rad, rad * 0.7, arand() * Math.PI, 0, Math.PI * 2); a.fill();
            r.fillStyle = '#484848';
            r.beginPath(); r.ellipse(x, y, rad, rad * 0.7, 0, 0, Math.PI * 2); r.fill();
        }
    } else if (type === 'wood') {
        const hsh = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
        const logs = 10, lh = size / logs;
        for (let i = 0; i < logs; i++) {
            const y = i * lh;
            const lt = 0.80 + 0.38 * hsh(i * 3 + 1); // каждое бревно своего оттенка: без идеально ровных полос
            const gradA = a.createLinearGradient(0, y, 0, y + lh);
            gradA.addColorStop(0, `rgb(${Math.round(90 * lt)},${Math.round(58 * lt)},${Math.round(34 * lt)})`);
            gradA.addColorStop(0.5, `rgb(${Math.round(140 * lt)},${Math.round(94 * lt)},${Math.round(60 * lt)})`);
            gradA.addColorStop(1, `rgb(${Math.round(72 * lt)},${Math.round(45 * lt)},${Math.round(25 * lt)})`);
            a.fillStyle = gradA; a.fillRect(0, y, size, lh);

            const gradB = b.createLinearGradient(0, y, 0, y + lh);
            const bv = Math.round(208 + 32 * hsh(i * 5 + 2));
            gradB.addColorStop(0, '#181818'); gradB.addColorStop(0.5, `rgb(${bv},${bv},${bv})`); gradB.addColorStop(1, '#181818');
            b.fillStyle = gradB; b.fillRect(0, y, size, lh);

            for (let k = 0; k < 7; k++) {
                const gy = y + 3 + k * (lh / 8) + (hsh(i * 10 + k) - 0.5) * 3;
                a.strokeStyle = `rgba(40,22,10,${0.16 + 0.20 * hsh(i * 13 + k)})`; a.lineWidth = 1;
                a.beginPath(); a.moveTo(0, gy);
                a.bezierCurveTo(85, gy - 2 + hsh(k + i) * 4, 170, gy + 3 - hsh(k * 2 + i) * 4, size, gy);
                a.stroke();
            }
            // сучки
            const nk = hsh(i * 7 + 3) > 0.55 ? 2 : 1;
            for (let kn = 0; kn < nk; kn++) {
                const kx = size * hsh(i * 17 + kn * 5), ky = y + lh * (0.3 + 0.4 * hsh(i * 19 + kn));
                for (let rr = 6; rr >= 2; rr -= 2) {
                    a.strokeStyle = 'rgba(35,20,10,0.55)'; a.lineWidth = 1;
                    a.beginPath(); a.ellipse(kx, ky, rr * 1.6, rr, 0.2, 0, Math.PI * 2); a.stroke();
                }
                a.fillStyle = 'rgba(25,14,7,0.8)';
                a.beginPath(); a.ellipse(kx, ky, 2.4, 1.6, 0.2, 0, Math.PI * 2); a.fill();
            }
            // тёмный шов между брёвнами
            a.fillStyle = 'rgba(18,10,5,0.62)'; a.fillRect(0, y, size, 2);
            b.fillStyle = '#050505'; b.fillRect(0, y, size, 2);
            a.fillStyle = 'rgba(255,220,180,0.07)'; a.fillRect(0, y + 2, size, 1);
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
            a.fillStyle = row % 2 ? 'rgba(0,0,0,0.10)' : 'rgba(255,235,210,0.05)'; // ряды гонта слегка различаются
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
    } else if (type === 'track') {
        // Гусеничная лента: поперечные траки с болтами и центральной направляющей
        const plates = 6, pw = size / plates;
        for (let i = 0; i < plates; i++) {
            const x = i * pw;
            const gradA = a.createLinearGradient(x, 0, x + pw, 0);
            gradA.addColorStop(0, '#241e18'); gradA.addColorStop(0.5, '#4a4034'); gradA.addColorStop(1, '#211b15');
            a.fillStyle = gradA; a.fillRect(x, 0, pw, size);
            const gradB = b.createLinearGradient(x, 0, x + pw, 0);
            gradB.addColorStop(0, '#2a2a2a'); gradB.addColorStop(0.5, '#c2c2c2'); gradB.addColorStop(1, '#222222');
            b.fillStyle = gradB; b.fillRect(x, 0, pw, size);
            r.fillStyle = '#c8c8c8'; r.fillRect(x, 0, pw, size);
            m.fillStyle = '#6a6a6a'; m.fillRect(x, 0, pw, size);
            a.fillStyle = '#171310'; a.fillRect(x, 0, 3, size);
            b.fillStyle = '#101010'; b.fillRect(x, 0, 3, size);
            // центральная направляющая (гребень)
            a.fillStyle = '#5a5042'; a.fillRect(x + pw * 0.38, size * 0.3, pw * 0.24, size * 0.4);
            b.fillStyle = '#e0e0e0'; b.fillRect(x + pw * 0.38, size * 0.3, pw * 0.24, size * 0.4);
            // болты по краям трака
            [[0.16, 0.14], [0.84, 0.14], [0.16, 0.86], [0.84, 0.86]].forEach(([fx, fy]) => {
                a.fillStyle = '#7a7264'; a.beginPath(); a.arc(x + pw * fx, size * fy, 5, 0, Math.PI * 2); a.fill();
                b.fillStyle = '#e8e8e8'; b.beginPath(); b.arc(x + pw * fx, size * fy, 5, 0, Math.PI * 2); b.fill();
                m.fillStyle = '#c8c8c8'; m.beginPath(); m.arc(x + pw * fx, size * fy, 5, 0, Math.PI * 2); m.fill();
            });
        }
        for (let i = 0; i < 700; i++) { // налипшая грязь
            const x = (i * 67) % size, y = (i * 113) % size, rad = 1.5 + (i % 6);
            a.fillStyle = i % 2 ? 'rgba(92,74,52,0.6)' : 'rgba(58,46,32,0.6)';
            a.beginPath(); a.arc(x, y, rad, 0, Math.PI * 2); a.fill();
        }
    } else if (type === 'field') {
        let seed = 1337;
        const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

        const baseColors = ['rgba(94, 110, 52, 0.26)', 'rgba(80, 102, 48, 0.24)', 'rgba(96, 102, 58, 0.15)', 'rgba(72, 94, 44, 0.24)']; // v98: пятна поля зелёные (были песочные — поле выглядело сухим жёлтым)
        for (let i = 0; i < 500; i++) {
            const cx = rand() * size, cy = rand() * size, rad = 14 + rand() * 34;
            const ry = rad * (0.6 + rand() * 0.5), rot = rand() * Math.PI;
            a.fillStyle = baseColors[i % baseColors.length];
            for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) { // v95: бесшовно — пятна достраиваются через край тайла
                a.beginPath(); a.ellipse(cx + ox, cy + oy, rad, ry, rot, 0, Math.PI * 2); a.fill();
            }
        }

        for (let i = 0; i < 9000; i++) {
            const gx = rand() * size, gy = rand() * size, gr = 0.8 + rand() * 1.8;
            const bv = 70 + Math.floor(rand() * 140);
            a.fillStyle = i % 3 === 0 ? 'rgba(62, 78, 42, 0.42)' : (i % 3 === 1 ? 'rgba(96, 110, 64, 0.34)' : 'rgba(60, 50, 36, 0.36)'); // v98: зерно зелёное, земля лишь изредка
            b.fillStyle = `rgb(${bv},${bv},${bv})`;
            for (const ox of [0, gx < 6 ? size : (gx > size - 6 ? -size : 0)]) for (const oy of [0, gy < 6 ? size : (gy > size - 6 ? -size : 0)]) { // v95: зерно тоже через край
                a.fillRect(gx + ox, gy + oy, gr, gr); b.fillRect(gx + ox, gy + oy, gr, gr);
            }
        }

        const bladePalette = ['rgba(71, 116, 58, 0.50)', 'rgba(89, 130, 62, 0.50)', 'rgba(76, 122, 52, 0.50)', 'rgba(58, 102, 44, 0.50)', 'rgba(93, 129, 64, 0.46)', 'rgba(80, 111, 56, 0.50)']; // v100: штрихи холоднее и полупрозрачны — поле без волнистых жёлто-зелёных борозд
        for (let i = 0; i < 9500; i++) {
            const x = rand() * size;
            const y = rand() * size;
            const len = 4 + rand() * 9;
            const tilt = (rand() - 0.5) * 7;
            const col = bladePalette[Math.floor(rand() * bladePalette.length)];
            const bVal = 100 + Math.floor(rand() * 120);

            for (let ox of [0, x < 14 ? size : (x > size - 14 ? -size : 0)]) {
                for (let oy of [0, y < 14 ? size : (y > size - 14 ? -size : 0)]) {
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
    const metalnessMap = new THREE.CanvasTexture(cMet);
    [map, bumpMap, roughnessMap, metalnessMap].forEach(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = (typeof renderer !== 'undefined' && renderer.capabilities && renderer.capabilities.getMaxAnisotropy) ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4; }); // анизотропия к максимуму устройства: под острым углом текстуры не рябят
    return { map, bumpMap, roughnessMap, metalnessMap };
}

const fieldMaps = createPBRMaps('field', 0x5d843c, 0x8c7356); // v99: база поля глубже — мип-даль не уходит в беж
[fieldMaps.map, fieldMaps.bumpMap, fieldMaps.roughnessMap, fieldMaps.metalnessMap].forEach(t => t.repeat.set(26, 26)); // v95: тайл крупнее — повтор реже бросается в глаза
const woodMaps = createPBRMaps('wood', 0x8c5e3c, 0x5a3a22);
const roofMaps = createPBRMaps('roof', 0x5c4033, 0x3e2a20);
[roofMaps.map, roofMaps.bumpMap, roofMaps.roughnessMap, roofMaps.metalnessMap].forEach(t => t.repeat.set(2.5, 2));

const trackMaps = createPBRMaps('track', 0x2c2620, 0x4a4034);
[trackMaps.map, trackMaps.bumpMap, trackMaps.roughnessMap, trackMaps.metalnessMap].forEach(t => t.repeat.set(3, 1));
