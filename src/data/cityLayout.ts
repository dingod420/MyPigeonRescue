// Shared Park Plaza layout constants used by the City simulation, AI and 3D scene.

export const CITY_BOUNDS = { minX: -6.6, maxX: 6.6, minZ: -4.3, maxZ: 4.4 };

export const FOUNTAIN = { x: 0, z: -0.2, radius: 1.5, rimHeight: 0.56 };

export const BENCHES = [
  { id: 'bench_left', x: -4.75, z: 1.75, rotation: 0.06 },
  { id: 'bench_right', x: 4.85, z: 2.05, rotation: -0.08 },
];

export const PLANTERS = [
  { id: 'planter_left', x: -4.75, z: -3.05, w: 2.2, d: 1.45 },
  { id: 'planter_right', x: 4.85, z: -3.1, w: 2.2, d: 1.45 },
];

export interface CityLedge {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  description: string;
}

export const RETRY_LEDGES: CityLedge[] = [
  { id: 'fountain_lip', name: 'Fountain lip', x: 1.42, y: 0.62, z: 0.3, description: 'the shallow fountain lip' },
  { id: 'planter_cap', name: 'Planter cap', x: -4.6, y: 0.74, z: -2.95, description: 'the planter cap' },
  { id: 'bench_back', name: 'Bench back', x: 4.9, y: 0.82, z: 2.06, description: 'the bench back' },
];

export const FIRST_TRIP_STRINGFOOT_POS: [number, number, number] = [2.08, 0, 0.62];

export const CITY_AMBIENT_SPOTS: Array<[number, number, number]> = [
  [-3.0, 0, 2.2],
  [3.3, 0, 2.5],
  [-2.4, 0, -2.1],
  [4.4, 0, -1.25],
  [-1.2, 0, 2.9],
  [1.4, 0, 2.85],
  [5.2, 0, 0.1],
  [-5.2, 0, 0.3],
];

export const CITY_HIGH_LEDGE_SPOTS: Array<[number, number, number]> = [
  [-4.55, 0.74, -2.9],
  [4.75, 0.74, -2.95],
  [-4.5, 0.82, 1.75],
  [4.8, 0.82, 2.05],
];
