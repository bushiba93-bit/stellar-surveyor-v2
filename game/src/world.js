// The game's rules and state, with no drawing and no browser in it: the ship,
// the orbiting planets, the station, the asteroid belt, scanning, mining,
// cargo, credits, upgrades, the win and the two ways to lose. step() advances
// one fixed step and returns what happened as bit flags, so the caller can
// react (sound, announcements) without the world knowing about screens.
import {
  ASTEROID_DAMAGE, BASE_CARGO, BASE_FUEL, BASE_MAX_SPEED, BASE_SCAN_RANGE,
  BASE_SHIELD, BASE_THRUST, BOUNTY_KILLS, BOUNTY_REWARD, DOCK_MAX_SPEED,
  DOCK_RANGE, DRONE_AGGRO_RANGE, DRONE_BOLT_DAMAGE, DRONE_BOLT_SPEED,
  DRONE_CHASE_SPEED, DRONE_COUNT, DRONE_FIRE_INTERVAL, DRONE_FIRE_RANGE,
  DRONE_HP, DRONE_KILL_CREDITS, DRONE_MAX, DRONE_PATROL_SPEED,
  DRONE_RESPAWN_SECONDS, LASER_COOLDOWN, LASER_RANGE, LASER_SPEED,
  MINERALS, MINE_RANGE, MINE_SECONDS, MINE_SLOW, PLANETS, RARE_IDS,
  SALVAGE_RANGE, SALVAGE_SECONDS, SCAN_FUEL_COST, SCAN_SECONDS,
  SHIELD_REGEN_DELAY, SHIELD_REGEN_PER_S, SHIP_RADIUS, STATION_ORBIT,
  STATION_RADIUS, SUN_RADIUS, THRUST_FUEL_PER_S, UPGRADES, WRECK_COUNT,
  WORLD_CX, WORLD_CY, WORLD_H, WORLD_W, upgradeCost,
} from './config.js';

export const EVENT_PICKUP = 1;
export const EVENT_SCAN = 2;
export const EVENT_HIT = 4;
export const EVENT_DOCK = 8;
export const EVENT_SELL = 16;
export const EVENT_UPGRADE = 32;
export const EVENT_WIN = 64;
export const EVENT_OVER = 128;
export const EVENT_DEPLETED = 256;
export const EVENT_REFUEL = 512;
export const EVENT_LAUNCH = 1024;
export const EVENT_SHOT = 2048; // the player's laser fired
export const EVENT_DRONE_DOWN = 4096;
export const EVENT_SALVAGE = 8192;
export const EVENT_BOUNTY = 16384; // bounty accepted or claimed

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** Steering helper shared by the click-to-fly autopilot and the shot scenes. */
export function steerToward(state, tx, ty, maxSpeed) {
  const dx = tx - state.ship.x;
  const dy = ty - state.ship.y;
  const d = Math.hypot(dx, dy);
  if (d < 12) return { tx: 0, ty: 0, arrive: true };
  const slow = Math.min(1, d / 220);
  const want = maxSpeed * slow;
  const wvx = (dx / d) * want;
  const wvy = (dy / d) * want;
  let ax = wvx - state.ship.vx;
  let ay = wvy - state.ship.vy;
  // Nudge around nearby rocks instead of ploughing through them.
  for (const rock of state.asteroids) {
    const rx = state.ship.x - rock.x;
    const ry = state.ship.y - rock.y;
    const rd = Math.hypot(rx, ry);
    const near = rock.radius + 130;
    if (rd < near && rd > 1) {
      const push = ((near - rd) / near) * 320;
      ax += (rx / rd) * push;
      ay += (ry / rd) * push;
    }
  }
  const mag = Math.hypot(ax, ay);
  if (mag < 24) return { tx: 0, ty: 0, arrive: false };
  const clamp = Math.min(1, mag / 240);
  return { tx: (ax / mag) * clamp, ty: (ay / mag) * clamp, arrive: false };
}

