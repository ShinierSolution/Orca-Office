import type { Kit } from './kit';
import type { Room3DSpec, FurnitureDynamicTargets } from './types';
import { roomFloorRect3D, to3D, TILE_PX } from './math';
import * as ref from './furniture-ref';
import * as own from './furniture-shinier';
import { SHINIER_PALETTE as p } from './materials';

const angles: Record<string, number> = { up: Math.PI, down: 0, right: Math.PI / 2, left: -Math.PI / 2 };
const simple: Record<string, (kit: Kit) => void> = {
  sofa: ref.sofa,
  coffee_table: ref.coffeeTable,
  floor_lamp: ref.floorLamp,
  meeting_table: ref.meetingTable,
  cafe_table: ref.cafeTable,
  cafe_chair: ref.cafeChair,
  stool: ref.stool,
  fridge: ref.fridge,
  water_cooler: ref.waterCooler,
  bookshelf: ref.bookshelf,
  pingpong_table: ref.pingPong,
  server_rack: ref.serverRack,
  clock: ref.clock,
};
const sized: Record<string, typeof own.bench> = {
  pool: own.poolTable,
  reception_desk: own.receptionDesk,
  filing_cabinet: own.filingCabinet,
  printer: own.printer,
  microwave: own.microwave,
  vending_machine: own.vendingMachine,
  bench: own.bench,
  trash_bin: own.trashBin,
  shelf_wall: own.shelfWall,
};

export function buildRoomFurniture(kit: Kit, room: Room3DSpec, dynamicTargets: FurnitureDynamicTargets): void {
  const north = roomFloorRect3D(room).minZ;
  let deskIndex = 0;
  room.elements.forEach((el, i) => {
    const { tipo, variante = '' } = el;
    // Em pares W2/W3/W4/W6, a mesa sul tem h=2 no 2D para preencher o vão visual; ancorar pela borda sul
    // mantém todas as mesas da fileira (inclusive a ímpar em W3) alinhadas em linha reta diante das cadeiras.
    const localY = tipo === 'desk' ? el.y + el.h - TILE_PX / 2 : el.y + el.h / 2;
    const { x, z: center } = to3D(room.x + el.x + el.w / 2, room.y + localY);
    const wall = el.parede || ['tv', 'clock', 'whiteboard', 'poster', 'shelf_wall'].includes(tipo);
    const z = wall ? north + 0.11 : center;
    const w = el.w / TILE_PX,
      d = wall ? 0.34 : el.h / TILE_PX;
    const seed = (room.seed + i) >>> 0;
    const defaultDir = tipo === 'desk' || tipo === 'office_chair' ? 'up' : 'down';
    const yaw = wall ? 0 : (angles[el.dir ?? variante] ?? angles[defaultDir]);
    kit.push(x, 0, z, yaw);
    if (Object.hasOwn(simple, tipo)) simple[tipo](kit);
    else if (Object.hasOwn(sized, tipo)) sized[tipo](kit, 0, 0, w, d);
    else
      switch (tipo) {
        case 'desk':
        case 'desk_back': {
          // Station indices restart for each worktree. The 2D desk anchor is bottom center.
          const station =
            room.stations.find((s) => s.x === el.x + el.w / 2 && s.y === el.y + el.h) ?? room.stations[el.station ?? deskIndex];
          deskIndex++;
          const layout = { x: 0, z: 0, yaw: 0, slot: seed, monitors: 1 };
          ref.desk(kit, layout);
          const m = ref.deskMonitors(layout)[0];
          const offset = m.z - ref.MONITOR_DEPTH / 2 - 0.004;
          if (station)
            dynamicTargets.monitors.push({
              stationId: station.id,
              x: x + Math.sin(yaw) * offset,
              y: m.y,
              z: z + Math.cos(yaw) * offset,
              yaw: yaw + Math.PI,
              w: m.w - 2 * ref.MONITOR_BEZEL,
              h: m.h - 2 * ref.MONITOR_BEZEL,
              seed,
            });
          break;
        }
        case 'office_chair':
        case 'office_chair_front':
          ref.officeChair(kit, variante === 'blue' ? p.blue : p.darkBlue);
          break;
        case 'armchair':
          ref.armchair(kit, 0, 0, 0, variante === 'left' ? p.terracotta : p.yellow);
          break;
        case 'beanbag':
          ref.beanbag(kit, variante === 'blue' ? p.blue : p.sage);
          break;
        case 'counter':
        case 'counter_sink':
        case 'coffee_machine':
          ref.counter(kit, tipo, variante);
          break;
        case 'plant_small':
        case 'plant_tall': {
          const tallVariants = [4, 0, 1, 2];
          const smallVariants = [0, 2, 3, 5];
          const pool = tipo === 'plant_tall' ? tallVariants : smallVariants;
          const variant = variante === 'fern'
            ? 2
            : variante && Number.isInteger(+variante)
              ? Math.abs(+variante) % 6
              : pool[seed % pool.length];
          ref.plant(kit, {
            x: 0,
            z: 0,
            size: tipo === 'plant_small' ? 's' : 'l',
            variant,
          });
          break;
        }
        case 'arcade':
          ref.arcade(kit, 0, 0, seed);
          break;
        case 'whiteboard':
          ref.whiteboard(kit, w);
          break;
        case 'tv': {
          const width = w - 0.12,
            h = (width * 9) / 16;
          ref.tv(kit, width, h);
          dynamicTargets.tvs.push({ roomId: room.id, x, y: 1.62, z: z + 0.055, yaw, w: width, h, seed });
          break;
        }
        case 'poster':
          ref.poster(kit, w, seed);
          break;
        case 'rug':
          own.rug(kit, 0, 0, w, d, /^#[\da-f]{6}$/i.test(variante) ? variante : p.blue);
          break;
      }
    kit.pop();
  });
  for (const c of room.cabinets) {
    const slotW = c.w / TILE_PX;
    const slotD = c.h / TILE_PX;
    const cw = Math.min(own.cabinetWidth, slotW * 0.72);
    const cd = Math.min(own.cabinetDepth, slotD * 0.64);
    const { x: slotCx, z } = to3D(room.x + c.x + c.w / 2, room.y + c.y + c.h / 2);
    // Encosta na parede Leste mantendo respiro nítido entre gaveteiros empilhados em Z.
    const x = slotCx + Math.max(0, (slotW - cw) / 2 - 0.12);
    const h = own.cabinetHeight;
    own.filingCabinet(kit, x, z, slotW, slotD);
    dynamicTargets.cabinets.push({ roomId: room.id, index: c.index, label: c.label, x, y: h / 2, z, w: cw, h, d: cd });
  }
}
