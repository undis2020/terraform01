import { BUILDING_BY_ID, COLS, UNDER_ROWS } from './config.js';
// 저장 형식: 칸 정보는 한 글자씩 문자열로 압축하고, 시설이 차지한 칸은 불러올 때 다시 계산한다.
// 칸 코드: r=암반 d=파낸 칸, 대문자 I/O/H = 매장층이 있는 암반(얼음/광맥/지열)
const KEY = 'outpost-save-v2';
const DEP = { I: 'ice', O: 'ore', H: 'heat' };
const DEP_CODE = { ice: 'I', ore: 'O', heat: 'H' };
export function serialize(s) {
    const cells = s.cells.map(row => row.map(c => (c.type === 'dug' ? 'd' : c.deposit ? DEP_CODE[c.deposit] : 'r')).join('')).join('');
    const { cells: _c, surface: _s, ...rest } = s;
    void _c;
    void _s;
    return JSON.stringify({ ...rest, cellCodes: cells });
}
export function deserialize(json) {
    try {
        const o = JSON.parse(json);
        if (o.version !== 2 || typeof o.cellCodes !== 'string' || o.cellCodes.length !== COLS * UNDER_ROWS)
            return null;
        const cells = [];
        for (let r = 0; r < UNDER_ROWS; r++) {
            const row = [];
            for (let c = 0; c < COLS; c++) {
                const ch = o.cellCodes[r * COLS + c];
                row.push({ type: ch === 'd' ? 'dug' : 'rock', deposit: DEP[ch] ?? null, building: null });
            }
            cells.push(row);
        }
        const surface = new Array(COLS).fill(null);
        for (const b of o.buildings) {
            const d = BUILDING_BY_ID[b.def];
            if (!d)
                return null;
            if (d.zone === 'surface')
                for (let c = b.col; c < b.col + d.w; c++)
                    surface[c] = b.id;
            else
                for (let r = b.row; r < b.row + d.h; r++)
                    for (let c = b.col; c < b.col + d.w; c++)
                        cells[r][c].building = b.id;
        }
        delete o.cellCodes;
        return { ...o, cells, surface };
    }
    catch {
        return null;
    }
}
export function saveLocal(s) {
    const blob = { savedAt: Date.now(), data: serialize(s) };
    try {
        localStorage.setItem(KEY, JSON.stringify(blob));
    }
    catch { /* 저장소 없음 */ }
    return blob;
}
export function loadLocal() {
    try {
        const raw = localStorage.getItem(KEY);
        return raw ? JSON.parse(raw) : null;
    }
    catch {
        return null;
    }
}
export function clearLocal() { try {
    localStorage.removeItem(KEY);
}
catch { /* 무시 */ } }
let docRef = null;
export async function connectCloud() {
    const cl = window.claude;
    if (!cl?.use)
        return null;
    try {
        const [db, user] = await Promise.all([cl.use('db'), cl.use('user')]);
        if (!db || !user)
            return null;
        const id = await user.id();
        docRef = db.doc(`data/users/${id}/save`);
        const snap = await docRef.get();
        if (!snap.exists)
            return null;
        const v = snap.data();
        return typeof v?.data === 'string' ? v : null;
    }
    catch {
        return null;
    }
}
let writing = false;
export async function saveCloud(blob) {
    if (!docRef || writing)
        return;
    writing = true;
    try {
        await docRef.set(blob);
    }
    catch { /* 무시 */ }
    finally {
        writing = false;
    }
}