export function createWorld(random) {
  const state = {
    ship: { x: 0, y: 0, vx: 0, vy: 0, angle: -Math.PI / 2, thrusting: false },
    planets: [],
    asteroids: [],
    stars: [],
    nebulas: [],
    stationAngle: 0,
    fuel: BASE_FUEL,
    shield: BASE_SHIELD,
    credits: 40,
    cargo: [], // mineral ids, one entry per unit
    secured: [], // rare ids delivered to the station
    upgrades: { engine: 0, cargo: 0, shield: 0, scanner: 0, tank: 0 },
    log: [],
    elapsed: 0,
    docked: false,
    scanning: null, // { planet, t }
    mining: null, // { planet, t }
    scanCooldown: 0,
    invulnerable: 0,
    sinceHit: 99,
    strandedTimer: 0,
    won: false,
    over: false,
    overReason: '',
    particles: [],
    popups: [],
    seed: 0,
    // --- v2: combat, salvage, bounties, feel ---
    drones: [], // pirate drones: {x,y,vx,vy,hp,patrolX,patrolY,fireT,angle,chasing}
    bolts: [], // laser bolts: {x,y,vx,vy,life,friendly}
    wrecks: [], // derelict ships: {x,y,angle,looted,reward:{kind,amount}}
    bounty: { active: false, kills: 0, done: false, claimed: false },
    salvaging: null, // { wreck, t }
    fireCooldown: 0,
    droneRespawn: DRONE_RESPAWN_SECONDS,
    shake: 0, // screen shake, px; decays on its own
    flash: 0, // red hit flash, 0..1; decays on its own
    tutorial: 0, // 0 fresh, 1 scanned once, 2 mined once, 3 docked once, 4 done
    dronesDown: 0,
    salvagedCount: 0,
  };

  function stationPos() {
    return {
      x: WORLD_CX + Math.cos(state.stationAngle) * STATION_ORBIT,
      y: WORLD_CY + Math.sin(state.stationAngle) * STATION_ORBIT,
    };
  }

  function planetPos(p) {
    return {
      x: WORLD_CX + Math.cos(p.angle) * p.orbitR,
      y: WORLD_CY + Math.sin(p.angle) * p.orbitR,
    };
  }

  function log(text) {
    state.log.push({ t: state.elapsed, text });
    if (state.log.length > 40) state.log.shift();
  }

  function maxFuel() { return BASE_FUEL + state.upgrades.tank * 60; }
  function maxShield() { return BASE_SHIELD + state.upgrades.shield * 50; }
  function maxCargo() { return BASE_CARGO + state.upgrades.cargo * 6; }
  function maxSpeed() { return BASE_MAX_SPEED * (1 + 0.12 * state.upgrades.engine); }
  function thrust() { return BASE_THRUST * (1 + 0.25 * state.upgrades.engine); }
  function scanRange() { return BASE_SCAN_RANGE + state.upgrades.scanner * 140; }

  function burst(x, y, color, n, speed) {
    for (let i = 0; i < n; i += 1) {
      const a = random.next() * Math.PI * 2;
      const s = random.range(speed * 0.3, speed);
      state.particles.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        life: random.range(0.4, 0.9), maxLife: 0.9, size: random.range(1.5, 3.5), color,
      });
    }
  }

  function popup(x, y, text, color) {
    state.popups.push({ x, y, text, color, life: 1.6 });
  }

  // --- v2: pirate drones guard the belt, derelicts drift between the planets ---
  function spawnDrone(px, py) {
    state.drones.push({
      x: px, y: py, vx: 0, vy: 0, hp: DRONE_HP,
      patrolX: px, patrolY: py, fireT: random.range(1, 2.4),
      angle: random.next() * Math.PI * 2, chasing: false,
    });
  }

  function spawnDroneAtBelt() {
    // Somewhere in the belt, a fair distance from where the ship launches.
    for (let tries = 0; tries < 12; tries += 1) {
      const orbitR = random.range(900, 1520);
      const angle = random.next() * Math.PI * 2;
      const x = WORLD_CX + Math.cos(angle) * orbitR;
      const y = WORLD_CY + Math.sin(angle) * orbitR;
      const sx = WORLD_CX + STATION_ORBIT + 120;
      if (Math.hypot(x - sx, y - WORLD_CY) > 520) { spawnDrone(x, y); return; }
    }
    spawnDrone(WORLD_CX - 1100, WORLD_CY - 700);
  }

  function spawnWrecks() {
    state.wrecks = [];
    const kinds = ['credits', 'ferrite', 'fuel', 'shield'];
    for (let i = 0; i < WRECK_COUNT; i += 1) {
      // Between the planets' orbits, never on top of a planet or the station.
      let x = 0;
      let y = 0;
      for (let tries = 0; tries < 20; tries += 1) {
        const orbitR = random.range(620, 1680);
        const angle = random.next() * Math.PI * 2;
        x = WORLD_CX + Math.cos(angle) * orbitR;
        y = WORLD_CY + Math.sin(angle) * orbitR;
        const clear = state.planets.every((p) => {
          const pos = planetPos(p);
          return Math.hypot(x - pos.x, y - pos.y) > p.radius + 160;
        }) && state.wrecks.every((w) => Math.hypot(x - w.x, y - w.y) > 420);
        if (clear) break;
      }
      const kind = kinds[i % kinds.length];
      const amount = kind === 'credits' ? random.int(40, 90)
        : kind === 'ferrite' ? 2
        : kind === 'fuel' ? 50 : 0;
      state.wrecks.push({
        x, y, angle: random.next() * Math.PI * 2, looted: false,
        reward: { kind, amount },
      });
    }
  }

  function reset() {
    state.ship.x = WORLD_CX + STATION_ORBIT + 120;
    state.ship.y = WORLD_CY;
    state.ship.vx = 0;
    state.ship.vy = 0;
    state.ship.angle = 0;
    state.ship.thrusting = false;
    state.planets = PLANETS.map((def, i) => ({
      ...def,
      angle: def.angle,
      rareLeft: def.mineral ? 3 : 0,
      oreLeft: 6,
      scanned: false,
      speckles: Array.from({ length: 14 }, () => ({
        a: random.next() * Math.PI * 2,
        r: random.next() * 0.75,
        s: random.range(1.5, 4),
      })),
      index: i,
    }));
    state.asteroids = [];
    for (let i = 0; i < 26; i += 1) {
      const belt = i < 18;
      const orbitR = belt ? random.range(900, 1520) : random.range(300, 1700);
      const angle = random.next() * Math.PI * 2;
      const verts = Array.from({ length: 8 }, (_, k) => {
        const a = (k / 8) * Math.PI * 2;
        return { a, r: random.range(0.7, 1.15) };
      });
      state.asteroids.push({
        orbitR, angle, speed: random.range(0.002, 0.006) * (random.next() < 0.5 ? 1 : -1),
        radius: random.range(11, 26), rot: random.next() * Math.PI * 2,
        rotSpeed: random.range(-0.3, 0.3), verts,
        x: 0, y: 0,
      });
    }
    state.stars = [];
    for (let layer = 0; layer < 3; layer += 1) {
      const arr = [];
      for (let i = 0; i < 130 - layer * 30; i += 1) {
        arr.push({
          x: random.next() * WORLD_W, y: random.next() * WORLD_H,
          r: random.range(0.6, 1.8 - layer * 0.3),
          tw: random.next() * Math.PI * 2,
        });
      }
      state.stars.push(arr);
    }
    state.nebulas = [];
    for (let i = 0; i < 7; i += 1) {
      state.nebulas.push({
        x: random.next() * WORLD_W, y: random.next() * WORLD_H,
        r: random.range(260, 520),
        color: random.pick(['#274b8f', '#5b2d7a', '#1d5c4a', '#7a2d4b', '#2d4a7a']),
      });
    }
    state.stationAngle = 0;
    state.fuel = maxFuel();
    state.shield = maxShield();
    state.credits = 40;
    state.cargo = [];
    state.secured = [];
    state.upgrades = { engine: 0, cargo: 0, shield: 0, scanner: 0, tank: 0 };
    state.log = [];
    state.elapsed = 0;
    state.docked = false;
    state.scanning = null;
    state.mining = null;
    state.scanCooldown = 0;
    state.invulnerable = 0;
    state.sinceHit = 99;
    state.strandedTimer = 0;
    state.won = false;
    state.over = false;
    state.overReason = '';
    state.particles = [];
    state.popups = [];
    state.drones = [];
    state.bolts = [];
    state.bounty = { active: false, kills: 0, done: false, claimed: false };
    state.salvaging = null;
    state.fireCooldown = 0;
    state.droneRespawn = DRONE_RESPAWN_SECONDS;
    state.shake = 0;
    state.flash = 0;
    state.tutorial = 0;
    state.dronesDown = 0;
    state.salvagedCount = 0;
    for (let i = 0; i < DRONE_COUNT; i += 1) spawnDroneAtBelt();
    spawnWrecks();
    log('Launched from Haven Station. Survey the Kestrel system.');
    log('Mission: find all 5 rare minerals and bring them home.');
  }

  function nearestPlanet(x, y, maxD) {
    let best = null;
    let bestD = maxD;
    for (const p of state.planets) {
      const pos = planetPos(p);
      const d = dist(x, y, pos.x, pos.y) - p.radius;
      if (d < bestD) { bestD = d; best = { planet: p, pos, d }; }
    }
    return best;
  }

  function cargoCount(id) {
    return state.cargo.filter((c) => c === id).length;
  }

  // The station's prices, in one place: the dock panel shows these exact
  // numbers, so what the player is quoted is what they pay (v1 showed a
  // different refuel price than it charged).
  function refuelCost() {
    return Math.ceil((maxFuel() - state.fuel) / 4);
  }
  function repairCost() {
    return Math.ceil((maxShield() - state.shield) / 3);
  }

  function nearestWreck(x, y, maxD) {
    let best = null;
    let bestD = maxD;
    for (const w of state.wrecks) {
      if (w.looted) continue;
      const d = Math.hypot(x - w.x, y - w.y);
      if (d < bestD) { bestD = d; best = { wreck: w, d }; }
    }
    return best;
  }

  // The one thing the player should be doing right now, for the objective
  // banner and the off-screen marker. Priority: bring rares home, then scan
  // the nearest unknown world, then mine what is known, then salvage.
  function objective() {
    const holdingRare = state.cargo.some((c) => RARE_IDS.includes(c));
    if (state.secured.length >= 5) {
      return { step: 6, total: 6, text: 'All 5 secured — mission complete!', target: null };
    }
    if (holdingRare) {
      const st = stationPos();
      return { step: 5, total: 6, text: 'Return to Haven Station — deliver the rare minerals', target: { x: st.x, y: st.y, kind: 'station', label: 'HAVEN', r: 46 } };
    }
    const unscanned = state.planets.filter((p) => !p.scanned);
    if (unscanned.length > 0) {
      let best = unscanned[0];
      let bestD = Infinity;
      for (const p of unscanned) {
        const pos = planetPos(p);
        const d = Math.hypot(state.ship.x - pos.x, state.ship.y - pos.y);
        if (d < bestD) { bestD = d; best = p; }
      }
      const pos = planetPos(best);
      const inRange = bestD - best.radius < scanRange();
      return {
        step: 2, total: 6,
        text: inRange ? `Press E to scan ${best.name}` : `Fly to ${best.name} — scan it for minerals`,
        target: { x: pos.x, y: pos.y, kind: 'planet', label: best.name.toUpperCase(), r: best.radius },
      };
    }
    const mineable = state.planets.filter((p) => p.scanned && p.mineral && p.rareLeft > 0);
    if (mineable.length > 0) {
      let best = mineable[0];
      let bestD = Infinity;
      for (const p of mineable) {
        const pos = planetPos(p);
        const d = Math.hypot(state.ship.x - pos.x, state.ship.y - pos.y);
        if (d < bestD) { bestD = d; best = p; }
      }
      const pos = planetPos(best);
      return {
        step: 3, total: 6,
        text: `Mine ${MINERALS[best.mineral].name} on ${best.name} — hover slow and close`,
        target: { x: pos.x, y: pos.y, kind: 'planet', label: best.name.toUpperCase(), r: best.radius },
      };
    }
    const wreck = nearestWreck(state.ship.x, state.ship.y, Infinity);
    if (wreck) {
      return {
        step: 4, total: 6,
        text: 'Salvage a derelict wreck — fly close and hold E',
        target: { x: wreck.wreck.x, y: wreck.wreck.y, kind: 'wreck', label: 'WRECK', r: 30 },
      };
    }
    const st = stationPos();
    return { step: 5, total: 6, text: 'Return to Haven Station', target: { x: st.x, y: st.y, kind: 'station', label: 'HAVEN', r: 46 } };
  }

  // One-line tips for the first minute, shown until the player has done each
  // thing once. A new player should never wonder what to press next.
  function tutorialTip() {
    if (state.tutorial >= 4 || state.docked) return '';
    if (state.tutorial === 0) {
      return state.elapsed < 25
        ? 'First job: fly to the marked planet — click it, or thrust with WASD'
        : '';
    }
    if (state.tutorial === 1) return 'Scanned! Hover slow over the planet to mine its mineral';
    if (state.tutorial === 2) return 'Mineral aboard — fly back to Haven Station and press E to dock';
    if (state.tutorial === 3) return 'Docked! Refuel, sell Ferrite, take the pirate bounty, then launch';
    return '';
  }

  function step(dt, ctrl) {
    if (state.over || state.won) return 0;
    let events = 0;
    state.elapsed += dt;
    state.scanCooldown = Math.max(0, state.scanCooldown - dt);
    state.invulnerable = Math.max(0, state.invulnerable - dt);
    state.sinceHit += dt;
    state.fireCooldown = Math.max(0, state.fireCooldown - dt);
    state.shake = Math.max(0, state.shake - 26 * dt);
    state.flash = Math.max(0, state.flash - 1.8 * dt);
    const ship = state.ship;

    // The system keeps turning: planets, station and rocks on their orbits.
    for (const p of state.planets) p.angle += p.orbitSpeed * dt;
    state.stationAngle += 0.02 * dt;
    for (const rock of state.asteroids) {
      rock.angle += rock.speed * dt;
      rock.rot += rock.rotSpeed * dt;
      rock.x = WORLD_CX + Math.cos(rock.angle) * rock.orbitR;
      rock.y = WORLD_CY + Math.sin(rock.angle) * rock.orbitR;
    }
    const station = stationPos();

    // Particles and popups age whether docked or flying.
    for (const pt of state.particles) {
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
    }
    state.particles = state.particles.filter((pt) => pt.life > 0);
    for (const pp of state.popups) { pp.life -= dt; pp.y -= 22 * dt; }
    state.popups = state.popups.filter((pp) => pp.life > 0);

    if (state.docked) {
      ship.vx = 0;
      ship.vy = 0;
      ship.x = station.x + STATION_RADIUS + 26;
      ship.y = station.y;
      ship.angle = 0;
      if (ctrl.launch) {
        state.docked = false;
        ship.vx = 60;
        events |= EVENT_LAUNCH;
        if (state.tutorial === 3) state.tutorial = 4;
        log('Undocked. Fly safe, Surveyor.');
      }
      if (ctrl.refuel) {
        const missing = maxFuel() - state.fuel;
        const cost = refuelCost();
        if (missing > 0.5 && state.credits >= cost) {
          state.credits -= cost;
          state.fuel = maxFuel();
          events |= EVENT_REFUEL;
          log(`Refuelled to ${Math.round(state.fuel)} fuel for ${cost} cr.`);
        }
      }
      if (ctrl.repair) {
        const missing = maxShield() - state.shield;
        const cost = repairCost();
        if (missing > 0.5 && state.credits >= cost) {
          state.credits -= cost;
          state.shield = maxShield();
          events |= EVENT_REFUEL;
          log(`Shield repaired to ${Math.round(state.shield)} for ${cost} cr.`);
        }
      }
      // The pirate bounty: take the contract, destroy drones, claim the pay.
      if (ctrl.bounty) {
        if (!state.bounty.active && !state.bounty.claimed) {
          state.bounty.active = true;
          events |= EVENT_BOUNTY;
          log(`Bounty taken: destroy ${BOUNTY_KILLS} pirate drones for ${BOUNTY_REWARD} cr.`);
        } else if (state.bounty.active && state.bounty.done && !state.bounty.claimed) {
          state.bounty.claimed = true;
          state.bounty.active = false;
          state.credits += BOUNTY_REWARD;
          events |= EVENT_BOUNTY;
          log(`Bounty paid: +${BOUNTY_REWARD} cr for clearing the belt.`);
        }
      }
      if (ctrl.sell) {
        const ferrite = cargoCount('ferrite');
        if (ferrite > 0) {
          const gain = ferrite * MINERALS.ferrite.price;
          state.cargo = state.cargo.filter((c) => c !== 'ferrite');
          state.credits += gain;
          events |= EVENT_SELL;
          log(`Sold ${ferrite} Ferrite for ${gain} cr.`);
        }
      }
      if (ctrl.upgrade) {
        const def = UPGRADES.find((u) => u.id === ctrl.upgrade);
        const level = state.upgrades[ctrl.upgrade];
        const cost = def ? upgradeCost(ctrl.upgrade, level) : null;
        if (def && cost !== null && state.credits >= cost) {
          state.credits -= cost;
          state.upgrades[ctrl.upgrade] = level + 1;
          if (ctrl.upgrade === 'tank') state.fuel = maxFuel();
          if (ctrl.upgrade === 'shield') state.shield = maxShield();
          events |= EVENT_UPGRADE;
          log(`Installed ${def.name} Mk ${level + 1} for ${cost} cr.`);
        }
      }
      return events;
    }

    // --- Flight ---
    const mag = Math.hypot(ctrl.tx || 0, ctrl.ty || 0);
    ship.thrusting = mag > 0.05 && state.fuel > 0;
    if (ship.thrusting) {
      const nx = (ctrl.tx || 0) / (mag || 1);
      const ny = (ctrl.ty || 0) / (mag || 1);
      const power = Math.min(1, mag);
      ship.vx += nx * thrust() * power * dt;
      ship.vy += ny * thrust() * power * dt;
      ship.angle = Math.atan2(ny, nx);
      state.fuel = Math.max(0, state.fuel - THRUST_FUEL_PER_S * power * dt);
      // Engine exhaust.
      const bx = ship.x - Math.cos(ship.angle) * 16;
      const by = ship.y - Math.sin(ship.angle) * 16;
      state.particles.push({
        x: bx, y: by,
        vx: -Math.cos(ship.angle) * 120 + (random.next() - 0.5) * 40,
        vy: -Math.sin(ship.angle) * 120 + (random.next() - 0.5) * 40,
        life: 0.35, maxLife: 0.35, size: random.range(2, 4),
        color: random.pick(['#ffb347', '#ff7a3c', '#ffe08a']),
      });
    }
    const damp = Math.exp(-0.06 * dt);
    ship.vx *= damp;
    ship.vy *= damp;
    const speed = Math.hypot(ship.vx, ship.vy);
    const cap = maxSpeed();
    if (speed > cap) {
      ship.vx = (ship.vx / speed) * cap;
      ship.vy = (ship.vy / speed) * cap;
    }
    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;
    if (ship.x < 40) { ship.x = 40; ship.vx = Math.abs(ship.vx) * 0.5; }
    if (ship.x > WORLD_W - 40) { ship.x = WORLD_W - 40; ship.vx = -Math.abs(ship.vx) * 0.5; }
    if (ship.y < 40) { ship.y = 40; ship.vy = Math.abs(ship.vy) * 0.5; }
    if (ship.y > WORLD_H - 40) { ship.y = WORLD_H - 40; ship.vy = -Math.abs(ship.vy) * 0.5; }

    // Shield slowly recovers once the dust settles.
    if (state.sinceHit > SHIELD_REGEN_DELAY && state.shield < maxShield()) {
      state.shield = Math.min(maxShield(), state.shield + SHIELD_REGEN_PER_S * dt);
    }

    // --- Laser fire: Space (or J) shoots the nearest drone in range, else straight ahead ---
    if (ctrl.fire && state.fireCooldown <= 0) {
      state.fireCooldown = LASER_COOLDOWN;
      let target = null;
      let bestD = LASER_RANGE;
      for (const d of state.drones) {
        const dd = Math.hypot(d.x - ship.x, d.y - ship.y);
        if (dd < bestD) { bestD = dd; target = d; }
      }
      const aim = target
        ? Math.atan2(target.y - ship.y, target.x - ship.x)
        : ship.angle;
      const nx = ship.x + Math.cos(aim) * 20;
      const ny = ship.y + Math.sin(aim) * 20;
      state.bolts.push({
        x: nx, y: ny,
        vx: Math.cos(aim) * LASER_SPEED, vy: Math.sin(aim) * LASER_SPEED,
        life: 1.1, friendly: true,
      });
      events |= EVENT_SHOT;
    }

    // --- Pirate drones: patrol the belt, chase the ship up close, shoot back ---
    for (const d of state.drones) {
      const dd = Math.hypot(ship.x - d.x, ship.y - d.y);
      d.chasing = dd < DRONE_AGGRO_RANGE;
      let ax = 0;
      let ay = 0;
      if (d.chasing) {
        ax = ((ship.x - d.x) / (dd || 1)) * DRONE_CHASE_SPEED - d.vx;
        ay = ((ship.y - d.y) / (dd || 1)) * DRONE_CHASE_SPEED - d.vy;
      } else {
        // Drift back to the patrol point and circle it slowly.
        const pd = Math.hypot(d.patrolX - d.x, d.patrolY - d.y);
        const want = pd > 60 ? DRONE_PATROL_SPEED : 0;
        ax = ((d.patrolX - d.x) / (pd || 1)) * want - d.vx * 0.5;
        ay = ((d.patrolY - d.y) / (pd || 1)) * want - d.vy * 0.5;
      }
      d.vx += ax * dt * 2;
      d.vy += ay * dt * 2;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.angle = Math.atan2(d.vy, d.vx);
      if (d.chasing && dd < DRONE_FIRE_RANGE) {
        d.fireT -= dt;
        if (d.fireT <= 0) {
          d.fireT = DRONE_FIRE_INTERVAL * random.range(0.85, 1.15);
          // Lead the ship slightly: a fast ship is hard to hit.
          const lead = 0.35;
          const tx = ship.x + ship.vx * lead;
          const ty = ship.y + ship.vy * lead;
          const a = Math.atan2(ty - d.y, tx - d.x);
          state.bolts.push({
            x: d.x + Math.cos(a) * 16, y: d.y + Math.sin(a) * 16,
            vx: Math.cos(a) * DRONE_BOLT_SPEED, vy: Math.sin(a) * DRONE_BOLT_SPEED,
            life: 2.2, friendly: false,
          });
        }
      } else {
        d.fireT = Math.max(d.fireT, 0.4);
      }
    }
    // The belt never stays empty for long.
    if (state.drones.length < DRONE_MAX) {
      state.droneRespawn -= dt;
      if (state.droneRespawn <= 0) {
        state.droneRespawn = DRONE_RESPAWN_SECONDS;
        spawnDroneAtBelt();
        log('A pirate drone slipped into the belt.');
      }
    }

    // --- Bolts fly, hit drones or the ship, and fade ---
    for (const b of state.bolts) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (!b.friendly && state.invulnerable <= 0) {
        if (Math.hypot(b.x - ship.x, b.y - ship.y) < SHIP_RADIUS + 4) {
          b.life = 0;
          state.shield -= DRONE_BOLT_DAMAGE;
          state.sinceHit = 0;
          state.invulnerable = 0.6;
          state.shake = Math.max(state.shake, 9);
          state.flash = 0.55;
          burst(ship.x, ship.y, '#ff5d47', 10, 140);
          events |= EVENT_HIT;
          log(`Drone fire hit! Shield ${Math.max(0, Math.round(state.shield))}.`);
          if (state.shield <= 0) {
            state.shield = 0;
            state.over = true;
            state.overReason = 'pirates';
            burst(ship.x, ship.y, '#ff6b4a', 40, 260);
            burst(ship.x, ship.y, '#ffd94d', 24, 200);
            log('The pirates picked the Pathfinder apart.');
            return events | EVENT_OVER;
          }
        }
      }
    }
    // Friendly bolts vs drones (checked after the ship hits, same pass).
    for (const b of state.bolts) {
      if (!b.friendly || b.life <= 0) continue;
      for (const d of state.drones) {
        if (d.hp <= 0) continue;
        if (Math.hypot(b.x - d.x, b.y - d.y) < 18) {
          b.life = 0;
          d.hp -= 1;
          burst(d.x, d.y, '#ff8a5c', 6, 120);
          if (d.hp <= 0) {
            state.dronesDown += 1;
            state.credits += DRONE_KILL_CREDITS;
            burst(d.x, d.y, '#ff6b4a', 26, 240);
            burst(d.x, d.y, '#ffd94d', 14, 180);
            popup(d.x, d.y - 20, `+${DRONE_KILL_CREDITS} cr`, '#ffd94d');
            events |= EVENT_DRONE_DOWN;
            if (state.bounty.active && !state.bounty.done) {
              state.bounty.kills += 1;
              if (state.bounty.kills >= BOUNTY_KILLS) {
                state.bounty.done = true;
                log(`Bounty complete: ${BOUNTY_KILLS} drones down. Claim ${BOUNTY_REWARD} cr at Haven Station.`);
              } else {
                log(`Pirate drone destroyed! +${DRONE_KILL_CREDITS} cr (bounty ${state.bounty.kills}/${BOUNTY_KILLS}).`);
              }
            } else {
              log(`Pirate drone destroyed! +${DRONE_KILL_CREDITS} cr.`);
            }
          }
          break;
        }
      }
    }
    state.drones = state.drones.filter((d) => d.hp > 0);
    state.bolts = state.bolts.filter((b) => b.life > 0
      && b.x > 0 && b.x < WORLD_W && b.y > 0 && b.y < WORLD_H);

    // Asteroid impacts.
    for (const rock of state.asteroids) {
      const d = dist(ship.x, ship.y, rock.x, rock.y);
      if (d < rock.radius + SHIP_RADIUS && state.invulnerable <= 0) {
        state.shield -= ASTEROID_DAMAGE;
        state.sinceHit = 0;
        state.invulnerable = 1;
        state.shake = Math.max(state.shake, 10);
        state.flash = 0.4;
        const nx = (ship.x - rock.x) / (d || 1);
        const ny = (ship.y - rock.y) / (d || 1);
        ship.vx += nx * 150;
        ship.vy += ny * 150;
        burst(ship.x, ship.y, '#ffb347', 14, 160);
        events |= EVENT_HIT;
        log(`Hull impact! Shield ${Math.max(0, Math.round(state.shield))}.`);
        if (state.shield <= 0) {
          state.shield = 0;
          state.over = true;
          state.overReason = 'destroyed';
          burst(ship.x, ship.y, '#ff6b4a', 40, 260);
          burst(ship.x, ship.y, '#ffd94d', 24, 200);
          log('The Pathfinder broke apart among the rocks.');
          return events | EVENT_OVER;
        }
      }
    }

    // Planets are solid: bounce off gently.
    for (const p of state.planets) {
      const pos = planetPos(p);
      const d = dist(ship.x, ship.y, pos.x, pos.y);
      if (d < p.radius + SHIP_RADIUS) {
        const nx = (ship.x - pos.x) / (d || 1);
        const ny = (ship.y - pos.y) / (d || 1);
        ship.x = pos.x + nx * (p.radius + SHIP_RADIUS);
        ship.y = pos.y + ny * (p.radius + SHIP_RADIUS);
        const into = ship.vx * nx + ship.vy * ny;
        if (into < 0) {
          ship.vx -= nx * into * 1.6;
          ship.vy -= ny * into * 1.6;
        }
      }
    }

    // --- Scanning ---
    if (state.scanning) {
      const sc = state.scanning;
      const pos = planetPos(sc.planet);
      const d = dist(ship.x, ship.y, pos.x, pos.y) - sc.planet.radius;
      if (d > scanRange()) {
        state.scanning = null;
        log(`Scan of ${sc.planet.name} lost — out of range.`);
      } else {
        sc.t += dt;
        if (sc.t >= SCAN_SECONDS) {
          const p = sc.planet;
          p.scanned = true;
          state.scanning = null;
          state.fuel = Math.max(0, state.fuel - SCAN_FUEL_COST);
          state.scanCooldown = 0.5;
          events |= EVENT_SCAN;
          if (state.tutorial === 0) state.tutorial = 1;
          if (p.mineral) {
            log(`Scanned ${p.name}: ${MINERALS[p.mineral].name} detected (${p.rareLeft} units).`);
          } else {
            log(`Scanned ${p.name}: Ferrite deposits (${p.oreLeft} units). No rare mineral.`);
          }
          popup(pos.x, pos.y - p.radius - 14, 'SCANNED', '#8fe3ff');
        }
      }
    } else if (ctrl.scan && state.scanCooldown <= 0) {
      const near = nearestPlanet(ship.x, ship.y, scanRange());
      if (near && !near.planet.scanned) {
        state.scanning = { planet: near.planet, t: 0 };
        log(`Scanning ${near.planet.name}…`);
      }
    }

    // --- Mining ---
    const near = nearestPlanet(ship.x, ship.y, MINE_RANGE);
    const curSpeed = Math.hypot(ship.vx, ship.vy);
    if (near && curSpeed < MINE_SLOW && state.cargo.length < maxCargo()
      && (near.planet.rareLeft > 0 || near.planet.oreLeft > 0)) {
      if (!state.mining || state.mining.planet !== near.planet) {
        state.mining = { planet: near.planet, t: 0 };
      }
      state.mining.t += dt;
      const pos = planetPos(near.planet);
      const mx = ship.x + (pos.x - ship.x) * 0.5;
      const my = ship.y + (pos.y - ship.y) * 0.5;
      if (random.next() < 0.5) {
        state.particles.push({
          x: mx + (random.next() - 0.5) * 30, y: my + (random.next() - 0.5) * 30,
          vx: (ship.x - mx) * 0.4, vy: (ship.y - my) * 0.4,
          life: 0.4, maxLife: 0.4, size: random.range(1.5, 3),
          color: near.planet.mineral ? MINERALS[near.planet.mineral].color : '#cfd6dd',
        });
      }
      if (state.mining.t >= MINE_SECONDS) {
        state.mining.t = 0;
        const p = near.planet;
        let id;
        if (p.rareLeft > 0) { p.rareLeft -= 1; id = p.mineral; }
        else { p.oreLeft -= 1; id = 'ferrite'; }
        state.cargo.push(id);
        events |= EVENT_PICKUP;
        if (state.tutorial === 1) state.tutorial = 2;
        log(`Collected 1 × ${MINERALS[id].name} from ${p.name}.`);
        popup(ship.x, ship.y - 24, `+1 ${MINERALS[id].name}`, MINERALS[id].color);
        burst(ship.x, ship.y, MINERALS[id].color, 8, 90);
        if (p.rareLeft === 0 && p.oreLeft === 0) {
          events |= EVENT_DEPLETED;
          log(`${p.name} is mined out.`);
        }
      }
    } else {
      state.mining = null;
    }

    // --- Salvage: hold E by a derelict to crack it open ---
    const nearWreck = nearestWreck(ship.x, ship.y, SALVAGE_RANGE);
    if (state.salvaging) {
      const sv = state.salvaging;
      const d = Math.hypot(ship.x - sv.wreck.x, ship.y - sv.wreck.y);
      if (sv.wreck.looted || d > SALVAGE_RANGE + 30) {
        state.salvaging = null;
        log('Salvage aborted — drifted away from the wreck.');
      } else {
        sv.t += dt;
        if (random.next() < 0.4) {
          state.particles.push({
            x: sv.wreck.x + (random.next() - 0.5) * 40,
            y: sv.wreck.y + (random.next() - 0.5) * 40,
            vx: (ship.x - sv.wreck.x) * 0.3, vy: (ship.y - sv.wreck.y) * 0.3,
            life: 0.4, maxLife: 0.4, size: random.range(1.5, 3), color: '#8fe3ff',
          });
        }
        if (sv.t >= SALVAGE_SECONDS) {
          const w = sv.wreck;
          w.looted = true;
          state.salvaging = null;
          state.salvagedCount += 1;
          events |= EVENT_SALVAGE;
          const r = w.reward;
          if (r.kind === 'credits') {
            state.credits += r.amount;
            log(`Salvaged the wreck: +${r.amount} cr in sealed cargo.`);
            popup(ship.x, ship.y - 24, `+${r.amount} cr`, '#ffd94d');
          } else if (r.kind === 'ferrite') {
            state.cargo.push('ferrite', 'ferrite');
            log('Salvaged the wreck: 2 × Ferrite pulled from the hold.');
            popup(ship.x, ship.y - 24, '+2 Ferrite', '#cfd6dd');
          } else if (r.kind === 'fuel') {
            state.fuel = Math.min(maxFuel(), state.fuel + r.amount);
            log(`Salvaged the wreck: siphoned +${r.amount} fuel.`);
            popup(ship.x, ship.y - 24, `+${r.amount} fuel`, '#ffb347');
          } else {
            state.shield = maxShield();
            log('Salvaged the wreck: a spare shield cell — shield fully restored.');
            popup(ship.x, ship.y - 24, 'Shield restored', '#7fd4e8');
          }
          burst(w.x, w.y, '#8fe3ff', 12, 120);
        }
      }
    } else if (ctrl.salvage && nearWreck) {
      state.salvaging = { wreck: nearWreck.wreck, t: 0 };
      log('Cracking the derelict open… hold still.');
    }

    // --- Docking ---
    const sd = dist(ship.x, ship.y, station.x, station.y);
    if (ctrl.dock && sd < DOCK_RANGE && curSpeed < DOCK_MAX_SPEED) {
      state.docked = true;
      state.scanning = null;
      state.mining = null;
      events |= EVENT_DOCK;
      // Rare minerals in the hold are secured in the station vault.
      const rares = state.cargo.filter((c) => RARE_IDS.includes(c));
      for (const id of rares) {
        if (!state.secured.includes(id)) {
          state.secured.push(id);
          log(`Secured 1 × ${MINERALS[id].name} at Haven Station (${state.secured.length}/5).`);
        }
      }
      state.cargo = state.cargo.filter((c) => !RARE_IDS.includes(c));
      log('Docked at Haven Station.');
      if (state.tutorial === 2) state.tutorial = 3;
      if (state.secured.length >= 5) {
        state.won = true;
        events |= EVENT_WIN;
        log('All 5 rare minerals secured. Mission complete!');
      }
    }

    // --- Out of fuel: drifting to a stop far from home ends the run ---
    if (state.fuel <= 0) {
      if (curSpeed < 8) {
        state.strandedTimer += dt;
        if (state.strandedTimer > 6) {
          state.over = true;
          state.overReason = 'stranded';
          log('Fuel gone, drifting cold. The rescue beacon went unanswered.');
          return events | EVENT_OVER;
        }
      } else {
        state.strandedTimer = 0;
      }
    } else {
      state.strandedTimer = 0;
    }
    return events;
  }

  function ambient(dt) {
    // Title-screen drift: the system turns, nothing else happens.
    for (const p of state.planets) p.angle += p.orbitSpeed * dt;
    state.stationAngle += 0.02 * dt;
    for (const rock of state.asteroids) {
      rock.angle += rock.speed * dt;
      rock.rot += rock.rotSpeed * dt;
      rock.x = WORLD_CX + Math.cos(rock.angle) * rock.orbitR;
      rock.y = WORLD_CY + Math.sin(rock.angle) * rock.orbitR;
    }
    state.elapsed += dt;
  }

  reset();

  return {
    state,
    reset,
    step,
    ambient,
    stationPos,
    planetPos,
    maxFuel,
    maxShield,
    maxCargo,
    maxSpeed,
    scanRange,
    cargoCount,
    log,
    refuelCost,
    repairCost,
    nearestWreck,
    objective,
    tutorialTip,
    sunPos: () => ({ x: WORLD_CX, y: WORLD_CY, r: SUN_RADIUS }),
  };
}
