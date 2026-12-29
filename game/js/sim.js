import { BASE_CAPACITY, BUILDING_BY_ID, CELL, COLS, DEMOLISH_REFUND, DEPOSIT_BONUS, DIG_HOURS, ELEVATOR_HOURS_PER_CELL, EVENTS, FILL_HOURS, NEEDS, REPAIR_COST, REPAIR_HOURS, RESOURCES, UNDER_ROWS, WALK_SPEED, } from './config.js';
import { bfs, distTo, isElevator, nearestStand, pathTo, standable } from './path.js';
import { rnd } from './rng.js';
import { bById, cellAt, day, hour, makeResident, placeBuilding, rById, } from './state.js';
const RES_KEYS = RESOURCES.map(r => r.key);
const defOf = (b) => BUILDING_BY_ID[b.def];
const has = (b, sp) => !!defOf(b).specials?.includes(sp);
const alive = (s) => s.residents.filter(r => r.state !== 'dead');
export function log(s, text, tone = 'info') {
    s.log.push({ time: s.time, text, tone });
    if (s.log.length > 60)
        s.log.splice(0, s.log.length - 60);
}
export const operational = (b) => b.built && !b.broken && b.enabled;
// ───────────────────────── 저장 한도 ─────────────────────────
export function capacities(s) {
    const cap = { ...BASE_CAPACITY };
    for (const b of s.buildings) {
        if (!b.built)
            continue;
        const c = defOf(b).capacity;
        if (c)
            for (const k in c)
                cap[k] += c[k];
    }
    return cap;
}
// ───────────────────────── 환경 ─────────────────────────
export function sunFactor(t) {
    const h = hour(t);
    if (h < 6 || h > 18)
        return 0;
    return Math.sin(Math.PI * (h - 6) / 12);
}
export const activeEvent = (s, kind) => s.events.find(e => e.kind === kind && e.begun && s.time < e.start + e.duration);
/** 건물의 바닥 아래 칸들 (매장층 확인용) */
export function floorBelow(b, d) {
    const out = [];
    for (let c = b.col; c < b.col + d.w; c++)
        out.push({ row: b.row + d.h, col: c });
    return out;
}
export function footprint(b, d) {
    const out = [];
    for (let r = b.row; r < b.row + d.h; r++)
        for (let c = b.col; c < b.col + d.w; c++)
            out.push({ row: r, col: c });
    return out;
}
// ───────────────────────── 경제 ─────────────────────────
function presentWorkers(s, b) {
    let n = 0;
    for (const id of b.workers) {
        const r = rById(s, id);
        if (r && r.state === 'working' && r.task?.kind === 'staff' && r.task.building === b.id && !r.path.length)
            n++;
    }
    return n;
}
function economy(s, dt) {
    const before = { ...s.res };
    const cap = capacities(s);
    const sun = sunFactor(s.time) * (activeEvent(s, 'dust') ? EVENTS.dustSolar : 1);
    const list = s.buildings.filter(operational);
    list.sort((a, b) => (Number(!!defOf(b).critical) - Number(!!defOf(a).critical)) || (b.priority - a.priority) || (a.id - b.id));
    const add = (p, f) => {
        if (p)
            for (const k in p)
                s.res[k] += p[k] * f * dt;
    };
    for (const b of s.buildings) {
        b.powered = false;
        b.starved = null;
    }
    // 1) 투입 없이 만드는 시설 먼저
    for (const b of list) {
        const d = defOf(b);
        if (d.consumes)
            continue;
        if (d.workers && presentWorkers(s, b) === 0)
            continue;
        b.powered = true;
        add(d.produces, has(b, 'solar') ? sun : 1);
    }
    // 2) 투입이 필요한 시설: 우선순위 순서대로 자원을 받는다
    for (const b of list) {
        const d = defOf(b);
        if (!d.consumes)
            continue;
        let f = 1;
        if (d.workers) {
            f = presentWorkers(s, b) / d.workers;
            if (f === 0) {
                b.starved = '일할 사람 없음';
                continue;
            }
        }
        let ok = true;
        for (const k in d.consumes) {
            if (s.res[k] < d.consumes[k] * f * dt) {
                ok = false;
                b.starved = RESOURCES.find(r => r.key === k).name;
                break;
            }
        }
        if (!ok)
            continue;
        for (const k in d.consumes)
            s.res[k] -= d.consumes[k] * f * dt;
        add(d.produces, f);
        b.powered = true;
    }
    // 3) 주민 호흡
    const breathe = alive(s).length * NEEDS.oxygenUse * dt;
    s.res.oxygen -= breathe;
    if (s.res.oxygen < 0)
        s.res.oxygen = 0;
    for (const k of RES_KEYS) {
        s.res[k] = Math.max(0, Math.min(cap[k], s.res[k]));
        const rate = (s.res[k] - before[k]) / dt;
        const a = 1 - Math.exp(-dt / 0.5);
        s.rates[k] += (rate - s.rates[k]) * a;
    }
}
// ───────────────────────── 주민 ─────────────────────────
const footY = (row) => (row + 1) * CELL;
export const residentY = (r) => r.vy > 0 ? footY(r.vFrom) + (footY(r.path[0]?.row ?? r.row) - footY(r.vFrom)) * r.vy : footY(r.row);
export const residentCol = (r) => Math.max(0, Math.min(COLS - 1, Math.floor(r.x / CELL)));
function release(s, r) {
    const t = r.task;
    if (!t)
        return;
    if (t.kind === 'staff') {
        const b = bById(s, t.building);
        if (b)
            b.workers = b.workers.filter(id => id !== r.id);
    }
    if (t.kind === 'job') {
        const j = s.jobs.find(j => j.id === t.job);
        if (j && j.assignee === r.id)
            j.assignee = null;
    }
    r.task = null;
}
function setTask(s, r, task, g) {
    release(s, r);
    r.task = task;
    r.path = pathTo(g, task.row, task.col);
    if (task.kind === 'staff')
        bById(s, task.building).workers.push(r.id);
    if (task.kind === 'job')
        s.jobs.find(j => j.id === task.job).assignee = r.id;
    r.state = r.path.length ? 'walking' : 'idle';
}
const centerX = (col, w) => (col + w / 2) * CELL;
/** 시설 안에서 주민이 설 자리 (바닥 행) */
function spotIn(s, g, b, slot, slots) {
    const d = defOf(b);
    const row = d.zone === 'surface' ? -1 : b.row + d.h - 1;
    const span = d.w * CELL;
    const x = b.col * CELL + span * (slot + 1) / (slots + 1);
    const col = Math.floor(x / CELL);
    return distTo(g, row, col) >= 0 ? { row, col, x, d: distTo(g, row, col) } : null;
}
function users(s, b, kind) {
    return s.residents.filter(r => r.state !== 'dead' && r.task?.kind === kind && r.task.building === b.id).length;
}
function nearestPlace(s, g, r, pick, kind) {
    // pick: 자리 수 (0이면 제외)
    let best = null;
    for (const b of s.buildings) {
        if (!operational(b))
            continue;
        const slots = pick(b);
        if (!slots)
            continue;
        const used = users(s, b, kind) - (r.task?.kind === kind && r.task.building === b.id ? 1 : 0);
        if (used >= slots)
            continue;
        const sp = spotIn(s, g, b, used, slots);
        if (sp && (!best || sp.d < best.d))
            best = { b, ...sp };
    }
    return best;
}
function jobTargets(s, j) {
    if (j.kind === 'dig' || j.kind === 'fill')
        return [{ row: j.row, col: j.col }];
    const b = bById(s, j.building);
    const d = defOf(b);
    if (d.zone === 'surface') {
        const out = [];
        for (let c = b.col; c < b.col + d.w; c++)
            out.push({ row: -1, col: c });
        return out;
    }
    return footprint(b, d).filter(p => p.row === b.row + d.h - 1);
}
function jobValid(s, j) {
    if (j.kind === 'dig')
        return s.cells[j.row][j.col].type === 'rock';
    if (j.kind === 'fill')
        return s.cells[j.row][j.col].type === 'dug' && s.cells[j.row][j.col].building == null;
    const b = bById(s, j.building);
    if (!b)
        return false;
    return j.kind === 'build' ? !b.built : b.broken;
}
function think(s, r) {
    r.thinkIn = NEEDS.thinkEvery;
    if (r.vy > 0) {
        r.thinkIn = 0.05;
        return;
    }
    const g = bfs(s, r.row, residentCol(r));
    const cur = r.task;
    // 1. 치료
    if (r.health < NEEDS.healBelow) {
        const p = nearestPlace(s, g, r, b => (has(b, 'heal') ? defOf(b).seats ?? 1 : 0), 'heal');
        if (p) {
            if (cur?.kind !== 'heal')
                setTask(s, r, mk('heal', p, 0), g);
            return;
        }
    }
    // 2. 식사
    if (r.satiety < NEEDS.eatBelow && s.res.food >= NEEDS.mealFood) {
        if (cur?.kind === 'eat')
            return;
        const p = nearestPlace(s, g, r, b => (has(b, 'eat') && !has(b, 'lander') ? defOf(b).seats ?? 1 : 0), 'eat')
            ?? nearestPlace(s, g, r, b => (has(b, 'lander') ? defOf(b).seats ?? 1 : 0), 'eat');
        if (p) {
            setTask(s, r, mk('eat', p, NEEDS.mealHours), g);
            return;
        }
    }
    // 3. 잠
    if (r.energy < NEEDS.sleepBelow) {
        if (cur?.kind === 'sleep')
            return;
        const p = nearestPlace(s, g, r, b => (has(b, 'beds') && !has(b, 'lander') ? defOf(b).beds ?? 0 : 0), 'sleep')
            ?? nearestPlace(s, g, r, b => (has(b, 'lander') ? defOf(b).beds ?? 0 : 0), 'sleep');
        if (p)
            setTask(s, r, mk('sleep', p, 0), g);
        else
            setTask(s, r, { kind: 'sleep', building: null, job: null, row: r.row, col: residentCol(r), x: r.x, timer: 0, started: false }, g);
        return;
    }
    // 4. 일: 지금 하던 일이 아직 유효하면 계속
    if (cur?.kind === 'job') {
        const j = s.jobs.find(j => j.id === cur.job);
        if (j && jobValid(s, j))
            return;
    }
    if (cur?.kind === 'staff') {
        const b = bById(s, cur.building);
        if (b && operational(b))
            return;
    }
    let best = null;
    const offer = (c) => { if (!best || c.score < best.score)
        best = c; };
    for (const j of s.jobs) {
        if (j.assignee != null && j.assignee !== r.id)
            continue;
        const st = nearestStand(s, g, jobTargets(s, j), j.kind === 'fill');
        if (!st)
            continue;
        const jb = bById(s, j.building);
        const pr = (jb?.priority ?? 1) + (j.kind === 'repair' && jb && defOf(jb).critical ? 2 : 0);
        const jx = j.kind === 'dig' || j.kind === 'fill' ? (j.col + 0.5) * CELL : centerX(bById(s, j.building).col, defOf(bById(s, j.building)).w);
        const x = (st.col + 0.5) * CELL + Math.max(-10, Math.min(10, jx - (st.col + 0.5) * CELL));
        offer({
            // 굴착은 위쪽 칸부터: 아래부터 파면 위 칸에 손이 닿지 않게 된다
            score: st.d - pr * 15 - 5 + (j.kind === 'dig' ? j.row * 2 : 0),
            apply: () => setTask(s, r, { kind: 'job', building: j.building, job: j.id, row: st.row, col: st.col, x, timer: 0, started: false }, g),
        });
    }
    for (const b of s.buildings) {
        const d = defOf(b);
        if (!d.workers || !operational(b))
            continue;
        if (b.workers.length >= d.workers && !b.workers.includes(r.id))
            continue;
        const sp = spotIn(s, g, b, 0, 1);
        if (!sp)
            continue;
        // 만드는 자원이 바닥나고 있으면 그 일터가 먼저
        const cap = capacities(s);
        const short = Object.keys(d.produces ?? {}).some(k => s.res[k] < Math.max(15, cap[k] * 0.35));
        offer({
            score: sp.d - b.priority * 15 - (short ? 45 : 0),
            apply: () => setTask(s, r, { kind: 'staff', building: b.id, job: null, row: sp.row, col: sp.col, x: sp.x, timer: 0, started: false }, g),
        });
    }
    if (best) {
        best.apply();
        return;
    }
    // 5. 휴식
    if (r.mood < NEEDS.relaxBelow) {
        const p = nearestPlace(s, g, r, b => (has(b, 'lounge') ? defOf(b).seats ?? 1 : 0), 'relax');
        if (p) {
            setTask(s, r, mk('relax', p, 2), g);
            return;
        }
    }
    // 6. 어슬렁
    if (cur?.kind === 'wander' && cur.timer > 0)
        return;
    const opts = [];
    for (let dc = -4; dc <= 4; dc++) {
        const c = residentCol(r) + dc;
        if (c >= 0 && c < COLS && distTo(g, r.row, c) >= 0 && standable(s, r.row, c))
            opts.push({ row: r.row, col: c });
    }
    const o = opts.length ? rnd.pick(opts) : { row: r.row, col: residentCol(r) };
    setTask(s, r, { kind: 'wander', building: null, job: null, row: o.row, col: o.col, x: (o.col + rnd.range(0.2, 0.8)) * CELL, timer: rnd.range(0.4, 1.2), started: false }, g);
}
function mk(kind, p, timer) {
    return { kind, building: p.b.id, job: null, row: p.row, col: p.col, x: p.x, timer, started: false };
}
const workSpeed = (r) => (r.trait === 'diligent' ? 1.25 : 1) * (r.mood < 20 ? 0.6 : 1) * (r.energy <= 0 ? 0.5 : 1);
function move(s, r, dt) {
    let budget = WALK_SPEED * dt;
    while (r.path.length && budget > 0) {
        const step = r.path[0];
        if (step.row !== r.row && step.col !== residentCol(r)) {
            // 계단 한 칸: 옆 칸 경계를 넘는 순간 높이가 바뀐다
            const tx = (step.col + 0.5) * CELL, dx = tx - r.x;
            const edge = step.col > residentCol(r) ? step.col * CELL + 0.01 : (step.col + 1) * CELL - 0.01;
            const toEdge = Math.abs(edge - r.x);
            r.facing = dx > 0 ? 1 : -1;
            r.walkPhase += dt * 30;
            if (toEdge <= budget) {
                r.x = edge;
                budget -= toEdge;
                r.row = step.row;
            }
            else {
                r.x += Math.sign(dx) * budget;
                budget = 0;
            }
            continue;
        }
        if (step.row !== r.row) {
            if (r.vy === 0)
                r.vFrom = r.row;
            r.vy += dt / ELEVATOR_HOURS_PER_CELL;
            if (r.vy >= 1) {
                r.vy = 0;
                r.row = step.row;
                r.path.shift();
            }
            return;
        }
        const tx = r.path.length === 1 && r.task ? r.task.x : (step.col + 0.5) * CELL;
        const dx = tx - r.x;
        if (Math.abs(dx) <= budget) {
            r.x = tx;
            budget -= Math.abs(dx);
            r.path.shift();
        }
        else {
            r.x += Math.sign(dx) * budget;
            r.facing = dx > 0 ? 1 : -1;
            budget = 0;
        }
        r.walkPhase += dt * 30;
    }
    // 경로 끝에서 목표 x까지
    if (!r.path.length && r.task && Math.abs(r.task.x - r.x) > 0.5 && r.task.row === r.row) {
        const dx = r.task.x - r.x, m = Math.min(Math.abs(dx), budget);
        r.x += Math.sign(dx) * m;
        r.facing = dx > 0 ? 1 : -1;
        r.walkPhase += dt * 30;
    }
}
function doTask(s, r, dt) {
    const t = r.task;
    if (!t) {
        r.state = 'idle';
        return;
    }
    if (r.path.length || Math.abs(t.x - r.x) > 0.5) {
        r.state = 'walking';
        return;
    }
    const sp = workSpeed(r);
    switch (t.kind) {
        case 'job': {
            const j = s.jobs.find(j => j.id === t.job);
            if (!j || !jobValid(s, j)) {
                if (j)
                    removeJob(s, j);
                r.task = null;
                r.thinkIn = 0;
                return;
            }
            r.state = 'working';
            if (j.kind === 'dig') {
                r.facing = (j.col + 0.5) * CELL >= r.x ? 1 : -1;
                j.progress += dt * sp / DIG_HOURS(j.row);
                if (j.progress >= 1)
                    finishDig(s, j);
            }
            else if (j.kind === 'fill') {
                r.facing = (j.col + 0.5) * CELL >= r.x ? 1 : -1;
                // 누가 그 칸에 서 있으면 비켜날 때까지 기다린다
                const blockers = s.residents.filter(o => o !== r && o.state !== 'dead' && residentCol(o) === j.col && (o.row === j.row || o.row - 1 === j.row));
                if (blockers.length) {
                    for (const o of blockers)
                        if (o.state === 'idle' || o.state === 'sleeping') {
                            release(s, o);
                            o.thinkIn = 0;
                            o.energy = Math.max(o.energy, NEEDS.sleepBelow + 1);
                        }
                    return;
                }
                j.progress += dt * sp / FILL_HOURS;
                if (j.progress >= 1)
                    finishFill(s, j);
            }
            else if (j.kind === 'build') {
                const b = bById(s, j.building);
                const inRock = defOf(b).zone === 'under' && s.cells[b.row][b.col].type === 'rock';
                b.progress += dt * sp / (Math.max(0.1, defOf(b).buildHours) + (inRock ? DIG_HOURS(b.row) : 0));
                if (b.progress >= 1) {
                    b.progress = 1;
                    b.built = true;
                    removeJob(s, j);
                    for (const p of footprint(b, defOf(b))) {
                        const c = s.cells[p.row]?.[p.col];
                        if (c && c.type === 'rock') {
                            digCell(s, p.row, p.col);
                        }
                    }
                    log(s, `${defOf(b).name} 완공!`, 'good');
                    r.task = null;
                    r.thinkIn = 0;
                }
            }
            else {
                if (!j.paid && s.res.materials >= REPAIR_COST) {
                    s.res.materials -= REPAIR_COST;
                    j.paid = true;
                }
                // 자재가 없으면 임시 수리: 3배 오래 걸린다
                j.progress += dt * sp / (REPAIR_HOURS * (j.paid ? 1 : 3));
                if (j.progress >= 1) {
                    const b = bById(s, j.building);
                    b.broken = false;
                    removeJob(s, j);
                    log(s, `${defOf(b).name} 수리 완료`, 'good');
                    r.task = null;
                    r.thinkIn = 0;
                }
            }
            return;
        }
        case 'staff':
            r.state = 'working';
            return;
        case 'eat': {
            if (!t.started) {
                if (s.res.food < NEEDS.mealFood) {
                    r.task = null;
                    r.thinkIn = 0;
                    return;
                }
                s.res.food -= NEEDS.mealFood;
                s.res.water = Math.max(0, s.res.water - NEEDS.mealWater);
                t.started = true;
            }
            r.state = 'eating';
            t.timer -= dt;
            if (t.timer <= 0) {
                r.satiety = 100;
                const lander = has(bById(s, t.building), 'lander');
                r.mood += lander ? 4 : 10;
                r.task = null;
                r.thinkIn = 0;
            }
            return;
        }
        case 'sleep': {
            r.state = 'sleeping';
            const b = bById(s, t.building);
            const good = b && !has(b, 'lander');
            r.energy += (b ? NEEDS.energyRegen : NEEDS.energyRegenFloor) * dt;
            if (r.energy >= NEEDS.wakeAt) {
                r.mood += good ? 12 : b ? 4 : -6;
                r.task = null;
                r.thinkIn = 0;
            }
            return;
        }
        case 'heal': {
            r.state = 'healing';
            r.health += NEEDS.medbayHeal * dt;
            if (r.health >= 95) {
                r.task = null;
                r.thinkIn = 0;
            }
            return;
        }
        case 'relax': {
            r.state = 'relaxing';
            r.mood += NEEDS.loungeMood * dt;
            t.timer -= dt;
            if (r.mood >= 85 || t.timer <= 0) {
                r.task = null;
                r.thinkIn = 0;
            }
            return;
        }
        case 'wander': {
            r.state = 'idle';
            r.mood += 1.5 * dt; // 한가하게 쉬면 조금씩 회복
            t.timer -= dt;
            if (t.timer <= 0) {
                r.task = null;
                r.thinkIn = 0;
            }
            return;
        }
    }
}
function updateResident(s, r, dt) {
    if (r.state === 'dead')
        return;
    const sturdy = r.trait === 'sturdy' ? 0.7 : 1;
    if (r.state !== 'eating')
        r.satiety -= NEEDS.satietyDrain * (r.trait === 'glutton' ? 1.3 : 1) * dt;
    if (r.state !== 'sleeping')
        r.energy -= NEEDS.energyDrain * (r.trait === 'sleepy' ? 1.3 : 1) * dt;
    const noAir = s.res.oxygen <= 0;
    if (noAir) {
        r.health -= NEEDS.suffocateDamage * sturdy * dt;
        r.mood -= 10 * dt;
    }
    if (r.satiety <= 0) {
        r.health -= NEEDS.starveDamage * sturdy * dt;
        r.mood -= 3 * dt;
    }
    if (!noAir && r.satiety > 20 && r.energy > 10)
        r.health += NEEDS.healthRegen * dt;
    r.mood -= (r.trait === 'optimist' ? 0.25 : 0.5) * dt;
    r.satiety = clamp(r.satiety);
    r.energy = clamp(r.energy);
    r.mood = clamp(r.mood);
    r.health = Math.min(100, r.health);
    if (r.health <= 0) {
        r.health = 0;
        release(s, r);
        r.state = 'dead';
        r.path = [];
        r.vy = 0;
        r.bubble = '';
        log(s, `${r.name}님이 숨을 거뒀습니다…`, 'bad');
        for (const o of alive(s))
            o.mood -= 20;
        return;
    }
    r.thinkIn -= dt;
    const busy = r.state === 'eating' || r.state === 'sleeping';
    const urgent = (r.satiety < 15 && s.res.food >= NEEDS.mealFood && r.task?.kind !== 'eat') || (r.energy < 8 && r.task?.kind !== 'sleep');
    if (!r.task || (!busy && (r.thinkIn <= 0 || urgent)))
        think(s, r);
    move(s, r, dt);
    doTask(s, r, dt);
    r.bubble = noAir ? '😵' : r.state === 'sleeping' ? '💤' : r.state === 'eating' ? '🍴' : r.state === 'working' ? '🔧'
        : r.state === 'healing' ? '🩹' : r.state === 'relaxing' ? '♪' : r.satiety < 15 ? '🍞' : r.mood < 25 ? '☁' : '';
}
const clamp = (v) => Math.max(0, Math.min(100, v));
// ───────────────────────── 작업 ─────────────────────────
function removeJob(s, j) {
    s.jobs = s.jobs.filter(x => x !== j);
    for (const r of s.residents)
        if (r.task?.job === j.id) {
            r.task = null;
            r.thinkIn = 0;
        }
}
function finishDig(s, j) {
    digCell(s, j.row, j.col);
    removeJob(s, j);
    settle(s);
}
function finishFill(s, j) {
    const c = s.cells[j.row][j.col];
    c.type = 'rock';
    c.deposit = null;
    removeJob(s, j);
    // 막힌 길로 가던 주민은 다시 길을 찾는다
    for (const r of s.residents)
        if (r.path.length) {
            r.path = [];
            r.thinkIn = 0;
        }
}
function digCell(s, row, col) {
    const c = s.cells[row][col];
    c.type = 'dug';
    if (c.deposit) {
        const bonus = DEPOSIT_BONUS[c.deposit];
        for (const k in bonus)
            s.res[k] += bonus[k];
        c.deposit = null;
    }
}
/** 발밑이 사라진 주민은 아래로 떨어진다 */
function settle(s) {
    for (const r of s.residents) {
        if (r.vy > 0)
            continue;
        const col = residentCol(r);
        if (standable(s, r.row, col))
            continue;
        let row = r.row;
        while (row < UNDER_ROWS - 1 && !standable(s, row, col))
            row++;
        if (standable(s, row, col)) {
            const fall = row - r.row;
            r.row = row;
            r.path = [];
            r.thinkIn = 0;
            if (r.state !== 'dead')
                r.health -= Math.min(20, fall * 3);
        }
    }
}
// ───────────────────────── 사건 ─────────────────────────
function rollEvents(s) {
    const d = day(s.time);
    if (d <= s.rollDay)
        return;
    s.rollDay = d;
    const start = (d - 1) * 24;
    if (d >= 2 && rnd.next() < EVENTS.dustChance)
        s.events.push({ kind: 'dust', start: start + rnd.range(4, 18), duration: rnd.range(EVENTS.dustMinH, EVENTS.dustMaxH), warned: false, begun: false });
    if (d >= EVENTS.meteorFromDay && rnd.next() < EVENTS.meteorChance)
        s.events.push({ kind: 'meteor', start: start + rnd.range(0, 23), duration: 1, warned: false, begun: false });
    if (d >= EVENTS.breakdownFromDay && rnd.next() < EVENTS.breakdownChance)
        s.events.push({ kind: 'breakdown', start: start + rnd.range(0, 23), duration: 0, warned: true, begun: false });
}
function breakBuilding(s, b) {
    if (b.broken || !b.built)
        return;
    b.broken = true;
    for (const id of [...b.workers]) {
        const r = rById(s, id);
        if (r) {
            release(s, r);
            r.thinkIn = 0;
        }
    }
    s.jobs.push({ id: s.nextId++, kind: 'repair', row: b.row, col: b.col, building: b.id, progress: 0, assignee: null, paid: false });
}
function scare(s) { for (const r of alive(s))
    r.mood -= r.trait === 'timid' ? 15 : 5; }
