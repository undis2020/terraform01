// ─────────────────────────────────────────────────────────────
// 게임 데이터와 밸런스 값. 숫자를 바꾸면 게임 밸런스가 바뀐다.
// 시간 단위: "시간(h)" = 게임 속 1시간. 1배속에서 실제 10초.
// ─────────────────────────────────────────────────────────────

/** 격자 한 칸의 크기(px, 1배 기준). 그림 크기 계산의 기준 단위. */
export const CELL = 32;
/** 지도 가로 칸 수 */
export const COLS = 30;
/** 지상 세로 칸 수 (행 -5 ~ -1) */
export const SURF_ROWS = 5;
/** 지하 세로 칸 수 (행 0 ~ 24) */
export const UNDER_ROWS = 25;

/** 실제 1초당 흐르는 게임 시간(h), 1배속 기준 */
export const HOURS_PER_SECOND = 0.1;
/** 주민 걷는 속도: 게임 1시간당 px */
export const WALK_SPEED = 450;
/** 승강기 이동: 한 칸 오르내리는 데 걸리는 게임 시간 */
export const ELEVATOR_HOURS_PER_CELL = 0.04;

export type ResKey = 'power' | 'oxygen' | 'water' | 'food' | 'materials' | 'ore' | 'research';

export interface ResDef { key: ResKey; name: string; icon: string; color: string; hidden?: boolean; }
export const RESOURCES: ResDef[] = [
  { key: 'oxygen', name: '산소', icon: '🫧', color: '#7fd8ff' },
  { key: 'power', name: '전력', icon: '⚡', color: '#ffd84a' },
  { key: 'water', name: '물', icon: '💧', color: '#4aa8ff' },
  { key: 'food', name: '식량', icon: '🥫', color: '#9be36a' },
  { key: 'materials', name: '자재', icon: '🧱', color: '#d8b08a' },
  { key: 'ore', name: '광석', icon: '🪨', color: '#b59ad8' },
  { key: 'research', name: '연구', icon: '🔬', color: '#ff9ad8' },
];

/** 기지 기본 저장 한도 (착륙선 용량과 별개로 항상 0에서 시작) */
export const BASE_CAPACITY: Record<ResKey, number> = {
  power: 0, oxygen: 0, water: 0, food: 0, materials: 0, ore: 0, research: 9999,
};

export const START_RESOURCES: Record<ResKey, number> = {
  power: 40, oxygen: 100, water: 50, food: 70, materials: 300, ore: 0, research: 0,
};

// ── 주민 욕구 (0~100, 높을수록 좋음) ──
export const NEEDS = {
  satietyDrain: 6,      // 포만감 감소/h
  eatBelow: 35,         // 이 아래면 밥 먹으러 감
  mealFood: 3,          // 한 끼 식량
  mealWater: 1,         // 한 끼 물
  mealHours: 0.6,
  energyDrain: 4.5,     // 기력 감소/h (깨어 있을 때)
  energyRegen: 12,      // 침대에서 회복/h
  energyRegenFloor: 7,  // 맨바닥에서 회복/h
  sleepBelow: 25,
  wakeAt: 95,
  oxygenUse: 1,         // 주민 1명 산소 소비/h
  suffocateDamage: 14,  // 산소 0일 때 체력 감소/h
  starveDamage: 3,      // 포만감 0일 때 체력 감소/h
  healthRegen: 1,
  medbayHeal: 10,
  healBelow: 45,
  loungeMood: 15,
  relaxBelow: 45,
  thinkEvery: 1,        // 몇 시간마다 할 일을 다시 판단하는지
};

export interface Trait { id: string; name: string; desc: string; }
export const TRAITS: Trait[] = [
  { id: 'diligent', name: '부지런함', desc: '작업 속도 +25%' },
  { id: 'sleepy', name: '잠꾸러기', desc: '기력이 빨리 닳음' },
  { id: 'glutton', name: '대식가', desc: '배가 빨리 고픔' },
  { id: 'optimist', name: '낙천적', desc: '기분이 잘 안 떨어짐' },
  { id: 'timid', name: '겁쟁이', desc: '사건이 생기면 기분이 크게 떨어짐' },
  { id: 'sturdy', name: '튼튼함', desc: '체력이 잘 안 닳음' },
];

