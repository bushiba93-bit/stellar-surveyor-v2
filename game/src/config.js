// Stellar Surveyor — a space exploration game.
// All tuning lives here: the world, the ship, the minerals and the upgrades.
export const STEP = 1 / 60;
export const VIEW_W = 1280;
export const VIEW_H = 720;
export const WORLD_W = 3600;
export const WORLD_H = 3600;
export const WORLD_CX = WORLD_W / 2;
export const WORLD_CY = WORLD_H / 2;

export const SUN_RADIUS = 95;
export const STATION_ORBIT = 250;
export const STATION_RADIUS = 46;
export const DOCK_RANGE = 110;
export const DOCK_MAX_SPEED = 90;
export const MINE_RANGE = 95; // beyond a planet's radius
export const MINE_SLOW = 110; // ship must be slower than this to mine
export const MINE_SECONDS = 1.4;
export const SCAN_SECONDS = 1.2;
export const BEST_KEY = 'stellar-surveyor-best-ms';

export const SHIP_RADIUS = 13;
export const BASE_THRUST = 250; // px/s^2
export const BASE_MAX_SPEED = 330;
export const BASE_FUEL = 160;
export const BASE_SHIELD = 100;
export const BASE_CARGO = 10;
export const BASE_SCAN_RANGE = 260;
export const THRUST_FUEL_PER_S = 4;
export const SCAN_FUEL_COST = 3;
export const ASTEROID_DAMAGE = 14;
export const SHIELD_REGEN_PER_S = 1.0;
export const SHIELD_REGEN_DELAY = 4;

// --- v2: pirate drones, laser combat and derelict wrecks ---
export const DRONE_COUNT = 3; // patrol the belt at the start of a run
export const DRONE_MAX = 3; // respawns keep the belt guarded, never more
export const DRONE_HP = 3;
export const DRONE_AGGRO_RANGE = 420; // a drone wakes up this close to the ship
export const DRONE_FIRE_RANGE = 460;
export const DRONE_FIRE_INTERVAL = 2.4; // seconds between a drone's shots
export const DRONE_BOLT_SPEED = 280;
export const DRONE_BOLT_DAMAGE = 8;
export const DRONE_CHASE_SPEED = 190;
export const DRONE_PATROL_SPEED = 40;
export const DRONE_KILL_CREDITS = 25;
export const DRONE_RESPAWN_SECONDS = 45;
export const LASER_COOLDOWN = 0.28;
export const LASER_SPEED = 560;
export const LASER_RANGE = 560; // auto-aim reaches this far
export const WRECK_COUNT = 3;
export const SALVAGE_RANGE = 90;
export const SALVAGE_SECONDS = 2.0;
export const BOUNTY_KILLS = 3; // drones to destroy for the station bounty
export const BOUNTY_REWARD = 120;

export const MINERALS = {
  lumen: { name: 'Lumen Ore', color: '#ffb347', price: 45, blurb: 'Glows faintly, even in the dark.' },
  void: { name: 'Void Crystal', color: '#b79cff', price: 45, blurb: 'Cold to the touch. It hums.' },
  solarite: { name: 'Solarite', color: '#ffd94d', price: 45, blurb: 'Warm as sunlight, twice as bright.' },
  frost: { name: 'Frost Quartz', color: '#8fe3ff', price: 45, blurb: 'Ice that never melts.' },
  nova: { name: 'Nova Shard', color: '#ff7a6b', price: 45, blurb: 'A chip off a dying star.' },
  ferrite: { name: 'Ferrite', color: '#cfd6dd', price: 8, blurb: 'Common ore. Sells steady.' },
};
export const RARE_IDS = ['lumen', 'void', 'solarite', 'frost', 'nova'];

// One planet per rare mineral, plus one common-ore world. Planets drift on slow
// orbits around the sun; the station circles close to the sun. `style` is the
// v2 surface look: bands, craters, clouds, ice cracks or lava cracks.
export const PLANETS = [
  { name: 'Cinder', mineral: 'lumen', color: '#e8a33d', dark: '#7a4d16', radius: 64, orbitR: 520, angle: 0.6, orbitSpeed: 0.010, ring: false, style: 'craters' },
  { name: 'Verdant', mineral: null, color: '#58b368', dark: '#1f5c33', radius: 74, orbitR: 780, angle: 2.4, orbitSpeed: 0.008, ring: false, style: 'clouds' },
  { name: 'Solara', mineral: 'solarite', color: '#f2c14e', dark: '#8a6420', radius: 58, orbitR: 1000, angle: 4.2, orbitSpeed: 0.007, ring: true, style: 'bands' },
  { name: 'Glaciem', mineral: 'frost', color: '#7fd4e8', dark: '#2e6d84', radius: 66, orbitR: 1200, angle: 1.5, orbitSpeed: 0.006, ring: false, style: 'ice' },
  { name: 'Umbra', mineral: 'void', color: '#9a7fe8', dark: '#463a7d', radius: 60, orbitR: 1400, angle: 3.4, orbitSpeed: 0.005, ring: false, style: 'swirl' },
  { name: 'Pyra', mineral: 'nova', color: '#e85d3d', dark: '#7d2413', radius: 70, orbitR: 1580, angle: 5.3, orbitSpeed: 0.004, ring: false, style: 'lava' },
];

export const UPGRADES = [
  { id: 'engine', name: 'Engine', desc: '+25% thrust & speed', costs: [70, 140, 220], max: 3 },
  { id: 'cargo', name: 'Cargo Hold', desc: '+6 cargo space', costs: [60, 120], max: 2 },
  { id: 'shield', name: 'Shield Array', desc: '+50 max shield', costs: [70, 140], max: 2 },
  { id: 'scanner', name: 'Scanner', desc: '+140 scan range', costs: [60, 120], max: 2 },
  { id: 'tank', name: 'Fuel Tank', desc: '+60 max fuel', costs: [60, 120], max: 2 },
];

export function upgradeCost(id, level) {
  const def = UPGRADES.find((u) => u.id === id);
  if (!def || level >= def.max) return null;
  return def.costs[level];
}
