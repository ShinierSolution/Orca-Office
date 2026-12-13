import { roomTheme as originalTheme, type RoomTheme } from './client/src/art/index';

export * from './client/src/art/index';
export { POSE_FRAMES, isSeated } from './client/src/art/character/render';
export { SEED_VARIATIONS } from './client/src/art/furniture/index';
export { renderSeasonalProp } from './client/src/art/seasonal';
export const SEASONAL_PROPS = ['tree', 'gift', 'pumpkin', 'ghost', 'wreath', 'bat'] as const;
export const FLOORS = ['carpet', 'wood', 'tile_check', 'tile_white', 'concrete', 'marble', 'grass', 'sidewalk', 'street'] as const;
export const WALL_PATTERNS = ['plain', 'stripes', 'tiles', 'wood_panel', 'brick', 'glass', 'marble'] as const;
export const RUG_PATTERNS = ['losangos', 'listras', 'pontilhado'] as const;

export function roomTheme(seed: number, palette: 'original' | 'shinier' = 'original'): RoomTheme {
  if (palette === 'original') return originalTheme(seed);
  return {
    carpet: '#B3D9FF',
    carpet2: '#96C8FA',
    wall: { base: '#F5F2EE', trim: '#5782AD', pattern: 'wood_panel' },
    accent: '#AE8E3E',
    deskVariant: 'shinier',
    chairVariant: 'blue',
  };
}