export const NAMES = [
  '하나', '민준', '서연', '레오', '마야', '카이', '노아', '지우', '유나', '테오',
  '아린', '도윤', '리아', '이안', '소피', '하루', '에단', '나래', '루카', '보라',
];

/** 주민 외형 변형 수 (colonist_0 ~ colonist_5 그림) */
export const LOOKS = 6;

// ── 시설 ──
export type Zone = 'surface' | 'under';
export type Deposit = 'ice' | 'ore' | 'heat';
export type Special =
  | 'lander' | 'elevator' | 'beds' | 'eat' | 'solar' | 'supply' | 'landingpad'
  | 'warn' | 'heal' | 'lounge';

export interface BuildingDef {
  id: string;
  name: string;
  icon: string;          // 임시 그림용 이모지
  color: string;         // 임시 그림 색
  zone: Zone;
  w: number;             // 가로 칸
  h: number;             // 세로 칸
  cost: number;          // 자재
  buildHours: number;
  workers?: number;      // 일하는 자리 수. 없으면 사람 없이 자동 가동
  consumes?: Partial<Record<ResKey, number>>; // /h
  produces?: Partial<Record<ResKey, number>>; // /h
  capacity?: Partial<Record<ResKey, number>>;
  beds?: number;
  seats?: number;
  requires?: Deposit;
  unlockRP?: number;     // 연구 포인트로 해금
  specials?: Special[];
  buildable?: boolean;   // false면 건설 메뉴에 없음
  critical?: boolean;    // 전력 부족 시 먼저 전력을 받음
  desc: string;
}

