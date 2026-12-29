import { COLS, SURF_ROWS, UNDER_ROWS } from './config.js';
// 이동 그래프. 노드 = (행, 열). 지상은 행 -1 한 줄만 걸어 다닌다.
// 지하에서 설 수 있는 칸: 파낸 칸 + 머리 위 칸도 비어 있음 + 발밑이 단단함.
// 승강기 칸은 공중이어도 설 수 있고, 위아래 승강기 칸과 이어진다.
const ROW0 = -1; // 노드 행 범위: -1 ~ UNDER_ROWS-1
const NR = UNDER_ROWS + 1;
const N = NR * COLS;
const idx = (row, col) => (row - ROW0) * COLS + col;
export const isOpen = (s, row, col) => {
    if (col < 0 || col >= COLS)
        return false;
    if (row < 0)
        return row >= -SURF_ROWS;
    if (row >= UNDER_ROWS)
        return false;
    return s.cells[row][col].type === 'dug';
};
export const isSolid = (s, row, col) => {
    if (row >= UNDER_ROWS)
        return true;
    if (row < 0)
        return false;
    return s.cells[row][col].type === 'rock';
};
export function isElevator(s, row, col, includePlanned = false) {
    if (row < 0 || row >= UNDER_ROWS || col < 0 || col >= COLS)
        return false;
    const id = s.cells[row][col].building;
    if (id == null)
        return false;
    const b = s.buildings.find(x => x.id === id);
    return !!b && b.def === 'elevator' && (includePlanned || b.built);
}
export function standable(s, row, col) {
    if (col < 0 || col >= COLS)
        return false;
    if (row === -1)
        return true;
    if (row < 0 || row >= UNDER_ROWS)
        return false;
    if (!isOpen(s, row, col))
        return false;
    if (isElevator(s, row, col))
        return true;
    return isSolid(s, row + 1, col) && isOpen(s, row - 1, col);
}
const vLink = (s, row, col) => // row ↔ row+1
 isElevator(s, row + 1, col) && (row === -1 || isElevator(s, row, col));
export function bfs(s, row, col) {
    const dist = new Int32Array(N).fill(-1);
    const prev = new Int32Array(N).fill(-1);
    if (row < ROW0 || row >= UNDER_ROWS || col < 0 || col >= COLS)
        return { dist, prev };
    const q = [idx(row, col)];
    dist[q[0]] = 0;
    for (let h = 0; h < q.length; h++) {
        const cur = q[h];
        const r = Math.floor(cur / COLS) + ROW0, c = cur % COLS;
        const push = (nr, nc) => {
            const ni = idx(nr, nc);
            if (dist[ni] !== -1)
                return;
            dist[ni] = dist[cur] + 1;
            prev[ni] = cur;
            q.push(ni);
        };
        if (standable(s, r, c - 1))
            push(r, c - 1);
        if (standable(s, r, c + 1))
            push(r, c + 1);
        // 한 칸 높이 차이는 걸어서 오르내린다 (계단처럼)
        if (r >= 0)
            for (const dc of [-1, 1]) {
                if (r + 1 < UNDER_ROWS && standable(s, r + 1, c + dc) && !standable(s, r, c + dc))
                    push(r + 1, c + dc);
                if (r - 1 >= 0 && standable(s, r - 1, c + dc) && isOpen(s, r - 2, c))
                    push(r - 1, c + dc);
            }
        if (r < UNDER_ROWS - 1 && vLink(s, r, c))
            push(r + 1, c);
        if (r > ROW0 && vLink(s, r - 1, c))
            push(r - 1, c);
    }
    return { dist, prev };
}
export function distTo(b, row, col) {
    if (col < 0 || col >= COLS || row < ROW0 || row >= UNDER_ROWS)
        return -1;
    return b.dist[idx(row, col)];
}
export function pathTo(b, row, col) {
    let cur = idx(row, col);
    if (b.dist[cur] < 0)
        return [];
    const out = [];
    while (b.prev[cur] !== -1) {
        out.push({ row: Math.floor(cur / COLS) + ROW0, col: cur % COLS });
        cur = b.prev[cur];
    }
    return out.reverse();
}
/** 주민이 (nr, nc)에 서서 손이 닿는 칸인가: 좌우 1칸, 발밑 1칸 ~ 머리 위 2칸 (공구 길이 포함) */
export const inReach = (nr, nc, r, c) => Math.abs(c - nc) <= 1 && r >= nr - 3 && r <= nr + 1;
/** 대상 칸들 중 하나에 손이 닿는, 가장 가까운 설 자리 */
export function nearestStand(s, b, targets, avoidBody = false) {
    let best = null;
    const seen = new Set();
    for (const t of targets) {
        for (let nr = t.row - 1; nr <= t.row + 3; nr++) {
            for (let nc = t.col - 1; nc <= t.col + 1; nc++) {
                if (nr < ROW0 || nr >= UNDER_ROWS || nc < 0 || nc >= COLS)
                    continue;
                const k = idx(nr, nc);
                if (seen.has(k))
                    continue;
                seen.add(k);
                if (!inReach(nr, nc, t.row, t.col))
                    continue;
                // 메우기: 자기 몸이 있는 칸(발 칸, 머리 칸)은 메울 수 없다
                if (avoidBody && targets.some(q => q.col === nc && (q.row === nr || q.row === nr - 1)))
                    continue;
                const d = b.dist[k];
                if (d < 0)
                    continue;
                if (!best || d < best.d)
                    best = { row: nr, col: nc, d };
            }
        }
    }
    return best;
}
