import { loadAssets } from './assets.js';
import { BUILDING_BY_ID, CELL, COLS, HOURS_PER_SECOND, UNDER_ROWS } from './config.js';
import { hitBuilding, hitResident, render, WORLD } from './render.js';
import { connectCloud, deserialize, loadLocal, saveCloud, saveLocal, serialize, clearLocal } from './save.js';
import { canPlace, place, step, toggleCell } from './sim.js';
import { day, newGame } from './state.js';
import { HELP_HTML, initUi, modal, refreshBar, refreshInfo, refreshTop, toast } from './ui.js';
const hot = window.claude?.hot;
let s;
let loadedAt = 0; // 이 기기에서 불러온 저장의 시각
const ui = { mode: { kind: 'select' }, tab: null, selected: null, grid: false, guide: false };
const cam = { x: 0, y: 0, zoom: 1 };
let ghost = null;
let pending = null; // 터치 설치 확인 대기
let logSeen = 0;
const cv = document.getElementById('cv');
const ctx = cv.getContext('2d');
function resize() {
    const dpr = devicePixelRatio || 1;
    cv.width = Math.round(innerWidth * dpr);
    cv.height = Math.round(innerHeight * dpr);
    clampCam();
}
// ───────────────────────── 카메라 ─────────────────────────
const minZoom = () => Math.max(0.35, Math.min(innerWidth / (WORLD.W + 40), innerHeight / (WORLD.BOTTOM - WORLD.TOP + 200)));
function clampCam() {
    cam.zoom = Math.max(minZoom(), Math.min(3, cam.zoom));
    const vw = innerWidth / cam.zoom, vh = innerHeight / cam.zoom;
    const x0 = -60, x1 = WORLD.W + 60 - vw;
    cam.x = x1 < x0 ? (WORLD.W - vw) / 2 : Math.max(x0, Math.min(x1, cam.x));
    const y0 = WORLD.TOP - 260, y1 = WORLD.BOTTOM + 120 - vh;
    cam.y = y1 < y0 ? (y0 + y1) / 2 : Math.max(y0, Math.min(y1, cam.y));
}
function focusStart() {
    cam.zoom = Math.max(minZoom(), Math.min(2, innerWidth / (16 * CELL)));
    const vw = innerWidth / cam.zoom, vh = innerHeight / cam.zoom;
    cam.x = 10 * CELL - vw / 2;
    cam.y = 0 - vh * 0.42;
    clampCam();
}
const toWorld = (sx, sy) => ({ x: sx / cam.zoom + cam.x, y: sy / cam.zoom + cam.y });
function zoomAt(sx, sy, f) {
    const w = toWorld(sx, sy);
    cam.zoom *= f;
    clampCam();
    cam.x = w.x - sx / cam.zoom;
    cam.y = w.y - sy / cam.zoom;
    clampCam();
}
// ───────────────────────── 모드 ─────────────────────────
function setMode(m) {
    ui.mode = m;
    ghost = null;
    pending = null;
    document.getElementById('confirm').hidden = true;
    if (m.kind === 'dig')
        toast('끌어서 굴착 범위를 고르세요. 이미 고른 칸에서 시작하면 취소됩니다.');
    if (m.kind === 'fill')
        toast('끌어서 메울 범위를 고르세요. 가로 한 줄을 메우면 층을 나누는 바닥이 됩니다.');
    if (m.kind === 'build') {
        if (lastPointer !== 'mouse' && m.def !== 'elevator') {
            // 터치: 화면 가운데에 미리보기를 띄우고, 끌어서 옮긴 뒤 "설치"로 확정
            const w = toWorld(innerWidth / 2, innerHeight * 0.5);
            pending = { def: m.def, ...anchorFor(m.def, w.x, w.y) };
            ghost = { kind: 'build', ...pending };
            showConfirm();
            toast(`${BUILDING_BY_ID[m.def].name}: 미리보기를 끌어서 위치를 맞추고 설치를 누르세요`);
        }
        else {
            toast(`${BUILDING_BY_ID[m.def].name}: 놓을 곳을 누르세요${m.def === 'elevator' ? ' (세로로 끌면 여러 칸)' : ''}. 그만두려면 👆선택`);
        }
    }
    refreshBar(s, ui);
}
function anchorFor(def, wx, wy) {
    const d = BUILDING_BY_ID[def];
    const col = Math.floor(wx / CELL) - Math.floor((d.w - 1) / 2);
    return snap(def, Math.floor(wy / CELL) - (d.h - 1), col);
}
/** 위치 보정: 지도 안으로, 지상 시설은 지면 위로, 지하 시설은 그 공간의 바닥으로 */
function snap(def, row, col) {
    const d = BUILDING_BY_ID[def];
    col = Math.max(0, Math.min(COLS - d.w, col));
    if (d.zone === 'surface')
        return { row: -d.h, col };
    row = Math.max(0, Math.min(UNDER_ROWS - d.h, row));
    if (d.id === 'elevator')
        return { row, col };
    let bottom = row + d.h - 1;
    const cc = col + Math.floor((d.w - 1) / 2);
    if (s.cells[bottom]?.[cc]?.type === 'dug') {
        while (s.cells[bottom + 1]?.[cc]?.type === 'dug')
            bottom++;
    }
    return { row: Math.max(0, bottom - (d.h - 1)), col };
}
function tryPlace(def, row, col) {
    const r = place(s, def, row, col);
    if (!r.ok) {
        toast(r.reason, 'warn');
        return false;
    }
    refreshBar(s, ui);
    dirty = true;
    return true;
}
function showConfirm() {
    const box = document.getElementById('confirm');
    if (!pending) {
        box.hidden = true;
        return;
    }
    const c = canPlace(s, pending.def, pending.row, pending.col);
    document.getElementById('confirmText').textContent = c.ok ? `${BUILDING_BY_ID[pending.def].name} 여기에 지을까요?` : c.reason;
    document.getElementById('confirmOk').disabled = !c.ok;
    box.hidden = false;
}
document.getElementById('confirmOk').addEventListener('click', () => {
    if (pending && tryPlace(pending.def, pending.row, pending.col)) {
        pending = null;
        ghost = null;
        showConfirm();
    }
});
document.getElementById('confirmNo').addEventListener('click', () => { pending = null; ghost = null; showConfirm(); });
function tap(sx, sy, touch) {
    const w = toWorld(sx, sy);
    if (ui.mode.kind === 'build') {
        const a = anchorFor(ui.mode.def, w.x, w.y);
        if (touch) {
            // 터치는 탭으로 미리보기만 옮기고, 설치는 "설치" 버튼으로만 한다 (실수 방지)
            pending = { def: ui.mode.def, ...a };
            ghost = { kind: 'build', ...pending };
            showConfirm();
        }
        else
            tryPlace(ui.mode.def, a.row, a.col);
        return;
    }
    if (ui.mode.kind === 'dig' || ui.mode.kind === 'fill') {
        const kind = ui.mode.kind;
        const row = Math.floor(w.y / CELL), col = Math.floor(w.x / CELL);
        const planned = s.jobs.some(j => j.kind === kind && j.row === row && j.col === col);
        toggleCell(s, kind, row, col, planned ? 'remove' : 'add');
        dirty = true;
        return;
    }
    const r = hitResident(s, w.x, w.y);
    if (r)
        ui.selected = { type: 'r', id: r.id };
    else {
        const b = hitBuilding(s, w.x, w.y);
        ui.selected = b ? { type: 'b', id: b.id } : null;
    }
    refreshInfo(s, ui);
}
function applyRect(g) {
    const r0 = Math.max(0, Math.min(g.r0, g.r1)), r1 = Math.max(g.r0, g.r1);
    const c0 = Math.max(0, Math.min(g.c0, g.c1)), c1 = Math.max(g.c0, g.c1);
    if (ui.mode.kind === 'build') {
        let n = 0, why = '';
        for (let r = r0; r <= r1; r++)
            for (let c = c0; c <= c1; c++) {
                const res = place(s, ui.mode.def, r, c);
                if (res.ok)
                    n++;
                else
                    why = res.reason;
            }
        if (n)
            toast(`승강기 ${n}칸 공사 예약`, 'good');
        else if (why)
            toast(why, 'warn');
        refreshBar(s, ui);
        dirty = true;
        return;
    }
    const kind = ui.mode.kind === 'fill' ? 'fill' : 'dig';
    for (let r = r0; r <= r1; r++)
        for (let c = c0; c <= c1; c++)
            toggleCell(s, kind, r, c, g.remove ? 'remove' : 'add');
    dirty = true;
}
// ───────────────────────── 입력 ─────────────────────────
const ptrs = new Map();
let press = null;
let lastPointer = matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse';
let pinch = null;
cv.addEventListener('pointerdown', e => {
    try {
        cv.setPointerCapture(e.pointerId);
    }
    catch { /* 일부 환경에서 실패해도 계속 */ }
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
        press = null;
        if (ghost?.kind === 'rect')
            ghost = null;
        return;
    }
    lastPointer = e.pointerType;
    const painting = ui.mode.kind === 'dig' || ui.mode.kind === 'fill' || (ui.mode.kind === 'build' && ui.mode.def === 'elevator');
    press = { x: e.clientX, y: e.clientY, moved: false, pan: e.button === 1 || e.button === 2 || !painting, type: e.pointerType };
    // 미리보기(또는 그 둘레 반 칸)를 잡으면 끌어서 위치를 옮긴다
    if (pending && ui.mode.kind === 'build' && e.button === 0) {
        const d = BUILDING_BY_ID[pending.def], w = toWorld(e.clientX, e.clientY), m = CELL * 0.75;
        const x = pending.col * CELL, y = pending.row * CELL;
        if (w.x >= x - m && w.x <= x + d.w * CELL + m && w.y >= y - m && w.y <= y + d.h * CELL + m) {
            press.grab = { ox: w.x - x, oy: w.y - y };
            press.pan = false;
        }
    }
});
cv.addEventListener('pointermove', e => {
    const p = ptrs.get(e.pointerId);
    if (pinch && ptrs.size >= 2 && p) {
        p.x = e.clientX;
        p.y = e.clientY;
        const [a, b] = [...ptrs.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        cam.x -= (mx - pinch.mx) / cam.zoom;
        cam.y -= (my - pinch.my) / cam.zoom;
        clampCam();
        if (pinch.d > 10)
            zoomAt(mx, my, d / pinch.d);
        pinch = { d, mx, my };
        return;
    }
    if (press && p) {
        const dx = e.clientX - p.x, dy = e.clientY - p.y;
        if (!press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6)
            press.moved = true;
        if (press.moved) {
            if (press.grab && pending) {
                const w = toWorld(e.clientX, e.clientY);
                const a = snap(pending.def, Math.round((w.y - press.grab.oy) / CELL), Math.round((w.x - press.grab.ox) / CELL));
                if (a.row !== pending.row || a.col !== pending.col) {
                    pending = { ...pending, ...a };
                    ghost = { kind: 'build', ...pending };
                    showConfirm();
                }
            }
            else if (press.pan) {
                cam.x -= dx / cam.zoom;
                cam.y -= dy / cam.zoom;
                clampCam();
            }
            else {
                const a = toWorld(press.x, press.y), b = toWorld(e.clientX, e.clientY);
                const r0 = Math.floor(a.y / CELL), c0 = Math.floor(a.x / CELL);
                const mk = ui.mode.kind;
                const remove = (mk === 'dig' || mk === 'fill') && s.jobs.some(j => j.kind === mk && j.row === r0 && j.col === c0);
                ghost = { kind: 'rect', r0, c0, r1: Math.floor(b.y / CELL), c1: Math.floor(b.x / CELL), remove, fill: mk === 'fill' };
            }
        }
        p.x = e.clientX;
        p.y = e.clientY;
    }
    if (!press && !pending && e.pointerType === 'mouse' && ui.mode.kind === 'build') {
        const w = toWorld(e.clientX, e.clientY);
        ghost = { kind: 'build', def: ui.mode.def, ...anchorFor(ui.mode.def, w.x, w.y) };
    }
});
const up = (e) => {
    ptrs.delete(e.pointerId);
    if (pinch) {
        if (ptrs.size < 2)
            pinch = null;
        press = null;
        return;
    }
    if (!press)
        return;
    if (press.grab && press.moved) { /* 미리보기 끌기 끝: 위치 유지, 설치 버튼 대기 */ }
    else if (!press.moved && e.button !== 2)
        tap(e.clientX, e.clientY, press.type !== 'mouse');
    else if (ghost?.kind === 'rect') {
        applyRect(ghost);
        ghost = null;
    }
    press = null;
};
cv.addEventListener('pointerup', up);
cv.addEventListener('pointercancel', e => { ptrs.delete(e.pointerId); press = null; pinch = null; if (ghost?.kind === 'rect')
    ghost = null; });
cv.addEventListener('contextmenu', e => { e.preventDefault(); if (ui.mode.kind !== 'select')
    setMode({ kind: 'select' }); });
cv.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
document.addEventListener('gesturestart', e => e.preventDefault());
let prevSpeed = 1;
function setSpeed(v) {
    if (v === 0 && s.speed !== 0)
        prevSpeed = s.speed;
    s.speed = v;
    refreshTop(s);
}
addEventListener('keydown', e => {
    if (e.target instanceof HTMLInputElement)
        return;
    const k = e.key.toLowerCase();
    if (k === ' ') {
        e.preventDefault();
        setSpeed(s.speed === 0 ? prevSpeed : 0);
    }
    if (k === '1')
        setSpeed(1);
    if (k === '2')
        setSpeed(2);
    if (k === '3')
        setSpeed(4);
    if (k === 'escape') {
        ui.tab = null;
        setMode({ kind: 'select' });
    }
    if (k === 'g')
        ui.grid = !ui.grid;
    const pan = 40 / cam.zoom;
    if (k === 'arrowleft' || k === 'a')
        cam.x -= pan;
    if (k === 'arrowright' || k === 'd')
        cam.x += pan;
    if (k === 'arrowup' || k === 'w')
        cam.y -= pan;
    if (k === 'arrowdown' || k === 's')
        cam.y += pan;
    clampCam();
});
// ───────────────────────── 저장 ─────────────────────────
let dirty = false;
let lastLocal = 0, lastCloud = 0, lastBlob = null;
function save(force = false) {
    const now = performance.now();
    if (force || now - lastLocal > 8000) {
        lastBlob = saveLocal(s);
        lastLocal = now;
        dirty = true;
    }
    if (lastBlob && dirty && (force || now - lastCloud > 30000)) {
        saveCloud(lastBlob);
        lastCloud = now;
        dirty = false;
    }
}
addEventListener('pagehide', () => save(true));
document.addEventListener('visibilitychange', () => { if (document.hidden)
    save(true); });
function startNew() {
    s = newGame();
    clearLocal();
    ui.selected = null;
    ui.tab = null;
    ui.mode = { kind: 'select' };
    logSeen = s.log.length;
    for (const l of s.log)
        toast(l.text, l.tone);
    focusStart();
    refreshBar(s, ui);
    refreshInfo(s, ui);
    overShown = false;
    loadedAt = Date.now();
    save(true);
}
// ───────────────────────── 루프 ─────────────────────────
let last = performance.now(), uiTick = 0, overShown = false;
function frame(now) {
    const dtReal = Math.min(0.1, (now - last) / 1000);
    last = now;
    let gdt = dtReal * HOURS_PER_SECOND * s.speed;
    while (gdt > 0) {
        const d = Math.min(0.02, gdt);
        step(s, d);
        gdt -= d;
    }
    const view = { cam, ghost, grid: ui.grid || ui.mode.kind !== 'select', guide: ui.guide, selected: ui.selected };
    render(ctx, s, view, now / 1000);
    uiTick += dtReal;
    if (uiTick > 0.2) {
        uiTick = 0;
        refreshTop(s);
        refreshInfo(s, ui);
        if (ui.tab)
            refreshDrawerCosts();
        while (logSeen < s.log.length) {
            const l = s.log[logSeen++];
            toast(l.text, l.tone);
        }
        if (logSeen > s.log.length)
            logSeen = s.log.length;
        if (s.speed > 0)
            save();
        if (s.gameOver && !overShown) {
            overShown = true;
            modal(`<h2>기지가 침묵했습니다</h2><p>${day(s.time)}일차에 마지막 개척민을 잃었습니다.</p>
        <div class="modal-col"><button class="modal-btn primary" id="again">다시 시작</button></div>`, box => box.querySelector('#again').addEventListener('click', () => { startNew(); document.getElementById('modal').hidden = true; }));
        }
    }
    requestAnimationFrame(frame);
}
let lastMat = -1;
function refreshDrawerCosts() {
    const m = Math.floor(s.res.materials) + Math.floor(s.res.research) * 1000;
    if (m !== lastMat) {
        lastMat = m;
        refreshBar(s, ui);
    }
}
// ───────────────────────── 시작 ─────────────────────────
function boot(data) {
    const snap = data?.save;
    const local = loadLocal();
    s = (snap && deserialize(snap)) || (local && deserialize(local.data)) || newGame();
    loadedAt = local?.savedAt ?? 0;
    logSeen = s.log.length;
    hot?.snapshot(() => ({ save: serialize(s) }));
    initUi(() => s, ui, { setMode, setSpeed, newGame: startNew, changed: () => { dirty = true; } });
    resize();
    addEventListener('resize', resize);
    focusStart();
    refreshBar(s, ui);
    refreshTop(s);
    loadAssets();
    let seen = false;
    try {
        seen = !!localStorage.getItem('outpost-help');
        localStorage.setItem('outpost-help', '1');
    }
    catch { /* 무시 */ }
    if (!seen && !local)
        modal(HELP_HTML);
    else
        toast(`${day(s.time)}일차 기지로 돌아왔어요.`, 'good');
    requestAnimationFrame(frame);
    // 다른 기기에서 더 나중에 저장한 진행이 있으면 불러온다
    connectCloud().then(cloud => {
        if (!cloud || cloud.savedAt <= loadedAt + 1000)
            return;
        const cs = deserialize(cloud.data);
        if (!cs)
            return;
        s = cs;
        logSeen = s.log.length;
        ui.selected = null;
        refreshBar(s, ui);
        refreshInfo(s, ui);
        toast('계정에 저장된 최신 진행을 불러왔어요.', 'good');
    });
}
window.__game = () => s; // 디버그용
window.__dbg = () => ({ cam, pending });
if (hot?.ready)
    hot.ready(boot);
else
    boot(hot?.data ?? null);
