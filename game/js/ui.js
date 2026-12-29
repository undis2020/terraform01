import { BUILDINGS, BUILDING_BY_ID, NEEDS, RESOURCES, TRAITS } from './config.js';
import { aliveCount, capacities, defOf, demolish, isLocked, unlock } from './sim.js';
import { bById, day, hour, rById } from './state.js';
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const fmt = (n) => (Math.abs(n) >= 100 ? Math.round(n).toString() : (Math.round(n * 10) / 10).toString());
export function initUi(getS, ui, hooks) {
    // 속도
    $('speed').addEventListener('click', e => {
        const b = e.target.closest('button');
        if (b)
            hooks.setSpeed(Number(b.dataset.speed));
    });
    // 모드와 탭
    $('modes').addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b)
            return;
        if (b.dataset.mode === 'select') {
            ui.tab = null;
            hooks.setMode({ kind: 'select' });
        }
        else if (b.dataset.mode === 'dig' || b.dataset.mode === 'fill') {
            const k = b.dataset.mode;
            ui.tab = null;
            hooks.setMode(ui.mode.kind === k ? { kind: 'select' } : { kind: k });
        }
        else {
            const t = b.dataset.tab;
            ui.tab = ui.tab === t ? null : t;
            if (ui.mode.kind !== 'build')
                hooks.setMode({ kind: 'select' });
        }
        refreshBar(getS(), ui);
    });
    $('drawer').addEventListener('click', e => {
        const c = e.target.closest('.card');
        if (!c)
            return;
        const s = getS();
        const id = c.dataset.id;
        const d = BUILDING_BY_ID[id];
        if (ui.tab === 'research' || isLocked(s, d)) {
            const r = unlock(s, id);
            if (!r.ok)
                toast(r.reason, 'warn');
            hooks.changed();
            refreshBar(s, ui);
            return;
        }
        hooks.setMode(ui.mode.kind === 'build' && ui.mode.def === id ? { kind: 'select' } : { kind: 'build', def: id });
        ui.tab = null; // 고른 뒤에는 서랍을 닫아 지도를 가리지 않는다
        refreshBar(s, ui);
    });
    $('menuBtn').addEventListener('click', () => openMenu(getS, ui, hooks));
    $('info').addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b)
            return;
        const s = getS();
        const a = b.dataset.a;
        if (a === 'close') {
            ui.selected = null;
        }
        const bld = ui.selected?.type === 'b' ? bById(s, ui.selected.id) : undefined;
        if (bld) {
            if (a === 'prio')
                bld.priority = Number(b.dataset.v);
            if (a === 'toggle')
                bld.enabled = !bld.enabled;
            if (a === 'demolish') {
                if (b.dataset.armed) {
                    const r = demolish(s, bld);
                    if (!r.ok)
                        toast(r.reason, 'warn');
                    else
                        ui.selected = null;
                }
                else {
                    b.dataset.armed = '1';
                    b.textContent = '정말 철거할까요?';
                    return;
                }
            }
            hooks.changed();
        }
        refreshInfo(s, ui);
    });
}
export function refreshBar(s, ui) {
    document.querySelectorAll('#modes button').forEach(b => {
        const building = ui.mode.kind === 'build' && !ui.tab && BUILDING_BY_ID[ui.mode.def].zone === b.dataset.tab;
        const on = b.dataset.mode ? (b.dataset.mode === ui.mode.kind && !ui.tab) : (b.dataset.tab === ui.tab || building);
        b.classList.toggle('on', on);
    });
    const dr = $('drawer');
    dr.hidden = !ui.tab;
    $('info').classList.toggle('withDrawer', !!ui.tab);
    if (!ui.tab)
        return;
    let list;
    let note = '';
    if (ui.tab === 'research') {
        list = BUILDINGS.filter(b => b.unlockRP);
        note = `연구 포인트 ${fmt(s.res.research)}점. 연구실에서 모은 점수로 해금합니다.`;
    }
    else {
        list = BUILDINGS.filter(b => b.zone === ui.tab && b.buildable !== false);
        note = ui.tab === 'under' ? '파낸 공간에, 바닥이 단단한 곳에 지어요.' : '지표면 위에 지어요.';
    }
    dr.innerHTML = list.map(d => {
        const locked = isLocked(s, d);
        const sel = ui.mode.kind === 'build' && ui.mode.def === d.id;
        const cls = ['card', sel ? 'on' : '', locked ? 'lock' : '', !locked && ui.tab !== 'research' && s.res.materials < d.cost ? 'off' : ''].join(' ');
        const cost = ui.tab === 'research'
            ? (locked ? `🔬 ${d.unlockRP}점` : '해금됨 ✓')
            : locked ? `🔒 연구 ${d.unlockRP}점` : `🧱 ${d.cost}`;
        return `<button class="${cls}" data-id="${d.id}" title="${esc(d.desc)}">
      <span class="ic">${d.icon}</span><span class="nm">${esc(d.name)}</span>
      <span class="sz">${d.w}×${d.h}칸</span><span class="cost">${cost}</span></button>`;
    }).join('') + `<span class="drawer-note">${esc(note)}</span>`;
}
let lastTop = '';
export function refreshTop(s) {
    const cap = capacities(s);
    const html = RESOURCES.map(r => {
        const v = s.res[r.key], c = cap[r.key], rate = s.rates[r.key];
        const pct = r.key === 'research' ? 0 : c ? Math.min(100, (v / c) * 100) : 0;
        const low = (r.key === 'oxygen' || r.key === 'food' || r.key === 'water' || r.key === 'power') && rate < -0.05 && v < Math.max(10, -rate * 6);
        const rt = Math.abs(rate) < 0.05 ? '±0/h' : `${rate > 0 ? '+' : ''}${fmt(rate)}/h`;
        return `<div class="chip${low ? ' low' : ''}" title="${r.name}">
      <span class="ic">${r.icon}</span>
      <span class="v">${fmt(v)}${r.key === 'research' ? '' : `<small style="color:var(--dim)">/${fmt(c)}</small>`}</span>
      <span class="rt ${rate > 0.05 ? 'up' : rate < -0.05 ? 'down' : ''}">${rt}</span>
      ${r.key === 'research' ? '' : `<span class="barw"><span class="bar" style="display:block;width:${pct}%;background:${r.color}"></span></span>`}
    </div>`;
    }).join('');
    if (html !== lastTop) {
        $('res').innerHTML = html;
        lastTop = html;
    }
    const h = hour(s.time);
    $('time').textContent = `${day(s.time)}일차 ${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60 / 10) * 10).padStart(2, '0')} · 👤${aliveCount(s)}`;
    document.querySelectorAll('#speed button').forEach(b => b.classList.toggle('on', Number(b.dataset.speed) === s.speed));
}
const STATE_TEXT = {
    idle: '쉬는 중', walking: '이동 중', working: '일하는 중', eating: '식사 중', sleeping: '자는 중',
    healing: '치료 중', relaxing: '휴식 중', dead: '사망',
};
const TASK_TEXT = {
    job: '작업', staff: '근무', eat: '식사', sleep: '수면', heal: '치료', relax: '휴식', wander: '산책',
};
function needBar(label, v, color) {
    return `<div class="need"><span>${label}</span><span class="t"><span class="f" style="display:block;width:${v}%;background:${color}"></span></span><span>${Math.round(v)}</span></div>`;
}
function resList(p, sign) {
    if (!p)
        return '';
    return Object.entries(p).map(([k, v]) => `${RESOURCES.find(r => r.key === k).icon}${sign}${v}`).join(' ');
}
let lastInfo = '';
export function refreshInfo(s, ui) {
    const el = $('info');
    let html = '';
    if (ui.selected?.type === 'b') {
        const b = bById(s, ui.selected.id);
        if (b)
            html = buildingInfo(s, b);
    }
    else if (ui.selected?.type === 'r') {
        const r = rById(s, ui.selected.id);
        if (r)
            html = residentInfo(s, r);
    }
    if (!html) {
        el.hidden = true;
        ui.selected = null;
        lastInfo = '';
        return;
    }
    el.hidden = false;
    if (html !== lastInfo) {
        el.innerHTML = html;
        lastInfo = html;
    }
}
function buildingInfo(s, b) {
    const d = defOf(b);
    const st = !b.built ? `🚧 건설 중 ${Math.round(b.progress * 100)}%`
        : b.broken ? '🔧 고장, 수리 대기'
            : !b.enabled ? '⏸ 꺼짐'
                : b.starved ? `⚠️ 멈춤: ${b.starved}`
                    : '✅ 가동 중';
    const rows = [];
    rows.push(['크기', `${d.w}×${d.h}칸`]);
    if (d.consumes)
        rows.push(['소비 /h', resList(d.consumes, '-')]);
    if (d.produces)
        rows.push(['생산 /h', resList(d.produces, '+') + (d.specials?.includes('solar') ? ' (낮에만)' : '')]);
    if (d.capacity)
        rows.push(['저장', resList(d.capacity, '+')]);
    if (d.beds)
        rows.push(['침대', `${d.beds}개`]);
    if (d.workers) {
        const names = b.workers.map(id => rById(s, id)?.name).filter(Boolean).join(', ') || '없음';
        rows.push(['일하는 사람', `${b.workers.length}/${d.workers} · ${esc(names)}`]);
    }
    const prio = ['낮음', '보통', '높음'].map((t, i) => `<button data-a="prio" data-v="${i}" class="${b.priority === i ? 'on' : ''}">${t}</button>`).join('');
    const lander = d.id === 'lander';
    return `<h3>${d.icon} ${esc(d.name)}<button class="x" data-a="close" aria-label="닫기">✕</button></h3>
    <div class="st">${st}</div>
    <p>${esc(d.desc)}</p>
    <div class="rows">${rows.map(([a, v]) => `<div><span>${a}</span><span>${v}</span></div>`).join('')}</div>
    ${lander ? '' : `<div class="seg"><span>우선순위</span>${prio}</div>
    <div class="btns"><button data-a="toggle">${b.enabled ? '⏸ 끄기' : '▶ 켜기'}</button>
    <button data-a="demolish" class="danger">철거 (자재 ${b.built ? '50%' : '전액'} 환급)</button></div>`}`;
}
function residentInfo(s, r) {
    const tr = TRAITS.find(t => t.id === r.trait);
    const task = r.task ? TASK_TEXT[r.task.kind] + (r.task.building ? ` · ${BUILDING_BY_ID[bById(s, r.task.building)?.def ?? '']?.name ?? ''}` : '') : '-';
    return `<h3>🧑‍🚀 ${esc(r.name)}<button class="x" data-a="close" aria-label="닫기">✕</button></h3>
    <div class="st">${STATE_TEXT[r.state]} ${r.bubble}</div>
    <p>${esc(tr?.name ?? '')}: ${esc(tr?.desc ?? '')}</p>
    ${needBar('포만감', r.satiety, '#9be36a')}
    ${needBar('기력', r.energy, '#7fd8ff')}
    ${needBar('기분', r.mood, '#ff9ad8')}
    ${needBar('체력', r.health, '#ff6b6b')}
    <div class="rows"><div><span>할 일</span><span>${esc(task)}</span></div>
    <div><span>위치</span><span>${r.row < 0 ? '지상' : `지하 ${r.row}행`}</span></div></div>
    <p>배고프면(포만감 ${NEEDS.eatBelow} 아래) 밥을 먹고, 졸리면(기력 ${NEEDS.sleepBelow} 아래) 잠을 잡니다. 나머지 시간에는 알아서 일합니다.</p>`;
}
// ── 알림 ──
export function toast(text, tone = 'info') {
    const box = $('toasts');
    const el = document.createElement('div');
    el.className = `toast ${tone}`;
    el.textContent = text;
    box.appendChild(el);
    while (box.children.length > 5)
        box.firstElementChild.remove();
    setTimeout(() => el.classList.add('fade'), 5000);
    setTimeout(() => el.remove(), 5700);
}
// ── 모달 ──
export function modal(html, bind) {
    const m = $('modal'), box = $('modalBox');
    box.innerHTML = html;
    m.hidden = false;
    const close = () => { m.hidden = true; };
    m.onclick = e => { if (e.target === m)
        close(); };
    box.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
    bind?.(box);
    return close;
}
export const HELP_HTML = `<h2>🚀 전초기지</h2>
<p>낯선 행성에 내린 개척민 3명이 첫 기지를 세웁니다. 산소가 바닥나기 전에 물과 산소를 만들어야 해요.</p>
<ul>
<li><b>⛏️ 굴착</b>: 끌어서 범위를 고르면 주민이 파냅니다. 이미 고른 칸에서 시작하면 취소돼요.</li>
<li><b>🧱 메우기</b>: 파낸 칸을 다시 암반으로 채웁니다. 가로로 한 줄 메우면 그 줄이 바닥이 되어 공간을 위아래 층으로 나눌 수 있어요.</li>
<li><b>🏗️ 지하 / 🏕️ 지상</b>: 시설을 고르면 미리보기가 나옵니다. <b>미리보기를 끌어서</b> 위치를 맞추고 <b>설치</b>를 누르세요. 지하 시설은 바닥 아래가 단단한 암반이어야 합니다.</li>
<li><b>🛗 승강기</b>는 1칸짜리예요. 세로로 이어 지어야 위아래로 다닐 수 있습니다.</li>
<li><b>첫 목표</b>: 첫 방 바닥 아래 얼음층(하늘색) 위에 <b>얼음 채굴기</b>를 짓고, 옆에 <b>산소생성기</b>를 지으세요.</li>
<li>밤에는 태양광이 멈춰요. <b>배터리실</b>로 대비하세요.</li>
<li>주민은 직접 조종하지 않아요. 시설 정보 창에서 <b>우선순위</b>를 바꿔 일의 순서를 정할 수 있어요.</li>
<li>화면 이동: 한 손가락으로 끌기 (굴착·메우기 중에는 두 손가락). 확대·축소: 두 손가락 벌리기, 마우스 휠.</li>
</ul>
<div class="modal-col"><button class="modal-btn primary" data-close>시작하기</button></div>`;
function openMenu(getS, ui, hooks) {
    modal(`<h2>메뉴</h2>
    <div class="modal-col">
      <button class="modal-btn" data-m="grid">${ui.grid ? '☑' : '☐'} 격자 항상 보기</button>
      <button class="modal-btn" data-m="guide">${ui.guide ? '☑' : '☐'} 그림 자리 보기 (파일 이름과 크기 표시)</button>
      <button class="modal-btn" data-m="help">❓ 도움말</button>
      <button class="modal-btn" data-m="new">🔄 새 게임</button>
      <button class="modal-btn primary" data-close>닫기</button>
    </div>
    <p style="margin-top:12px;color:var(--dim);font-size:12px">${day(getS().time)}일차 · 진행 상황은 자동 저장됩니다.</p>`, box => {
        box.querySelectorAll('[data-m]').forEach(b => b.addEventListener('click', () => {
            const m = b.dataset.m;
            if (m === 'grid') {
                ui.grid = !ui.grid;
                openMenu(getS, ui, hooks);
            }
            if (m === 'guide') {
                ui.guide = !ui.guide;
                openMenu(getS, ui, hooks);
            }
            if (m === 'help')
                modal(HELP_HTML);
            if (m === 'new') {
                if (b.dataset.armed) {
                    hooks.newGame();
                    $('modal').hidden = true;
                }
                else {
                    b.dataset.armed = '1';
                    b.textContent = '⚠️ 지금 기지를 지우고 새로 시작할까요? 한 번 더 누르세요';
                }
            }
        }));
    });
}
