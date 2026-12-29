import { img, WALK_FRAMES } from './assets.js';
import { BUILDING_BY_ID, CELL, COLS, DEPOSIT_INFO, SURF_ROWS, UNDER_ROWS, } from './config.js';
import { isElevator } from './path.js';
import { activeEvent, canPlace, defOf, has, residentY, sunFactor } from './sim.js';
import { hour } from './state.js';
const W = COLS * CELL;
const TOP = -SURF_ROWS * CELL;
const BOTTOM = UNDER_ROWS * CELL;
const LOOK_COLORS = ['#f2a65a', '#5ab0f2', '#f25a7a', '#7ad26a', '#b07af2', '#f2d45a'];
const hash = (a, b) => {
    let h = (a * 374761393 + b * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const mix = (a, b, t) => {
    const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
    const ch = (sh) => Math.round(((pa >> sh) & 255) * (1 - t) + ((pb >> sh) & 255) * t);
    return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
};
const shade = (hex, k) => mix(hex, k > 0 ? '#ffffff' : '#000000', Math.abs(k));
function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
}
// ───────────────────────── 하늘 ─────────────────────────
const SKY = [
    // 시각, 위 색, 지평선 색
    [0, '#0b0f2e', '#1f2452'],
    [5, '#141a45', '#3a2f5e'],
    [6.5, '#3b4f8f', '#f0a070'],
    [9, '#4f9bd6', '#bfe2f0'],
    [16, '#4f9bd6', '#c9e6ef'],
    [18, '#5a4a8f', '#f59a62'],
    [19.5, '#1a1f50', '#4a3466'],
    [24, '#0b0f2e', '#1f2452'],
];
function skyColors(h) {
    for (let i = 0; i < SKY.length - 1; i++) {
        const [h0, a0, b0] = SKY[i], [h1, a1, b1] = SKY[i + 1];
        if (h >= h0 && h <= h1) {
            const t = (h - h0) / (h1 - h0);
            return [mix(a0, a1, t), mix(b0, b1, t)];
        }
    }
    return [SKY[0][1], SKY[0][2]];
}
const nightness = (h) => 1 - Math.min(1, sunFactor(h) * 3);
function drawSky(ctx, s, v, sw, sh, t) {
    const h = hour(s.time);
    const groundY = (0 - v.cam.y) * v.cam.zoom;
    const dayImg = img('background/sky_day'), nightImg = img('background/sky_night');
    const n = nightness(h);
    if (dayImg || nightImg) {
        if (dayImg) {
            ctx.globalAlpha = 1;
            ctx.drawImage(dayImg, 0, 0, sw, Math.max(1, groundY));
        }
        if (nightImg) {
            ctx.globalAlpha = dayImg ? n : 1;
            ctx.drawImage(nightImg, 0, 0, sw, Math.max(1, groundY));
        }
        ctx.globalAlpha = 1;
    }
    else {
        const [top, hor] = skyColors(h);
        const g = ctx.createLinearGradient(0, 0, 0, Math.max(1, groundY));
        g.addColorStop(0, top);
        g.addColorStop(1, hor);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, sw, sh);
    }
    // 별
    if (n > 0.05) {
        for (let i = 0; i < 120; i++) {
            const x = (hash(i, 1) * sw * 1.5 - v.cam.x * v.cam.zoom * 0.05) % sw;
            const y = hash(i, 2) * groundY;
            const tw = 0.6 + 0.4 * Math.sin(t * 2 + i);
            ctx.fillStyle = `rgba(255,255,240,${n * tw * (0.4 + hash(i, 3) * 0.6)})`;
            ctx.fillRect((x + sw) % sw, y, hash(i, 4) > 0.9 ? 2 : 1.2, hash(i, 4) > 0.9 ? 2 : 1.2);
        }
    }
    // 고리 행성 (배경)
    const px = sw * 0.78 - v.cam.x * v.cam.zoom * 0.04, py = groundY * 0.28;
    ctx.save();
    ctx.globalAlpha = 0.35 + n * 0.5;
    ctx.fillStyle = '#e8c9a0';
    ctx.beginPath();
    ctx.arc(px, py, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#f5e2c4';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(px, py, 48, 11, -0.35, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    // 해
    const sun = sunFactor(s.time);
    if (sun > 0) {
        const f = (h - 6) / 12;
        const sx = sw * (0.1 + f * 0.8), sy = groundY - Math.sin(f * Math.PI) * groundY * 0.75;
        const g2 = ctx.createRadialGradient(sx, sy, 2, sx, sy, 60);
        g2.addColorStop(0, 'rgba(255,250,220,1)');
        g2.addColorStop(0.2, 'rgba(255,230,160,0.9)');
        g2.addColorStop(1, 'rgba(255,200,120,0)');
        ctx.fillStyle = g2;
        ctx.beginPath();
        ctx.arc(sx, sy, 60, 0, Math.PI * 2);
        ctx.fill();
    }
}
function drawMountains(ctx, s) {
    const m = img('background/mountains');
    const n = nightness(hour(s.time));
    if (m) {
        const h = m.height * (W * 1.2 / m.width);
        ctx.drawImage(m, -W * 0.1, -h, W * 1.2, h);
        return;
    }
    const layers = [['#c98a6a', 70, 0.012, 1], ['#a8644f', 40, 0.02, 2]];
    for (const [col, amp, fr, seed] of layers) {
        ctx.fillStyle = mix(col, '#1a1838', n * 0.75);
        ctx.beginPath();
        ctx.moveTo(-200, 0);
        for (let x = -200; x <= W + 200; x += 8) {
            const y = -amp * (0.5 + 0.3 * Math.sin(x * fr + seed) + 0.2 * Math.sin(x * fr * 2.7 + seed * 3));
            ctx.lineTo(x, y);
        }
        ctx.lineTo(W + 200, 0);
        ctx.closePath();
        ctx.fill();
    }
}
// ───────────────────────── 땅 ─────────────────────────
function rockColor(row) { return mix('#9a6248', '#3a2532', row / UNDER_ROWS); }
function drawTerrain(ctx, s, v, t) {
    // 지도 밖 암반
    ctx.fillStyle = '#1c1418';
    ctx.fillRect(-2000, 0, 2000, BOTTOM + 400);
    ctx.fillRect(W, 0, 2000, BOTTOM + 400);
    ctx.fillRect(-2000, BOTTOM, W + 4000, 400);
    const rock = img('terrain/rock'), dugImg = img('terrain/dug');
    const vis = visibleCells(v);
    for (let r = Math.max(0, vis.r0); r <= Math.min(UNDER_ROWS - 1, vis.r1); r++) {
        for (let c = Math.max(0, vis.c0); c <= Math.min(COLS - 1, vis.c1); c++) {
            const cell = s.cells[r][c];
            const x = c * CELL, y = r * CELL;
            if (cell.type === 'rock') {
                if (rock)
                    ctx.drawImage(rock, x, y, CELL, CELL);
                else {
                    ctx.fillStyle = rockColor(r);
                    ctx.fillRect(x, y, CELL, CELL);
                    // 돌 무늬
                    for (let i = 0; i < 3; i++) {
                        const hx = hash(r * 31 + i, c * 17), hy = hash(c * 13 + i, r * 7);
                        ctx.fillStyle = `rgba(0,0,0,${0.08 + hash(r, c + i) * 0.1})`;
                        ctx.beginPath();
                        ctx.ellipse(x + hx * CELL, y + hy * CELL, 2 + hash(i, r * c) * 4, 1.5 + hash(c, i) * 2.5, 0, 0, Math.PI * 2);
                        ctx.fill();
                    }
                    ctx.fillStyle = 'rgba(255,255,255,0.05)';
                    ctx.fillRect(x, y, CELL, 1);
                }
                if (cell.deposit)
                    drawDeposit(ctx, cell.deposit, x, y, r, c, t);
                // 위가 파인 칸이면 바닥판
                if (r > 0 && s.cells[r - 1][c].type === 'dug') {
                    ctx.fillStyle = '#8e97a3';
                    ctx.fillRect(x, y, CELL, 4);
                    ctx.fillStyle = '#5c636e';
                    ctx.fillRect(x, y + 4, CELL, 2);
                }
            }
            else {
                if (dugImg)
                    ctx.drawImage(dugImg, x, y, CELL, CELL);
                else {
                    ctx.fillStyle = mix('#3a3346', '#221d2b', r / UNDER_ROWS);
                    ctx.fillRect(x, y, CELL, CELL);
                    ctx.fillStyle = 'rgba(255,255,255,0.04)';
                    ctx.fillRect(x + CELL - 1, y, 1, CELL);
                    ctx.fillRect(x, y + CELL / 2, CELL, 1);
                }
            }
        }
    }
    // 지표면 띠
    const ground = img('terrain/ground');
    for (let c = 0; c < COLS; c++) {
        if (s.cells[0][c].type === 'dug')
            continue;
        if (ground)
            ctx.drawImage(ground, c * CELL, -6, CELL, 12);
        else {
            ctx.fillStyle = '#c9805a';
            ctx.fillRect(c * CELL, -3, CELL, 7);
            ctx.fillStyle = '#e0a078';
            ctx.fillRect(c * CELL, -3, CELL, 2);
        }
    }
}
function drawDeposit(ctx, kind, x, y, r, c, t) {
    const i2 = img(`terrain/${kind}`);
    if (i2) {
        ctx.drawImage(i2, x, y, CELL, CELL);
        return;
    }
    const col = DEPOSIT_INFO[kind].color;
    if (kind === 'heat') {
        const pulse = 0.5 + 0.5 * Math.sin(t * 2 + r + c);
        ctx.fillStyle = `rgba(255,110,50,${0.25 + pulse * 0.2})`;
        ctx.fillRect(x, y, CELL, CELL);
        ctx.strokeStyle = '#ffb060';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x + 4, y + 10 + hash(r, c) * 10);
        ctx.lineTo(x + 16, y + 18);
        ctx.lineTo(x + 28, y + 8 + hash(c, r) * 16);
        ctx.stroke();
        return;
    }
    for (let i = 0; i < 4; i++) {
        const hx = x + 4 + hash(r + i, c * 3) * (CELL - 10), hy = y + 4 + hash(c + i, r * 5) * (CELL - 10);
        const sz = 3 + hash(i, r + c) * 4;
        ctx.fillStyle = col;
        ctx.beginPath();
        if (kind === 'ice') {
            ctx.moveTo(hx, hy - sz);
            ctx.lineTo(hx + sz * 0.7, hy);
            ctx.lineTo(hx, hy + sz);
            ctx.lineTo(hx - sz * 0.7, hy);
        }
        else {
            ctx.moveTo(hx, hy - sz);
            ctx.lineTo(hx + sz, hy + sz * 0.6);
            ctx.lineTo(hx - sz, hy + sz * 0.6);
        }
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.fillRect(hx - 1, hy - sz * 0.5, 1.5, 1.5);
    }
}
function visibleCells(v) {
    const c = v.cam;
    const w = innerWidth / c.zoom, h = innerHeight / c.zoom;
    return {
        c0: Math.floor(c.x / CELL) - 1, c1: Math.ceil((c.x + w) / CELL) + 1,
        r0: Math.floor(c.y / CELL) - 1, r1: Math.ceil((c.y + h) / CELL) + 1,
    };
}
// ───────────────────────── 시설 ─────────────────────────
function bRect(b, d) {
    return { x: b.col * CELL, y: b.row * CELL, w: d.w * CELL, h: d.h * CELL };
}
function drawPlaceholderBuilding(ctx, d, x, y, w, h, lit, zoom) {
    if (d.id === 'elevator') {
        ctx.fillStyle = '#2e3440';
        ctx.fillRect(x + 4, y, w - 8, h);
        ctx.fillStyle = '#9aa3ad';
        ctx.fillRect(x + 4, y, 3, h);
        ctx.fillRect(x + w - 7, y, 3, h);
        ctx.fillStyle = '#6b7380';
        ctx.fillRect(x + 7, y + h / 2 - 1, w - 14, 2);
        return;
    }
    if (d.id === 'lander') {
        ctx.fillStyle = '#5c6470';
        ctx.beginPath();
        ctx.moveTo(x + 10, y + h);
        ctx.lineTo(x + 24, y + h - 26);
        ctx.lineTo(x + 30, y + h - 26);
        ctx.lineTo(x + 18, y + h);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x + w - 10, y + h);
        ctx.lineTo(x + w - 24, y + h - 26);
        ctx.lineTo(x + w - 30, y + h - 26);
        ctx.lineTo(x + w - 18, y + h);
        ctx.fill();
        const g = ctx.createLinearGradient(x, y, x + w, y);
        g.addColorStop(0, '#c9d2dc');
        g.addColorStop(0.5, '#eef2f6');
        g.addColorStop(1, '#a9b3be');
        ctx.fillStyle = g;
        rr(ctx, x + 22, y + 18, w - 44, h - 40, 18);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(x + w / 2, y + 22, (w - 44) / 2, 18, 0, Math.PI, 0);
        ctx.fill();
        ctx.fillStyle = '#e0603a';
        ctx.fillRect(x + 22, y + h - 40, w - 44, 6);
        for (let i = 0; i < 3; i++) {
            ctx.fillStyle = lit ? '#ffe7a0' : '#4a5a70';
            ctx.beginPath();
            ctx.arc(x + w / 2 - 28 + i * 28, y + 50, 7, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#7a8594';
            ctx.lineWidth = 2;
            ctx.stroke();
        }
        return;
    }
    if (d.id === 'solar') {
        ctx.fillStyle = '#7a8594';
        ctx.fillRect(x + w / 2 - 2, y + h * 0.5, 4, h * 0.5);
        ctx.save();
        ctx.translate(x + w / 2, y + h * 0.45);
        ctx.transform(1, 0, -0.35, 0.6, 0, 0);
        ctx.fillStyle = '#284a80';
        ctx.fillRect(-w / 2 + 4, -h * 0.4, w - 8, h * 0.8);
        ctx.strokeStyle = '#6fa0e0';
        ctx.lineWidth = 1;
        for (let i = 1; i < 4; i++) {
            ctx.beginPath();
            ctx.moveTo(-w / 2 + 4 + i * (w - 8) / 4, -h * 0.4);
            ctx.lineTo(-w / 2 + 4 + i * (w - 8) / 4, h * 0.4);
            ctx.stroke();
        }
        ctx.restore();
        return;
    }
    if (d.id === 'greenhouse') {
        ctx.fillStyle = 'rgba(180,240,220,0.35)';
        ctx.beginPath();
        ctx.ellipse(x + w / 2, y + h, w / 2 - 2, h - 4, 0, Math.PI, 0);
        ctx.fill();
        ctx.strokeStyle = '#d8f5ec';
        ctx.lineWidth = 2;
        ctx.stroke();
        for (let i = 0; i < 5; i++) {
            ctx.fillStyle = '#5fb36a';
            ctx.beginPath();
            ctx.arc(x + 18 + i * (w - 36) / 4, y + h - 8, 7, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.fillStyle = '#7a5a40';
        ctx.fillRect(x + 6, y + h - 5, w - 12, 5);
        return;
    }
    if (d.id === 'antenna' || d.id === 'weather') {
        ctx.strokeStyle = '#a9b3be';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x + w / 2, y + h);
        ctx.lineTo(x + w / 2, y + 10);
        ctx.stroke();
        ctx.lineWidth = 1.5;
        for (let i = 1; i < h / 16; i++) {
            ctx.beginPath();
            ctx.moveTo(x + 8, y + h - i * 16);
            ctx.lineTo(x + w - 8, y + h - i * 16 + 8);
            ctx.stroke();
        }
        ctx.fillStyle = d.color;
        if (d.id === 'antenna') {
            ctx.beginPath();
            ctx.ellipse(x + w / 2, y + 12, 14, 7, -0.4, 0, Math.PI * 2);
            ctx.fill();
        }
        else {
            ctx.beginPath();
            ctx.arc(x + w / 2, y + 12, 8, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.fillStyle = lit ? '#ff5050' : '#702020';
        ctx.beginPath();
        ctx.arc(x + w / 2, y + 4, 2.5, 0, Math.PI * 2);
        ctx.fill();
        return;
    }
    if (d.id === 'landingpad') {
        ctx.fillStyle = '#5c6470';
        rr(ctx, x + 2, y + h - 12, w - 4, 12, 3);
        ctx.fill();
        ctx.fillStyle = '#f2d45a';
        for (let i = 0; i < 6; i++)
            ctx.fillRect(x + 8 + i * (w - 16) / 5 - 4, y + h - 8, 8, 3);
        return;
    }
    // 지하 방
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, shade(d.color, lit ? -0.25 : -0.6));
    g.addColorStop(1, shade(d.color, lit ? -0.5 : -0.75));
    ctx.fillStyle = g;
    rr(ctx, x + 2, y + 2, w - 4, h - 6, 5);
    ctx.fill();
    ctx.strokeStyle = shade(d.color, lit ? 0.2 : -0.3);
    ctx.lineWidth = 2;
    ctx.stroke();
    if (lit) {
        const lg = ctx.createRadialGradient(x + w / 2, y + 8, 2, x + w / 2, y + 8, h);
        lg.addColorStop(0, 'rgba(255,240,200,0.35)');
        lg.addColorStop(1, 'rgba(255,240,200,0)');
        ctx.fillStyle = lg;
        ctx.fillRect(x + 2, y + 2, w - 4, h - 6);
        ctx.fillStyle = '#fff3c4';
        ctx.fillRect(x + w / 2 - 6, y + 3, 12, 2);
    }
    ctx.font = `${Math.min(22, h * 0.32)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.globalAlpha = lit ? 1 : 0.5;
    ctx.fillText(d.icon, x + w / 2, y + h * 0.45);
    ctx.globalAlpha = 1;
    if (zoom * CELL >= 28 && w >= 64) {
        ctx.font = '600 9px sans-serif';
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.fillText(d.name, x + w / 2, y + h - 12);
    }
}
function drawBuilding(ctx, s, b, v, t) {
    const d = defOf(b);
    const { x, y, w, h } = bRect(b, d);
    const lit = b.built && !b.broken && b.enabled && (b.powered || !d.consumes?.power);
    ctx.save();
    if (!b.built)
        ctx.globalAlpha = 0.45;
    const image = img(`buildings/${d.id}`);
    if (image) {
        ctx.drawImage(image, x, y, w, h);
        if (!lit && b.built) {
            ctx.fillStyle = 'rgba(0,0,20,0.45)';
            ctx.fillRect(x, y, w, h);
        }
    }
    else
        drawPlaceholderBuilding(ctx, d, x, y, w, h, lit, v.cam.zoom);
    ctx.restore();
    if (!b.built) {
        ctx.save();
        ctx.strokeStyle = 'rgba(242,212,90,0.8)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
        ctx.restore();
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(x + 4, y + h - 8, w - 8, 4);
        ctx.fillStyle = '#f2d45a';
        ctx.fillRect(x + 4, y + h - 8, (w - 8) * b.progress, 4);
    }
    const badge = b.broken ? '🔧' : !b.enabled ? '⏸' : b.built && b.starved && b.starved !== '일할 사람 없음' ? '⚠️' : '';
    if (badge && Math.sin(t * 5) > -0.3) {
        ctx.font = '14px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(badge, x + w - 9, y + 10);
    }
    if (v.selected?.type === 'b' && v.selected.id === b.id) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.strokeRect(x - 1, y - 1, w + 2, h + 2);
    }
}
function drawElevatorTops(ctx, s) {
    for (let c = 0; c < COLS; c++) {
        if (!isElevator(s, 0, c, true))
            continue;
        const x = c * CELL;
        const top = img('buildings/elevator_top');
        if (top) {
            ctx.drawImage(top, x, -CELL, CELL, CELL);
            continue;
        }
        ctx.fillStyle = '#8e97a3';
        rr(ctx, x + 3, -22, CELL - 6, 22, [8, 8, 0, 0]);
        ctx.fill();
        ctx.fillStyle = '#4a5260';
        ctx.fillRect(x + 9, -16, CELL - 18, 16);
        ctx.fillStyle = '#f2d45a';
        ctx.fillRect(x + 3, -3, CELL - 6, 3);
    }
}
// ───────────────────────── 주민 ─────────────────────────
function drawResident(ctx, r, v, t) {
    const x = r.x, y = residentY(r);
    const lying = r.state === 'sleeping' || r.state === 'dead';
    const walking = r.state === 'walking' && r.vy === 0;
    const sheet = img(`residents/colonist_${r.look}_${lying ? 'sleep' : walking ? 'walk' : 'idle'}`)
        ?? img(`residents/colonist_${r.look}_idle`) ?? img('residents/colonist_0_idle');
    ctx.save();
    ctx.translate(x, y);
    if (r.facing < 0)
        ctx.scale(-1, 1);
    if (r.state === 'dead')
        ctx.globalAlpha = 0.5;
    if (sheet) {
        const isWalk = walking && sheet === img(`residents/colonist_${r.look}_walk`);
        const fw = isWalk ? sheet.width / WALK_FRAMES : sheet.width;
        const f = isWalk ? Math.floor(r.walkPhase / 2) % WALK_FRAMES : 0;
        const dh = lying ? 22 : 44, dw = dh * fw / sheet.height;
        ctx.drawImage(sheet, f * fw, 0, fw, sheet.height, -dw / 2, -dh, dw, dh);
    }
    else if (lying) {
        const col = r.state === 'dead' ? '#777' : LOOK_COLORS[r.look];
        ctx.fillStyle = col;
        rr(ctx, -16, -10, 26, 10, 5);
        ctx.fill();
        ctx.fillStyle = '#f4f6f8';
        ctx.beginPath();
        ctx.arc(12, -7, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#3a6ea8';
        ctx.beginPath();
        ctx.arc(13, -7, 4, 0, Math.PI * 2);
        ctx.fill();
    }
    else {
        const bob = walking ? Math.abs(Math.sin(r.walkPhase)) * 2 : Math.sin(t * 2 + r.id) * 0.6;
        const leg = walking ? Math.sin(r.walkPhase) * 4 : 0;
        ctx.fillStyle = '#4a5260';
        ctx.fillRect(-5 + leg * 0.5, -12, 4, 12);
        ctx.fillRect(1 - leg * 0.5, -12, 4, 12);
        ctx.fillStyle = LOOK_COLORS[r.look];
        rr(ctx, -8, -28 - bob, 16, 18, 6);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        ctx.fillRect(-6, -25 - bob, 3, 10);
        ctx.fillStyle = '#9aa3ad';
        rr(ctx, -11, -26 - bob, 5, 12, 2);
        ctx.fill(); // 산소통
        ctx.fillStyle = '#f4f6f8';
        ctx.beginPath();
        ctx.arc(0, -36 - bob, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#3a6ea8';
        rr(ctx, -1, -41 - bob, 9, 8, 4);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.fillRect(4, -40 - bob, 2, 2);
        if (r.state === 'working') {
            const sw = Math.sin(t * 12) * 0.6;
            ctx.save();
            ctx.translate(7, -22 - bob);
            ctx.rotate(sw);
            ctx.fillStyle = '#c0c6cc';
            ctx.fillRect(0, -1.5, 9, 3);
            ctx.restore();
        }
    }
    ctx.restore();
    if (r.bubble && r.state !== 'dead') {
        const by = y - (lying ? 26 : 56);
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        rr(ctx, x - 9, by - 9, 18, 16, 6);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x - 3, by + 7);
        ctx.lineTo(x, by + 11);
        ctx.lineTo(x + 3, by + 7);
        ctx.fill();
        ctx.font = '10px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#333';
        ctx.fillText(r.bubble, x, by - 1);
    }
    if (v.selected?.type === 'r' && v.selected.id === r.id) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(x, y, 12, 4, 0, 0, Math.PI * 2);
        ctx.stroke();
    }
}
// ───────────────────────── 날씨 ─────────────────────────
function drawWeather(ctx, s, t) {
    const dust = activeEvent(s, 'dust');
    if (dust) {
        ctx.fillStyle = 'rgba(200,120,70,0.35)';
        ctx.fillRect(-400, TOP - 600, W + 800, 600 - TOP);
        ctx.fillStyle = 'rgba(230,170,120,0.6)';
        for (let i = 0; i < 160; i++) {
            const x = ((hash(i, 9) * (W + 400) + t * (120 + hash(i, 1) * 200)) % (W + 400)) - 200;
            const y = TOP - 300 + hash(i, 5) * (300 - TOP);
            ctx.fillRect(x, y, 3 + hash(i, 2) * 6, 1);
        }
    }
    if (activeEvent(s, 'meteor')) {
        for (let i = 0; i < 6; i++) {
            const p = (t * 0.8 + hash(i, 7)) % 1;
            const x0 = hash(i, 3) * W, y0 = TOP - 300;
            const x = x0 - p * 200, y = y0 + p * (300 - TOP);
            const g = ctx.createLinearGradient(x, y, x + 40, y - 60);
            g.addColorStop(0, 'rgba(255,230,160,1)');
            g.addColorStop(1, 'rgba(255,120,60,0)');
            ctx.strokeStyle = g;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + 40, y - 60);
            ctx.stroke();
        }
    }
}
// ───────────────────────── 겹쳐 그리기 ─────────────────────────
function drawGrid(ctx) {
    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 0; c <= COLS; c++) {
        ctx.moveTo(c * CELL, TOP);
        ctx.lineTo(c * CELL, BOTTOM);
    }
    for (let r = -SURF_ROWS; r <= UNDER_ROWS; r++) {
        ctx.moveTo(0, r * CELL);
        ctx.lineTo(W, r * CELL);
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.strokeRect(0, TOP, W, BOTTOM - TOP);
}
function drawJobs(ctx, s) {
    for (const j of s.jobs) {
        if (j.kind !== 'dig' && j.kind !== 'fill')
            continue;
        const x = j.col * CELL, y = j.row * CELL;
        const fill = j.kind === 'fill';
        ctx.fillStyle = fill ? 'rgba(150,110,90,0.55)' : 'rgba(242,212,90,0.25)';
        ctx.fillRect(x, y, CELL, CELL);
        ctx.strokeStyle = fill ? 'rgba(120,200,255,0.9)' : 'rgba(242,212,90,0.8)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let k = -CELL; k < CELL; k += 8) {
            ctx.moveTo(x + Math.max(0, k), y + Math.max(0, -k));
            ctx.lineTo(x + Math.min(CELL, k + CELL), y + Math.min(CELL, CELL - k));
        }
        ctx.stroke();
        if (j.progress > 0) {
            ctx.fillStyle = fill ? '#78c8ff' : '#f2d45a';
            ctx.fillRect(x + 3, y + CELL - 6, (CELL - 6) * j.progress, 3);
        }
    }
}
function drawGhost(ctx, s, g) {
    if (!g)
        return;
    if (g.kind === 'rect') {
        const r0 = Math.min(g.r0, g.r1), r1 = Math.max(g.r0, g.r1), c0 = Math.min(g.c0, g.c1), c1 = Math.max(g.c0, g.c1);
        ctx.fillStyle = g.remove ? 'rgba(255,90,90,0.25)' : g.fill ? 'rgba(120,200,255,0.25)' : 'rgba(242,212,90,0.25)';
        ctx.fillRect(c0 * CELL, r0 * CELL, (c1 - c0 + 1) * CELL, (r1 - r0 + 1) * CELL);
        ctx.strokeStyle = g.remove ? '#ff6a6a' : g.fill ? '#78c8ff' : '#f2d45a';
        ctx.lineWidth = 2;
        ctx.strokeRect(c0 * CELL, r0 * CELL, (c1 - c0 + 1) * CELL, (r1 - r0 + 1) * CELL);
        return;
    }
    const d = BUILDING_BY_ID[g.def];
    const ok = canPlace(s, g.def, g.row, g.col).ok;
    const { x, y, w, h } = bRect(g, d);
    ctx.save();
    ctx.globalAlpha = 0.6;
    const image = img(`buildings/${d.id}`);
    if (image)
        ctx.drawImage(image, x, y, w, h);
    else
        drawPlaceholderBuilding(ctx, d, x, y, w, h, true, 1);
    ctx.restore();
    ctx.fillStyle = ok ? 'rgba(90,220,120,0.25)' : 'rgba(255,80,80,0.3)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = ok ? '#5adc78' : '#ff5050';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
    if (d.requires) {
        for (let c = g.col; c < g.col + d.w; c++) {
            ctx.fillStyle = DEPOSIT_INFO[d.requires].color;
            ctx.globalAlpha = 0.7;
            ctx.fillRect(c * CELL + 4, (g.row + d.h) * CELL + 2, CELL - 8, 3);
            ctx.globalAlpha = 1;
        }
    }
}
function drawGuide(ctx, s) {
    ctx.save();
    ctx.font = '600 8px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    for (const b of s.buildings) {
        const d = defOf(b);
        const { x, y, w, h } = bRect(b, d);
        ctx.strokeStyle = '#00e5ff';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 2]);
        ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
        ctx.setLineDash([]);
        const label = `${d.id}.png  ${d.w * CELL * 2}×${d.h * CELL * 2}`;
        ctx.fillStyle = 'rgba(0,20,30,0.8)';
        ctx.fillRect(x + 1, y + 1, ctx.measureText(label).width + 6, 11);
        ctx.fillStyle = '#7ff3ff';
        ctx.fillText(label, x + 4, y + 3);
    }
    ctx.restore();
}
// ───────────────────────── 전체 ─────────────────────────
export function render(ctx, s, v, t) {
    const dpr = devicePixelRatio || 1;
    const sw = innerWidth, sh = innerHeight;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawSky(ctx, s, v, sw, sh, t);
    const z = v.cam.zoom;
    ctx.setTransform(dpr * z, 0, 0, dpr * z, -v.cam.x * z * dpr, -v.cam.y * z * dpr);
    drawMountains(ctx, s);
    drawTerrain(ctx, s, v, t);
    for (const b of s.buildings)
        if (defOf(b).zone === 'under')
            drawBuilding(ctx, s, b, v, t);
    drawJobs(ctx, s);
    drawElevatorTops(ctx, s);
    for (const b of s.buildings)
        if (defOf(b).zone === 'surface')
            drawBuilding(ctx, s, b, v, t);
    // 밤: 지상을 어둡게, 켜진 시설은 빛
    const n = nightness(hour(s.time));
    if (n > 0.02) {
        ctx.fillStyle = `rgba(10,14,40,${n * 0.45})`;
        ctx.fillRect(-2000, TOP - 1000, W + 4000, 1000 - TOP);
        for (const b of s.buildings) {
            const d = defOf(b);
            if (d.zone !== 'surface' || !b.built || b.broken || !(b.powered || has(b, 'lander')))
                continue;
            const cx = (b.col + d.w / 2) * CELL, cy = (b.row + d.h * 0.4) * CELL;
            const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, d.w * CELL * 0.7);
            g.addColorStop(0, `rgba(255,220,150,${n * 0.35})`);
            g.addColorStop(1, 'rgba(255,220,150,0)');
            ctx.fillStyle = g;
            ctx.fillRect(cx - d.w * CELL, cy - d.w * CELL, d.w * CELL * 2, d.w * CELL * 2);
        }
    }
    const sorted = [...s.residents].sort((a, b) => Number(b.state === 'dead') - Number(a.state === 'dead'));
    for (const r of sorted)
        drawResident(ctx, r, v, t);
    drawWeather(ctx, s, t);
    if (v.grid)
        drawGrid(ctx);
    drawGhost(ctx, s, v.ghost);
    if (v.guide)
        drawGuide(ctx, s);
}
export function hitResident(s, wx, wy) {
    let best = null, bd = 1e9;
    for (const r of s.residents) {
        const y = residentY(r);
        if (Math.abs(wx - r.x) < 14 && wy < y + 4 && wy > y - 50) {
            const d = Math.abs(wx - r.x);
            if (d < bd) {
                bd = d;
                best = r;
            }
        }
    }
    return best;
}
export function hitBuilding(s, wx, wy) {
    for (const b of [...s.buildings].reverse()) {
        const { x, y, w, h } = bRect(b, defOf(b));
        if (wx >= x && wx < x + w && wy >= y && wy < y + h)
            return b;
    }
    return null;
}
export const WORLD = { W, TOP, BOTTOM };
