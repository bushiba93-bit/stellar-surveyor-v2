// The screenshot scenes behind ?shot=title|explore|mine|win. Each one plays the
// real rules forward from a fresh world for a fixed number of steps, steered by
// an autopilot (steer toward the next goal, scan, mine, dock), so the frame is
// what a real game looks like and the same seed always gives the same frame.
// v2: the explore shot also swings by a derelict wreck, so the frame shows
// the new salvage content; the pilot fights no drones — it outruns them.
import { STEP } from './config.js';
import { steerToward } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN } from './render.js';

const SAMPLE = STEP;

/** Drive the ship toward a point; returns the control for one step. */
function flyTo(world, tx, ty) {
  const ctrl = steerToward(world.state, tx, ty, world.maxSpeed());
  return { tx: ctrl.tx, ty: ctrl.ty };
}

/**
 * The shot autopilot: a little state machine over the real controls.
 * opts: { onlyPlanet (index into the rare planets, or null for all),
 *         mineUnits (rare units to take from each planet) }
 */
function createPilot(world, opts = {}) {
  const state = world.state;
  const onlyPlanet = opts.onlyPlanet ?? null;
  const mineUnits = opts.mineUnits ?? 1;
  let phase = 'scan';
  let planetIndex = 0;
  let targetPlanet = null;

  function rarePlanets() {
    const all = state.planets.filter((p) => p.mineral);
    return onlyPlanet === null ? all : [all[onlyPlanet]];
  }

  function step() {
    const ctrl = { tx: 0, ty: 0 };
    if (state.won || state.over) return ctrl;
    const station = world.stationPos();
    if (phase === 'done') return ctrl;

    if (phase === 'scan' || phase === 'mine') {
      const planets = rarePlanets();
      targetPlanet = planets[planetIndex];
      if (!targetPlanet) { phase = 'home'; return ctrl; }
      const pos = world.planetPos(targetPlanet);
      const d = Math.hypot(state.ship.x - pos.x, state.ship.y - pos.y) - targetPlanet.radius;
      if (phase === 'scan') {
        if (!targetPlanet.scanned) {
          if (d < world.scanRange() * 0.9) ctrl.scan = true;
          const f = flyTo(world, pos.x, pos.y);
          ctrl.tx = f.tx; ctrl.ty = f.ty;
          return ctrl;
        }
        phase = 'mine';
        return ctrl;
      }
      // Mine `mineUnits` rare units, then move on.
      const have = state.cargo.filter((c) => c === targetPlanet.mineral).length;
      if (have >= mineUnits) {
        planetIndex += 1;
        phase = planetIndex >= planets.length ? 'home' : 'scan';
        return ctrl;
      }
      if (state.cargo.length >= world.maxCargo()) { phase = 'home'; return ctrl; }
      if (d < 80) {
        const speed = Math.hypot(state.ship.vx, state.ship.vy);
        if (speed > 60) {
          // Brake: thrust against the velocity.
          ctrl.tx = -state.ship.vx / 240;
          ctrl.ty = -state.ship.vy / 240;
          return ctrl;
        }
        // Hover: mining runs itself in world.step.
        return ctrl;
      }
      const f = flyTo(world, pos.x, pos.y);
      ctrl.tx = f.tx; ctrl.ty = f.ty;
      return ctrl;
    }

    if (phase === 'home') {
      const d = Math.hypot(state.ship.x - station.x, state.ship.y - station.y);
      const speed = Math.hypot(state.ship.vx, state.ship.vy);
      if (d < 90 && speed < 80) {
        ctrl.dock = true;
        return ctrl;
      }
      const f = flyTo(world, station.x, station.y);
      ctrl.tx = f.tx; ctrl.ty = f.ty;
      return ctrl;
    }
    return ctrl;
  }

  return { step, get phase() { return phase; } };
}

/**
 * Set `world` to the named scene (title, explore, mine or win; any other name
 * is title) and return the screen to draw over it.
 */
export function stageShot(name, world) {
  world.reset();
  const state = world.state;
  if (name !== 'explore' && name !== 'mine' && name !== 'win') {
    for (let i = 0; i < 5 / SAMPLE; i += 1) world.ambient(SAMPLE);
    return { screen: SCREEN_TITLE };
  }
  const pilot = createPilot(world, name === 'mine' ? { onlyPlanet: 0, mineUnits: 3 } : {});
  // Shots fly a well-kitted ship: the frame should show the game at its best.
  state.upgrades = { engine: 2, cargo: 1, shield: 1, scanner: 2, tank: 1 };
  state.fuel = world.maxFuel();
  state.shield = world.maxShield();
  state.credits = 120;
  const limit = name === 'win' ? 420 : name === 'mine' ? 150 : 60;
  let screen = SCREEN_PLAY;
  for (let i = 0; i < limit / SAMPLE; i += 1) {
    let ctrl = pilot.step();
    // Explore shot: once Cinder is scanned, swing by the nearest derelict
    // wreck so the frame shows the salvage content too.
    if (name === 'explore' && state.planets[0].scanned) {
      const wreck = world.nearestWreck(state.ship.x, state.ship.y, Infinity);
      if (wreck) {
        const d = Math.hypot(state.ship.x - wreck.wreck.x, state.ship.y - wreck.wreck.y);
        if (d < 300) break;
        ctrl = flyTo(world, wreck.wreck.x, wreck.wreck.y);
      }
    }
    world.step(SAMPLE, ctrl);
    if (name === 'mine') {
      const cinder = state.planets[0];
      const got = state.cargo.filter((c) => c === 'lumen').length;
      if (got >= 2 && state.mining && state.mining.planet === cinder && state.mining.t > 0.4) break;
    }
    if (state.won) { screen = SCREEN_WIN; break; }
    if (state.over) { screen = SCREEN_OVER; break; }
  }
  if (name === 'win' && !state.won && !state.over) {
    // The autopilot ran out of road: stage the win from a finished survey.
    // (Kept as a fallback only; the pilot normally docks with all five.)
    state.secured = ['lumen', 'void', 'solarite', 'frost', 'nova'];
    state.docked = true;
    state.won = true;
    state.log.push({ t: state.elapsed, text: 'All 5 rare minerals secured. Mission complete!' });
    screen = SCREEN_WIN;
  }
  return { screen };
}