export const BUILDINGS: BuildingDef[] = [
  // ── 지상 ──
  {
    id: 'lander', name: '착륙선', icon: '🚀', color: '#8a9bb0', zone: 'surface', w: 6, h: 4,
    cost: 0, buildHours: 0, buildable: false, beds: 3, seats: 3,
    produces: { power: 2 },
    capacity: { power: 60, oxygen: 120, water: 80, food: 80, materials: 300, ore: 40 },
    specials: ['lander', 'beds', 'eat'],
    desc: '처음 타고 온 배. 비상 전지, 간이 침상, 비상식량 보관소가 있다.',
  },
  {
    id: 'solar', name: '태양광 패널', icon: '🔆', color: '#3c6fb0', zone: 'surface', w: 2, h: 2,
    cost: 20, buildHours: 2, produces: { power: 6 }, specials: ['solar'],
    desc: '낮에만 전력을 만든다. 먼지폭풍 때는 효율이 크게 떨어진다.',
  },
  {
    id: 'greenhouse', name: '온실 돔', icon: '🌱', color: '#5fb36a', zone: 'surface', w: 4, h: 3,
    cost: 35, buildHours: 4, workers: 1,
    consumes: { power: 1, water: 0.6 }, produces: { food: 3.5, oxygen: 1.5 },
    desc: '식량과 약간의 산소를 만든다. 일할 사람이 필요하다.',
  },
  {
    id: 'weather', name: '기상 관측소', icon: '📡', color: '#b0a05f', zone: 'surface', w: 1, h: 4,
    cost: 30, buildHours: 3, consumes: { power: 0.5 }, specials: ['warn'],
    desc: '먼지폭풍과 유성우를 2시간 전에 미리 알려준다.',
  },
  {
    id: 'antenna', name: '통신 안테나', icon: '📶', color: '#c07a5a', zone: 'surface', w: 1, h: 5,
    cost: 50, buildHours: 5, consumes: { power: 1 }, specials: ['supply'],
    desc: '착륙장과 함께 있으면 3일마다 보급선이 온다.',
  },
  {
    id: 'landingpad', name: '착륙장', icon: '🛬', color: '#707a88', zone: 'surface', w: 6, h: 1,
    cost: 40, buildHours: 4, specials: ['landingpad'],
    desc: '보급선이 내릴 자리. 통신 안테나가 필요하다.',
  },

  // ── 지하 ──
  {
    id: 'elevator', name: '승강기', icon: '🛗', color: '#6b7380', zone: 'under', w: 1, h: 1,
    cost: 5, buildHours: 1, consumes: { power: 0.2 }, specials: ['elevator'],
    desc: '1칸짜리 승강로. 세로로 끌어서 여러 칸을 한 번에 놓을 수 있고, 암반이면 짓는 동안 함께 파낸다. 지하 0행에 지으면 지상과 연결된다.',
  },
  {
    id: 'quarters', name: '숙소', icon: '🛏️', color: '#7a6bb0', zone: 'under', w: 4, h: 3,
    cost: 30, buildHours: 3, consumes: { power: 0.5 }, beds: 4, specials: ['beds'],
    desc: '침대 4개. 침대에서 자면 기력이 빨리 회복되고 기분이 좋아진다.',
  },
  {
    id: 'kitchen', name: '주방', icon: '🍳', color: '#c9844a', zone: 'under', w: 4, h: 3,
    cost: 30, buildHours: 3, consumes: { power: 1 }, seats: 4, specials: ['eat'],
    desc: '따뜻한 식사를 하면 기분이 좋아진다. 착륙선 비상식량보다 낫다.',
  },
  {
    id: 'o2gen', name: '산소생성기', icon: '🫧', color: '#4ab0c9', zone: 'under', w: 2, h: 3,
    cost: 40, buildHours: 4, consumes: { power: 3, water: 0.8 }, produces: { oxygen: 6 }, critical: true,
    desc: '물과 전력으로 산소를 만든다. 전력 부족 시 가장 먼저 전력을 받는다.',
  },
  {
    id: 'o2tank', name: '산소 탱크', icon: '🧪', color: '#6fc9e0', zone: 'under', w: 1, h: 2,
    cost: 20, buildHours: 1.5, capacity: { oxygen: 150 },
    desc: '산소 저장량 +150.',
  },
  {
    id: 'watertank', name: '저수조', icon: '🛢️', color: '#3a7ac9', zone: 'under', w: 2, h: 2,
    cost: 20, buildHours: 2, capacity: { water: 150 },
    desc: '물 저장량 +150.',
  },
  {
    id: 'battery', name: '배터리실', icon: '🔋', color: '#c9b84a', zone: 'under', w: 2, h: 2,
    cost: 30, buildHours: 2, capacity: { power: 200 },
    desc: '전력 저장량 +200. 밤을 버티려면 꼭 필요하다.',
  },
  {
    id: 'storage', name: '창고', icon: '📦', color: '#9a7a5a', zone: 'under', w: 2, h: 2,
    cost: 15, buildHours: 2, capacity: { food: 100, materials: 150, ore: 100 },
    desc: '식량, 자재, 광석 저장량 증가.',
  },
  {
    id: 'icedrill', name: '얼음 채굴기', icon: '🧊', color: '#8ad0e8', zone: 'under', w: 2, h: 3,
    cost: 30, buildHours: 3, workers: 1, requires: 'ice',
    consumes: { power: 2.5 }, produces: { water: 5 },
    desc: '바닥 바로 아래에 얼음층이 있어야 한다. 얼음을 녹여 물을 만든다.',
  },
  {
    id: 'mine', name: '광물 채굴기', icon: '⛏️', color: '#8a6bb0', zone: 'under', w: 2, h: 3,
    cost: 30, buildHours: 3, workers: 1, requires: 'ore',
    consumes: { power: 3 }, produces: { ore: 4 },
    desc: '바닥 바로 아래에 광맥이 있어야 한다. 광석을 캔다.',
  },
  {
    id: 'workshop', name: '작업실', icon: '🔧', color: '#b07a4a', zone: 'under', w: 4, h: 3,
    cost: 35, buildHours: 3, workers: 1,
    consumes: { power: 2, ore: 2 }, produces: { materials: 2.5 },
    desc: '광석을 가공해 건설 자재를 만든다.',
  },
  {
    id: 'research', name: '연구실', icon: '🔬', color: '#c96bb0', zone: 'under', w: 4, h: 3,
    cost: 50, buildHours: 4, workers: 1,
    consumes: { power: 2 }, produces: { research: 1 },
    desc: '연구 포인트를 모아 새 시설을 해금한다.',
  },
  {
    id: 'lounge', name: '휴게실', icon: '🛋️', color: '#d08a9a', zone: 'under', w: 4, h: 3,
    cost: 30, buildHours: 3, consumes: { power: 0.5 }, seats: 4, unlockRP: 5, specials: ['lounge'],
    desc: '기분이 나쁜 주민이 쉬러 온다.',
  },
  {
    id: 'medbay', name: '의무실', icon: '🩺', color: '#e0e0e0', zone: 'under', w: 3, h: 3,
    cost: 40, buildHours: 3, consumes: { power: 1 }, seats: 2, unlockRP: 10, specials: ['heal'],
    desc: '다친 주민을 치료한다.',
  },
  {
    id: 'recycler', name: '정수기', icon: '♻️', color: '#4ac9a0', zone: 'under', w: 2, h: 3,
    cost: 40, buildHours: 3, consumes: { power: 2 }, produces: { water: 1.5 }, unlockRP: 10,
    desc: '버려지는 물을 재활용한다. 사람 없이 자동 가동.',
  },
  {
    id: 'hydro', name: '수경재배실', icon: '🥬', color: '#6bc96b', zone: 'under', w: 4, h: 3,
    cost: 40, buildHours: 4, workers: 1, unlockRP: 15,
    consumes: { power: 3, water: 1 }, produces: { food: 4 },
    desc: '지하에서 식량을 기른다. 날씨의 영향을 받지 않는다.',
  },
  {
    id: 'geothermal', name: '지열발전소', icon: '🌋', color: '#e0603a', zone: 'under', w: 3, h: 3,
    cost: 80, buildHours: 6, requires: 'heat', unlockRP: 30, produces: { power: 15 },
    desc: '바닥 바로 아래에 지열이 있어야 한다. 밤낮없이 많은 전력을 만든다.',
  },
];

