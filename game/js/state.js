import { BUILDING_BY_ID, COLS, LOOKS, NAMES, START_RESOURCES, TRAITS, UNDER_ROWS, } from './config.js';
import { Rng } from './rng.js';
export const day = (t) => Math.floor(t / 24) + 1;
export const hour = (t) => t % 24;
export const newId = (s) => s.nextId++;
export function cellAt(s, row, col) {
    if (row < 0 || row >= UNDER_ROWS || col < 0 || col >= COLS)
        return null;
    return s.cells[row][col];
}
export const bById = (s, id) => id == null ? undefined : s.buildings.find(b => b.id === id);
export const rById = (s, id) => id == null ? undefined : s.residents.find(r => r.id === id);
export function makeResident(s, rng, row, x) {
    const used = new Set(s.residents.map(r => r.name));
    const pool = NAMES.filter(n => !used.has(n));
    return {
        id: newId(s),
        name: pool.length ? rng.pick(pool) : `개척민${s.residents.length + 1}`,
        trait: rng.pick(TRAITS).id,
        look: rng.int(0, LOOKS - 1),
        row, x, vy: 0, vFrom: row, facing: 1,
        satiety: rng.range(70, 95), energy: rng.range(70, 95), mood: 70, health: 100,
        state: 'idle', task: null, path: [], thinkIn: 0, bubble: '', walkPhase: rng.range(0, 6),
    };
}
/** 지상 시설의 맨 위 행 */
export const surfaceTop = (h) => -h;
export function placeBuilding(s, def, row, col, built) {
    const d = BUILDING_BY_ID[def];
    const b = {
        id: newId(s), def, row, col, built, progress: built ? 1 : 0,
        broken: false, enabled: true, priority: 1, workers: [], powered: true, starved: null,
    };
    s.buildings.push(b);
    if (d.zone === 'surface') {
        for (let c = col; c < col + d.w; c++)
            s.surface[c] = b.id;
    }
    else {
        for (let r = row; r < row + d.h; r++)
            for (let c = col; c < col + d.w; c++)
                s.cells[r][c].building = b.id;
    }
    if (!built)
        s.jobs.push({ id: newId(s), kind: 'build', row, col, building: b.id, progress: 0, assignee: null, paid: true });
    return b;
}
export function newGame(seed = Math.floor(Math.random() * 1e9)) {
    const rng = new Rng(seed);
    const cells = [];
    for (let r = 0; r < UNDER_ROWS; r++) {
        const row = [];
        for (let c = 0; c < COLS; c++)
            row.push({ type: 'rock', deposit: null, building: null });
        cells.push(row);
    }
    // 자원 매장층: 덩어리 모양으로 흩뿌림
    const blob = (kind, r0, r1, size) => {
        let r = rng.int(r0, r1), c = rng.int(1, COLS - 2);
        for (let i = 0; i < size; i++) {
            if (r >= 0 && r < UNDER_ROWS && c >= 0 && c < COLS)
                cells[r][c].deposit = kind;
            if (rng.next() < 0.5)
                c += rng.next() < 0.5 ? -1 : 1;
            else
                r += rng.next() < 0.5 ? -1 : 1;
            r = Math.max(r0, Math.min(r1, r));
        }
    };
    for (let i = 0; i < 5; i++)
        blob('ice', 5, 11, rng.int(4, 7));
    for (let i = 0; i < 7; i++)
        blob('ore', 8, 20, rng.int(4, 7));
    for (let i = 0; i < 4; i++)
        blob('heat', 19, 24, rng.int(4, 7));
    // 시작 지점 근처에 꼭 있어야 하는 매장층
    for (let c = 14; c <= 16; c++)
        cells[4][c].deposit = 'ice';
    for (let c = 4; c <= 6; c++)
        cells[9][c].deposit = 'ore';
    const s = {
        version: 2, seed, time: 6, speed: 1, cells,
        surface: new Array(COLS).fill(null),
        buildings: [], jobs: [], residents: [],
        res: { ...START_RESOURCES },
        unlocked: [], events: [], log: [], nextId: 1,
        lastSupplyDay: 1, rollDay: 0, gameOver: false,
        rates: { power: 0, oxygen: 0, water: 0, food: 0, materials: 0, ore: 0, research: 0 },
    };
    // 시작 기지: 승강로(9열, 0~3행) + 첫 지하 방(10~17열, 1~3행)
    for (let r = 0; r <= 3; r++) {
        cells[r][9].type = 'dug';
        cells[r][9].deposit = null;
    }
    for (let r = 1; r <= 3; r++)
        for (let c = 10; c <= 17; c++) {
            cells[r][c].type = 'dug';
            cells[r][c].deposit = null;
        }
    placeBuilding(s, 'lander', -4, 2, true);
    placeBuilding(s, 'solar', -2, 11, true);
    for (let r = 0; r <= 3; r++)
        placeBuilding(s, 'elevator', r, 9, true);
    for (let i = 0; i < 3; i++)
        s.residents.push(makeResident(s, rng, -1, (3 + i * 1.5) * 32 + 16));
    s.log.push({ time: s.time, text: '착륙 완료. 전초기지 건설을 시작합니다.', tone: 'good' });
    s.log.push({ time: s.time, text: '산소가 줄고 있어요. 얼음 채굴기와 산소생성기를 지으세요.', tone: 'warn' });
    return s;
}
