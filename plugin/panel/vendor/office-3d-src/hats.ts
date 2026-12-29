import * as THREE from 'three';
import type { HatDescriptor3D } from './types';
import { Kit } from './kit';
import { voxelizeHatDescriptor } from './math';
import { SHINIER_PALETTE as p } from './materials';

// Attachment origin is the face center. Local +Z points forward.
function group(k: Kit) {
  const g = new THREE.Group();
  // Character disposal must not invalidate the shared furniture geometries.
  for (const mesh of k.build()) {
    mesh.geometry = mesh.geometry.clone();
    g.add(mesh);
  }
  return g;
}

export function buildVoxelHat3D(desc: HatDescriptor3D): THREE.Object3D | null {
  const voxels = voxelizeHatDescriptor(desc);
  if (!voxels.length) return null;
  let minY = Infinity;
  for (const v of voxels) if (v.y < minY) minY = v.y;
  const k = new Kit({ detail: true, glow: 1 });
  const unit = 0.032;
  for (const v of voxels) k.box('matte', v.color, unit, unit, unit, v.x * unit, (v.y - minY) * unit, v.z * unit);
  const result = group(k);
  // Posiciona o chapéu voxelizado sobre o topo da cabeça (HEAD_R = 0.26).
  result.position.y = 0.24;
  return result;
}

export function buildHat3D(hat: string | HatDescriptor3D | null | undefined): THREE.Object3D | null {
  if (!hat) return null;
  if (typeof hat !== 'string') return buildVoxelHat3D(hat);
  const k = new Kit({ detail: true, glow: 1 });
  switch (hat) {
    case 'chef':
      k.cyl('fabric', p.cream, 0.235, 0.22, 0.14, 0, 0.035, 0);
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        k.sphere('fabric', p.plasticWhite, 0.155, 0.15, 0.155, 0.15 * Math.sin(a), 0.19, 0.15 * Math.cos(a));
      }
      k.sphere('fabric', p.cream, 0.19, 0.145, 0.19, 0, 0.24, 0);
      break;
    case 'cartola':
      k.cyl('fabric', p.charcoal, 0.34, 0.34, 0.04, 0, 0, 0);
      k.cyl('fabric', p.charcoal, 0.245, 0.21, 0.32, 0, 0.18, 0);
      k.cyl('satin', p.darkBlue, 0.224, 0.218, 0.075, 0, 0.075, 0);
      k.box('metal', p.yellow, 0.085, 0.063, 0.02, 0, 0.075, 0.22);
      break;
    case 'capacete':
      k.sphere('satin', p.yellow, 0.275, 0.225, 0.27, 0, 0, 0);
      k.cyl('satin', p.yellow, 0.3, 0.31, 0.045, 0, -0.025, 0.03);
      k.rbox('satin', p.gold, 0.07, 0.055, 0.34, 0.02, 0, 0.192, 0);
      break;
    case 'oculos':
      for (const s of [-1, 1]) {
        k.torus('metal', p.charcoal, 0.099, 0.018, s * 0.128, -0.19, 0.263);
        k.cyl('gloss', p.graphiteSoft, 0.09, 0.09, 0.02, s * 0.128, -0.19, 0.263, { rx: Math.PI / 2 });
        k.box('metal', p.charcoal, 0.023, 0.024, 0.3, s * 0.24, -0.19, 0.12);
      }
      k.box('metal', p.charcoal, 0.055, 0.022, 0.02, 0, -0.18, 0.265);
      break;
    case 'coroa':
      k.cyl('metal', p.yellow, 0.25, 0.23, 0.12, 0, 0.035, 0);
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        k.push(0.22 * Math.sin(a), 0, 0.22 * Math.cos(a), a);
        k.cyl('metal', p.yellow, 0, 0.105, 0.19, 0, 0.16, 0, { seg: 4 });
        k.sphere('gloss', i % 2 ? p.terracotta : p.blue, 0.034, 0.034, 0.034, 0, 0.25, 0);
        k.pop();
      }
      break;
    case 'bone':
      k.sphere('fabric', p.darkBlue, 0.266, 0.19, 0.26, 0, 0.002, 0);
      k.sphere('fabric', p.blue, 0.236, 0.028, 0.19, 0, -0.025, 0.24);
      k.sphere('fabric', p.yellow, 0.035, 0.025, 0.035, 0, 0.19, 0);
      break;
    default:
      return null;
  }
  const result = group(k);
  result.position.y = hat === 'oculos' ? 0.225 : 0.19;
  return result;
}
