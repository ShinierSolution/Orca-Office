import { isSeated, roomTheme, type Pose } from '../habblaud-art/panel-art';
import { paintArea } from './client/src/world/layout/building';
import { layoutProjectRoom, type RoomInput } from './client/src/world/layout/room';
import type { SpotDef } from './client/src/world/layout/types';
import { WalkGrid } from './client/src/world/path/grid';

export { AreaBuilder } from './client/src/world/layout/builder';
export { assembleBuilding, buildWalkGrid, paintArea } from './client/src/world/layout/building';
export { columnsFor, slotRect } from './client/src/world/layout/geometry';
export { layoutProjectRoom, roomVariant } from './client/src/world/layout/room';
export { PathFinder } from './client/src/world/path/astar';
export { WalkGrid, BLOCKED, FREE, SEAT } from './client/src/world/path/grid';
export { SpotRegistry } from './client/src/world/sim/spots';
export { facing } from './client/src/world/sim/character';
export { buildAreaVis, wallItemOrigin, wallSprites } from './client/src/world/render/scene';
export { redrawSet } from './client/src/world/render/furn-layer';
export type { AreaLayout, SpotDef, TileRect } from './client/src/world/layout/types';

export interface OfficeRoomInput extends RoomInput {
  desks: readonly { id: string; agentIds: readonly string[] }[];
  palette?: 'original' | 'shinier';
}

export function mountRoom(input: OfficeRoomInput) {
  const area = layoutProjectRoom(input, roomTheme(input.seed, input.palette));
  const grid = new WalkGrid(area.rect.x + area.rect.w, area.rect.y + area.rect.h);
  paintArea(grid, area);

  // Each worktree takes a column of the island. Its two places face one another.
  const spots = area.spots.filter((spot) => spot.kind === 'desk');
  const south = spots.filter((spot) => spot.side === 'S').sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));
  const desks = input.desks.map((desk, i) => {
    const near = south[i];
    const seats = near ? spots.filter((spot) => spot.x === near.x).sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0)) : [];
    return {
      deskId: desk.id,
      seats,
      agents: desk.agentIds.map((agentId, index) => ({ agentId, spot: seats[index] ?? null })),
    };
  });
  return { area, grid, desks };
}

const depthOrder = { furniture: 0, front: 1, actor: 2 } as const;
type DepthItem = { y: number; kind: keyof typeof depthOrder };

export function compareDepth(a: DepthItem, b: DepthItem): number {
  return a.y - b.y || depthOrder[a.kind] - depthOrder[b.kind];
}

export function seatedPose(spot: SpotDef, pose: Pose = spot.seated ? 'sit' : 'stand') {
  return { x: spot.x, y: spot.y, dir: spot.dir, pose, seated: isSeated(pose, spot.seated), sortY: spot.sortY ?? spot.y };
}
