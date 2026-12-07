// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between five screens: title, play,
// paused, win and game over. Clicking space sets a nav target; the ship's
// autopilot steers there until the player thrusts by hand.
//
// ?seed=N fixes the system layout. ?shot=title|explore|mine|win (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import {
  createWorld, EVENT_BOUNTY, EVENT_DOCK, EVENT_DRONE_DOWN, EVENT_HIT,
  EVENT_OVER, EVENT_PICKUP, EVENT_SALVAGE, EVENT_SCAN, EVENT_SELL,
  EVENT_SHOT, EVENT_UPGRADE, EVENT_WIN, steerToward,
} from './world.js';
import {
  ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_SCAN_DOCK, createInput,
} from './input.js';
import { createAudio } from './audio.js';
import {
  createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN,
} from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best time then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  const hints = {
    explore: 'WASD to thrust · click anywhere to fly there · E scans planets · SPACE fires',
    mine: 'Mining Cinder — hold still for the beam.',
  };
  let painted = 0;
  function paint() {
    renderer.draw(world.state, world, scene.screen, {
      bestMs: 0, muted: false, hint: hints[name] || '',
      // Staged play shots show the objective banner, like a real game does.
      objective: scene.screen === SCREEN_PLAY ? world.objective() : null,
      tutorial: '',
    });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    input.clearNavTarget();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Playing. Survey the Kestrel system and bring home all 5 rare minerals.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    announce(`Survey failed. ${world.state.secured.length} of 5 minerals secured.`);
  }

  function winGame() {
    screen = SCREEN_WIN;
    const ms = Math.round(world.state.elapsed * 1000);
    if (!best || ms < best) {
      best = ms;
      saveBest(best);
    }
    announce(`Mission complete in ${Math.round(world.state.elapsed)} seconds.`);
  }

  // The hint line under the playfield: what the player can do right here.
  function hintFor() {
    const state = world.state;
    if (state.docked) return 'Docked — refuel, repair, sell and upgrade, then launch [E].';
    if (state.salvaging) return `Salvaging wreck… ${Math.round((state.salvaging.t / 2) * 100)}% — hold still.`;
    if (state.fuel < world.maxFuel() * 0.2) return '⚠ FUEL LOW — get back to Haven Station!';
    if (state.scanning) return `Scanning ${state.scanning.planet.name}… hold position.`;
    if (state.mining) return `Mining ${state.mining.planet.name} — hold still for the beam.`;
    const st = world.stationPos();
    const sd = Math.hypot(state.ship.x - st.x, state.ship.y - st.y);
    const speed = Math.hypot(state.ship.vx, state.ship.vy);
    if (sd < 110 && speed < 90) return 'Press E to dock at Haven Station.';
    const wreck = world.nearestWreck(state.ship.x, state.ship.y, 90);
    if (wreck) return 'Derelict wreck — press E to salvage it.';
    // Nearest unscanned planet in scan range?
    for (const p of state.planets) {
      if (p.scanned) continue;
      const pos = world.planetPos(p);
      const d = Math.hypot(state.ship.x - pos.x, state.ship.y - pos.y) - p.radius;
      if (d < world.scanRange()) return `Press E to scan ${p.name}.`;
    }
    for (const p of state.planets) {
      const pos = world.planetPos(p);
      const d = Math.hypot(state.ship.x - pos.x, state.ship.y - pos.y) - p.radius;
      if (d < 95) return `Hover over ${p.name} to mine — slow down first.`;
    }
    const droneNear = state.drones.some((d) => Math.hypot(d.x - state.ship.x, d.y - state.ship.y) < 420);
    if (droneNear) return 'Pirate drone! Hold SPACE to fire the laser.';
    return 'WASD to thrust · click anywhere to fly there · E scans planets · SPACE fires';
  }

  function handleEvents(events) {
    if (events & EVENT_PICKUP) audio.pickup();
    if (events & EVENT_SCAN) audio.scan();
    if (events & EVENT_HIT) audio.hit();
    if (events & EVENT_DOCK) audio.dock();
    if (events & EVENT_SELL) audio.sell();
    if (events & EVENT_UPGRADE) audio.upgrade();
    if (events & EVENT_SHOT) audio.laser();
    if (events & EVENT_DRONE_DOWN) audio.explosion();
    if (events & EVENT_SALVAGE) audio.salvage();
    if (events & EVENT_BOUNTY) audio.upgrade();
    if (events & EVENT_WIN) { audio.win(); winGame(); }
    else if (events & EVENT_OVER) { audio.over(); endGame(); }
  }

  function step(actions) {
    if (screen === SCREEN_TITLE) {
      world.ambient(STEP);
      return;
    }
    const tv = input.thrustVector();
    const ctrl = { tx: 0, ty: 0 };
    if (tv.manual) {
      input.clearNavTarget();
      ctrl.tx = tv.x;
      ctrl.ty = tv.y;
    } else if (input.navTarget) {
      const f = steerToward(world.state, input.navTarget.x, input.navTarget.y, world.maxSpeed());
      ctrl.tx = f.tx;
      ctrl.ty = f.ty;
      if (f.arrive) input.clearNavTarget();
    }
    if (actions & ACTION_SCAN_DOCK) {
      const state = world.state;
      if (state.docked) ctrl.launch = true;
      else {
        const st = world.stationPos();
        const sd = Math.hypot(state.ship.x - st.x, state.ship.y - st.y);
        const speed = Math.hypot(state.ship.vx, state.ship.vy);
        if (sd < 110 && speed < 90) ctrl.dock = true;
        // E by a wreck starts a salvage; anywhere else it scans a planet.
        else if (world.nearestWreck(state.ship.x, state.ship.y, 90)) ctrl.salvage = true;
        else ctrl.scan = true;
      }
    }
    if (world.state.docked) {
      const dock = input.takeDockActions();
      ctrl.refuel = dock.refuel;
      ctrl.repair = dock.repair;
      ctrl.sell = dock.sell;
      ctrl.upgrade = dock.upgrade;
      ctrl.bounty = dock.bounty;
      if (dock.launch) ctrl.launch = true;
    }
    // Hold Space (or J) to fire the laser at the nearest pirate drone.
    ctrl.fire = input.firing();
    const events = world.step(STEP, ctrl);
    audio.setThrust(world.state.ship.thrusting && screen === SCREEN_PLAY);
    handleEvents(events);
  }

  function handleClicks() {
    const click = input.takeClick();
    if (!click) return;
    audio.unlock();
    if (screen === SCREEN_TITLE || screen === SCREEN_OVER || screen === SCREEN_WIN) {
      startGame();
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    // Docked: clicks land on station-panel buttons first.
    if (world.state.docked) {
      const rect = canvas.getBoundingClientRect();
      const scaleX = 1280 / rect.width;
      const scaleY = 720 / rect.height;
      const cx = click.x * scaleX;
      const cy = click.y * scaleY;
      for (const b of renderer.dockButtons()) {
        if (cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h) {
          const actions = { refuel: false, repair: false, sell: false, upgrade: null, launch: false, bounty: false };
          if (b.action === 'refuel') actions.refuel = true;
          else if (b.action === 'repair') actions.repair = true;
          else if (b.action === 'sell') actions.sell = true;
          else if (b.action === 'launch') actions.launch = true;
          else if (b.action === 'bounty') actions.bounty = true;
          else if (b.action.startsWith('upgrade:')) actions.upgrade = b.action.slice(8);
          const events = world.step(STEP, {
            tx: 0, ty: 0, ...actions,
          });
          handleEvents(events);
          return;
        }
      }
      return; // Clicked the panel background: no nav target.
    }
    // Flying: set a nav target in world coordinates.
    const rect = canvas.getBoundingClientRect();
    const scaleX = 1280 / rect.width;
    const scaleY = 720 / rect.height;
    const camX = Math.max(640, Math.min(3600 - 640, world.state.ship.x)) - 640;
    const camY = Math.max(360, Math.min(3600 - 360, world.state.ship.y)) - 360;
    input.setNavTarget({
      x: camX + click.x * scaleX,
      y: camY + click.y * scaleY,
    });
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleClicks();
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER || screen === SCREEN_WIN)) {
      audio.unlock();
      startGame();
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      audio.setThrust(false);
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      // Edge actions (E to scan/dock/launch) belong to the first step only:
      // a slow frame that catches up with two steps must not launch and
      // re-dock on the same key press.
      let firstStep = true;
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step(firstStep ? actions : 0);
        firstStep = false;
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, world, screen, {
      bestMs: best,
      muted: audio.muted,
      hint: screen === SCREEN_PLAY ? hintFor() : '',
      navTarget: input.navTarget,
      objective: screen === SCREEN_PLAY ? world.objective() : null,
      tutorial: screen === SCREEN_PLAY ? world.tutorialTip() : '',
    });
  }

  // Leaving the tab pauses a running game rather than letting it drift unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      audio.setThrust(false);
      announce('Paused.');
    }
  });

  announce('Stellar Surveyor. Press Space or click to launch.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else {
  // ?debug=1 exposes the world for automated play-testing; nothing else changes.
  if (params.get('debug')) window.__world = world;
  runGame();
}