export const BUILDING_BY_ID: Record<string, BuildingDef> = Object.fromEntries(BUILDINGS.map(b => [b.id, b]));

export const DEPOSIT_INFO: Record<Deposit, { name: string; color: string }> = {
  ice: { name: '얼음층', color: '#bfeaff' },
  ore: { name: '광맥', color: '#c9a0ff' },
  heat: { name: '지열', color: '#ff8a4a' },
};

/** 한 칸 굴착 시간: 깊을수록 오래 걸림 */
export const DIG_HOURS = (row: number) => 0.35 + row * 0.02;
export const REPAIR_HOURS = 1;
/** 파낸 칸 한 칸을 다시 메우는 시간 */
export const FILL_HOURS = 0.35;
export const REPAIR_COST = 5;
export const DEMOLISH_REFUND = 0.5;

// ── 사건 ──
export const EVENTS = {
  warnHours: 2,
  dustChance: 0.3, dustMinH: 4, dustMaxH: 8, dustSolar: 0.25, dustBreakChance: 0.15,
  meteorChance: 0.2, meteorFromDay: 2, meteorHits: [1, 2], meteorInjury: 30,
  breakdownChance: 0.4, breakdownFromDay: 3,
  supplyEveryDays: 3, supplyHour: 12,
  supply: { materials: 60, food: 30, water: 20 },
};

/** 매장층을 파내면 얻는 보너스 */
export const DEPOSIT_BONUS: Record<Deposit, Partial<Record<ResKey, number>>> = {
  ice: { water: 8 }, ore: { ore: 8 }, heat: {},
};
