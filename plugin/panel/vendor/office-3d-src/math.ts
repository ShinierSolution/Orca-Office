export const TILE_PX = 16;
export const NORTH_WALL_TILES = 3;
export const NORTH_WALL_PX = TILE_PX * NORTH_WALL_TILES;

export function to3D(x2d: number, y2d: number) {
  return { x: x2d / TILE_PX, z: y2d / TILE_PX };
}
export function to2D(x3d: number, z3d: number) {
  return { x: x3d * TILE_PX, y: z3d * TILE_PX };
}

type Rect = { x: number; y: number; w: number; h: number };
function bounds(minX: number, maxX: number, minZ: number, maxZ: number) {
  return { minX, maxX, minZ, maxZ, cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2, w: maxX - minX, d: maxZ - minZ };
}
export function roomFloorRect3D(room: Rect) {
  const { x, z } = to3D(room.x, room.y + NORTH_WALL_PX);
  const end = to3D(room.x + room.w, room.y + room.h);
  return bounds(x, end.x, Math.min(z, end.z - 1), end.z);
}
// Corridors are already in tiles. Room rectangles are in pixels.
export function corridorRect3D(
  corridor: Rect & { from?: string; to?: string; doors?: { roomId: string; side: string; x: number; y: number }[] },
  rooms: (Rect & { id: string })[],
) {
  const { x, y, w, h, doors } = corridor;
  const south = y + h;
  const northDoor =
    doors?.some((d) => d.side === 'north') ||
    rooms.some((r) => r.y === south * TILE_PX && r.x < (x + w) * TILE_PX && r.x + r.w > x * TILE_PX);
  return bounds(x, x + w, y, south + (northDoor ? NORTH_WALL_TILES : 0));
}
export function wallCutawayState(cameraYawRad: number) {
  const north = Math.cos(cameraYawRad) >= 0,
    west = Math.sin(cameraYawRad) >= 0;
  return { north, south: !north, east: !west, west };
}
export function mulberry32(seed: number) {
  return () => {
    let t = (seed = (seed + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export interface HatVoxel {
  x: number;
  y: number;
  z: number;
  color: string;
}
const colors: Record<string, string> = {
  k: '#241932',
  w: '#fff4df',
  y: '#ffc76b',
  p: '#eb8bb4',
  v: '#a486f4',
  g: '#8ff4c5',
  b: '#8fccf1',
  r: '#ed6565',
  o: '#ff9944',
  c: '#65dada',
  m: '#db64ba',
};
export function voxelizeHatDescriptor(
  desc: { pixels?: string[]; palette?: Record<string, string> } | null | undefined,
): HatVoxel[] {
  const result: HatVoxel[] = [];
  desc?.pixels?.slice(0, 16).forEach((row, j) => {
    for (let i = 0; i < Math.min(row.length, 16); i++) {
      const key = row[i];
      if (key === '.') continue;
      const color = desc.palette?.[key] ?? colors[key] ?? colors.k;
      for (const z of [-0.5, 0.5]) result.push({ x: i - 7.5, y: 7.5 - j, z, color });
    }
  });
  return result;
}
export const SUPPORTED_FURNITURE_TYPES: readonly string[] =
  'desk desk_back office_chair office_chair_front sofa armchair coffee_table floor_lamp beanbag meeting_table cafe_table cafe_chair stool fridge counter counter_sink coffee_machine water_cooler bookshelf plant_tall plant_small whiteboard tv poster clock pingpong_table arcade server_rack pool reception_desk filing_cabinet printer microwave vending_machine bench trash_bin shelf_wall rug'.split(
    ' ',
  );
