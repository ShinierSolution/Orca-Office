import * as THREE from 'three';
export const BRAND = '#96C8FA';

export const SHINIER_PALETTE = {
  blue: '#96C8FA',
  lightBlue: '#B3D9FF',
  darkBlue: '#5782AD',
  yellow: '#FEDA9B',
  beige: '#AE8E3E',
  background: '#F5F2EE',
  floorWood: '#c49a6c',
  oak: '#d8b58a',
  oakLight: '#e6cba4',
  walnut: '#784831',
  walnutDark: '#5f3f2b',
  wall: '#B3D9FF',
  wallWarm: '#e4d9c8',
  wallSage: '#a9bca8',
  graphite: '#24394e',
  graphiteSoft: '#344e68',
  charcoal: '#152535',
  cream: '#F5F2EE',
  sage: '#8fa98c',
  sageDark: '#5f7d64',
  teal: '#5782AD',
  tealDark: '#344e68',
  mustard: '#FEDA9B',
  terracotta: '#c7714d',
  clay: '#b8674a',
  blush: '#e8a99a',
  metal: '#a9b0ad',
  chrome: '#d7dcda',
  plasticWhite: '#f2f1ec',
  stone: '#c9c1b3',
  stoneDark: '#8d877d',
  stoneLight: '#e4d9c8',
  torch: BRAND,
  gold: '#AE8E3E',
  screenOff: '#0d100e',
  water: '#8fc7e8',
  foliage: ['#5f8f5a', '#6f9e5f', '#4f7d4f', '#7fae6a', '#57875f', '#8bb874'],
  books: [
    '#c7714d',
    '#FEDA9B',
    '#5782AD',
    '#8fa98c',
    '#e8a99a',
    '#7fb8ff',
    '#344e68',
    '#F5F2EE',
    '#b39dff',
    '#96C8FA',
    '#ff8a8a',
    '#5f3f2b',
  ],
  brand: BRAND,
};
export type Finish = 'matte' | 'satin' | 'gloss' | 'metal' | 'fabric' | 'foliage' | 'ceramic' | 'glow';

const cache = new Map<Finish, THREE.Material>();

/** White-based materials: per-instance color comes from InstancedMesh.instanceColor. */
export function finishMaterial(f: Finish): THREE.Material {
  let m = cache.get(f);
  if (m) return m;
  switch (f) {
    case 'matte':
      m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86, metalness: 0 });
      break;
    case 'satin':
      m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.55, metalness: 0.02 });
      break;
    case 'gloss':
      m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.28, metalness: 0.05 });
      break;
    case 'ceramic':
      m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35, metalness: 0 });
      break;
    case 'metal':
      m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35, metalness: 0.75 });
      break;
    case 'fabric':
      m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.97, metalness: 0 });
      break;
    case 'foliage':
      m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, metalness: 0, flatShading: true });
      break;
    case 'glow':
      m = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
      break;
  }
  cache.set(f, m);
  return m;
}