function events(s) {
    rollEvents(s);
    const warn = s.buildings.some(b => operational(b) && b.powered && has(b, 'warn'));
    for (const e of s.events) {
        if (!e.warned && s.time >= e.start - EVENTS.warnHours) {
            e.warned = true;
            if (warn)
                log(s, e.kind === 'dust' ? '기상 관측소: 2시간 뒤 먼지폭풍이 옵니다.' : '기상 관측소: 2시간 뒤 유성우가 떨어집니다! 지상 인원 대피 권장', 'warn');
        }
        if (!e.begun && s.time >= e.start) {
            e.begun = true;
            if (e.kind === 'dust') {
                log(s, '먼지폭풍 시작. 태양광 효율이 크게 떨어집니다.', 'warn');
                scare(s);
            }
            if (e.kind === 'meteor') {
                const targets = s.buildings.filter(b => defOf(b).zone === 'surface' && b.built && !has(b, 'lander'));
                const n = rnd.int(EVENTS.meteorHits[0], EVENTS.meteorHits[1]);
                const hit = [];
                for (let i = 0; i < n && targets.length; i++) {
                    const b = targets.splice(rnd.int(0, targets.length - 1), 1)[0];
                    breakBuilding(s, b);
                    hit.push(defOf(b).name);
                }
                for (const r of alive(s))
                    if (r.row === -1)
                        r.health -= EVENTS.meteorInjury;
                log(s, `유성우! ${hit.length ? hit.join(', ') + ' 파손' : '피해 없음'}`, 'bad');
                scare(s);
            }
            if (e.kind === 'breakdown') {
                const cand = s.buildings.filter(b => b.built && !b.broken && !has(b, 'lander') && b.def !== 'elevator' && (defOf(b).consumes || defOf(b).produces));
                if (cand.length) {
                    const b = rnd.pick(cand);
                    breakBuilding(s, b);
                    log(s, `${defOf(b).name} 고장! 수리가 필요합니다.`, 'bad');
                }
            }
        }
        if (e.begun && e.kind === 'dust' && s.time >= e.start + e.duration && e.duration > 0) {
            for (const b of s.buildings)
                if (has(b, 'solar') && rnd.next() < EVENTS.dustBreakChance)
                    breakBuilding(s, b);
            log(s, '먼지폭풍이 지나갔습니다.', 'info');
            e.duration = -1;
        }
    }
    s.events = s.events.filter(e => !e.begun || (e.duration > 0 && s.time < e.start + e.duration));
    // 보급선
    const d = day(s.time);
    const antenna = s.buildings.some(b => operational(b) && b.powered && has(b, 'supply'));
    const pad = s.buildings.find(b => operational(b) && has(b, 'landingpad'));
    if (antenna && pad && d - s.lastSupplyDay >= EVENTS.supplyEveryDays && hour(s.time) >= EVENTS.supplyHour) {
        s.lastSupplyDay = d;
        const cap = capacities(s);
        for (const k in EVENTS.supply)
            s.res[k] = Math.min(cap[k], s.res[k] + EVENTS.supply[k]);
        const beds = s.buildings.filter(b => b.built && has(b, 'beds')).reduce((a, b) => a + (defOf(b).beds ?? 0), 0);
        let msg = '보급선 도착: 자재, 식량, 물을 받았습니다.';
        if (beds > alive(s).length) {
            const nr = makeResident(s, rnd, -1, centerX(pad.col, defOf(pad).w));
            s.residents.push(nr);
            msg += ` 새 개척민 ${nr.name}님이 합류했어요!`;
        }
        log(s, msg, 'good');
    }
}
// ───────────────────────── 한 틱 ─────────────────────────
export function step(s, dt) {
    if (s.gameOver)
        return;
    s.time += dt;
    events(s);
    economy(s, dt);
    for (const r of s.residents)
        updateResident(s, r, dt);
    if (!alive(s).length) {
        s.gameOver = true;
        log(s, '모든 개척민을 잃었습니다.', 'bad');
    }
}
const no = (reason) => ({ ok: false, reason });
const yes = { ok: true, reason: '' };
export const isLocked = (s, d) => !!d.unlockRP && !s.unlocked.includes(d.id);
export function canPlace(s, id, row, col) {
    const d = BUILDING_BY_ID[id];
    if (isLocked(s, d))
        return no('연구로 해금해야 합니다');
    if (s.res.materials < d.cost)
        return no('자재가 부족합니다');
    if (col < 0 || col + d.w > COLS)
        return no('지도 밖입니다');
    if (d.zone === 'surface') {
        for (let c = col; c < col + d.w; c++) {
            if (s.surface[c] != null)
                return no('다른 시설과 겹칩니다');
            if (isElevator(s, 0, c, true))
                return no('승강기 출입구 자리입니다');
            if (s.cells[0][c].type === 'dug')
                return no('발밑이 파여 있습니다');
        }
        return yes;
    }
    if (row < 0 || row + d.h > UNDER_ROWS)
        return no('지도 밖입니다');
    if (id === 'elevator') {
        const c = s.cells[row][col];
        if (c.building != null)
            return no('다른 시설과 겹칩니다');
        if (row === 0 && s.surface[col] != null)
            return no('위에 지상 시설이 있습니다');
        if (s.jobs.some(j => (j.kind === 'dig' || j.kind === 'fill') && j.row === row && j.col === col))
            return no('굴착이나 메우기 예정인 칸입니다');
        return yes; // 암반이면 짓는 동안 함께 파낸다
    }
    for (const p of footprint({ row, col }, d)) {
        const c = s.cells[p.row][p.col];
        if (c.type !== 'dug')
            return no('먼저 땅을 파야 합니다');
        if (c.building != null)
            return no('다른 시설과 겹칩니다');
        if (s.jobs.some(j => j.kind === 'fill' && j.row === p.row && j.col === p.col))
            return no('메우기 예정인 칸입니다');
    }
    const below = floorBelow({ row, col }, d);
    for (const p of below) {
        const c = cellAt(s, p.row, p.col);
        if (c && c.type !== 'rock')
            return no('바닥 아래가 단단한 암반이어야 합니다');
    }
    if (d.requires && !below.some(p => cellAt(s, p.row, p.col)?.deposit === d.requires))
        return no(`바닥 아래에 ${{ ice: '얼음층', ore: '광맥', heat: '지열' }[d.requires]}이 있어야 합니다`);
    return yes;
}
export function place(s, id, row, col) {
    const c = canPlace(s, id, row, col);
    if (!c.ok)
        return c;
    s.res.materials -= BUILDING_BY_ID[id].cost;
    placeBuilding(s, id, row, col, false);
    for (const r of s.residents)
        if (r.task?.kind === 'wander')
            r.thinkIn = 0;
    return yes;
}
export function canDig(s, row, col) {
    const c = cellAt(s, row, col);
    if (!c)
        return no('지하가 아닙니다');
    if (c.type !== 'rock')
        return no('이미 파낸 칸입니다');
    if (c.building != null)
        return no('승강기 공사 예정 칸입니다');
    if (s.jobs.some(j => j.kind === 'dig' && j.row === row && j.col === col))
        return no('이미 굴착 예정입니다');
    if (row === 0 && s.surface[col] != null)
        return no('위에 지상 시설이 있습니다');
    const above = cellAt(s, row - 1, col);
    if (above?.building != null && bById(s, above.building)?.def !== 'elevator')
        return no('위 시설의 바닥입니다');
    return yes;
}
export function canFill(s, row, col) {
    const c = cellAt(s, row, col);
    if (!c)
        return no('지하가 아닙니다');
    if (c.type !== 'dug')
        return no('파낸 칸만 메울 수 있습니다');
    if (c.building != null)
        return no('시설이 있는 칸입니다');
    if (s.jobs.some(j => j.row === row && j.col === col && (j.kind === 'fill' || j.kind === 'dig')))
        return no('이미 작업 예정인 칸입니다');
    return yes;
}
/** 굴착(dig) 또는 메우기(fill) 예약을 넣거나 뺀다 */
export function toggleCell(s, kind, row, col, mode) {
    const j = s.jobs.find(j => j.kind === kind && j.row === row && j.col === col);
    if (mode === 'remove') {
        if (j)
            removeJob(s, j);
        return;
    }
    if (!(kind === 'dig' ? canDig(s, row, col) : canFill(s, row, col)).ok)
        return;
    s.jobs.push({ id: s.nextId++, kind, row, col, building: null, progress: 0, assignee: null, paid: true });
    for (const r of s.residents)
        if (r.task?.kind === 'wander')
            r.thinkIn = 0;
}
export const toggleDig = (s, row, col, mode) => toggleCell(s, 'dig', row, col, mode);
export function demolish(s, b) {
    if (has(b, 'lander'))
        return no('착륙선은 철거할 수 없습니다');
    const d = defOf(b);
    s.res.materials += Math.floor(d.cost * (b.built ? DEMOLISH_REFUND : 1));
    for (const id of [...b.workers]) {
        const r = rById(s, id);
        if (r)
            release(s, r);
    }
    for (const r of s.residents)
        if (r.task?.building === b.id) {
            r.task = null;
            r.thinkIn = 0;
        }
    for (const j of s.jobs.filter(j => j.building === b.id))
        removeJob(s, j);
    if (d.zone === 'surface') {
        for (let c = b.col; c < b.col + d.w; c++)
            s.surface[c] = null;
    }
    else
        for (const p of footprint(b, d))
            s.cells[p.row][p.col].building = null;
    s.buildings = s.buildings.filter(x => x !== b);
    const cap = capacities(s);
    for (const k of RES_KEYS)
        s.res[k] = Math.min(s.res[k], cap[k]);
    settle(s);
    return yes;
}
export function unlock(s, id) {
    const d = BUILDING_BY_ID[id];
    if (!isLocked(s, d))
        return yes;
    if (s.res.research < d.unlockRP)
        return no('연구 포인트가 부족합니다');
    s.res.research -= d.unlockRP;
    s.unlocked.push(id);
    log(s, `${d.name} 해금!`, 'good');
    return yes;
}
export const aliveCount = (s) => alive(s).length;
export { defOf, has };
