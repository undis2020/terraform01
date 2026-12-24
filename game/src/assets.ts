import { BUILDINGS, LOOKS } from './config.js';

// ─────────────────────────────────────────────────────────────
// 그림 교체 방식
//  art/ 폴더에 정해진 이름의 PNG를 넣으면 그 그림이 쓰이고,
//  없으면 코드로 그린 임시 그림이 쓰인다. 파일 목록과 크기는
//  docs/그림_가이드.md 와 게임 안 "그림 자리 보기"에서 확인할 수 있다.
// ─────────────────────────────────────────────────────────────

/** 주민 걷기 그림의 프레임 수 (가로로 이어 붙인 한 장) */
export const WALK_FRAMES = 4;

export const ASSET_KEYS: string[] = [
  ...BUILDINGS.map(b => `buildings/${b.id}`),
  'buildings/elevator_top',
  ...Array.from({ length: LOOKS }, (_, i) => [`residents/colonist_${i}_idle`, `residents/colonist_${i}_walk`, `residents/colonist_${i}_sleep`]).flat(),
  'terrain/rock', 'terrain/dug', 'terrain/ice', 'terrain/ore', 'terrain/heat', 'terrain/ground',
  'background/sky_day', 'background/sky_night', 'background/mountains',
];

const images = new Map<string, HTMLImageElement>();

export function loadAssets(onEach?: () => void) {
  for (const key of ASSET_KEYS) {
    const img = new Image();
    img.onload = () => { images.set(key, img); onEach?.(); };
    img.src = `art/${key}.png`;
  }
}

export const img = (key: string) => images.get(key);
export const loadedCount = () => images.size;
