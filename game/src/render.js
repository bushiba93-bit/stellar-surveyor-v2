// All drawing: the parallax starfield, the sun, the orbiting planets, the
// station, the ship and its exhaust, the HUD (fuel, shield, cargo, credits,
// mission checklist, discovery log, minimap) and the title / pause / end screens.
import {
  MINERALS, RARE_IDS, SUN_RADIUS, UPGRADES, VIEW_H, VIEW_W, WORLD_H, WORLD_W,
} from './config.js';

export const SCREEN_TITLE = 0;
export const SCREEN_PLAY = 1;
export const SCREEN_PAUSED = 2;
export const SCREEN_OVER = 3;
export const SCREEN_WIN = 4;

function fmtTime(ms) {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function bar(ctx, x, y, w, h, frac, fill, label, text) {
  ctx.fillStyle = 'rgba(8, 14, 26, 0.72)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = fill;
  ctx.fillRect(x + 1, y + 1, Math.max(0, (w - 2) * Math.min(1, Math.max(0, frac))), h - 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w, h);
  ctx.fillStyle = '#fff';
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + 6, y + h / 2 + 0.5);
  ctx.textAlign = 'right';
  ctx.fillText(text, x + w - 6, y + h / 2 + 0.5);
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  canvas.width = VIEW_W;
  canvas.height = VIEW_H;
  let dockButtons = [];
  let time = 0;
  // Smoothed camera: the view eases after the ship instead of snapping to it.
  // Set on the first frame so a staged screenshot always starts identical.
  let camX = null;
  let camY = null;

  function camera(state, screen) {
    let tx;
    let ty;
    if (screen === SCREEN_TITLE) {
      // The title looks out over the whole system, sun in the middle.
      // Offset so the sun sits at the left third and the title text reads
      // on dark sky, not on the sun's glow.
      tx = WORLD_W / 2 - VIEW_W / 2 + 500;
      ty = WORLD_H / 2 - VIEW_H / 2;
    } else {
      const s = state.ship;
      tx = Math.max(VIEW_W / 2, Math.min(WORLD_W - VIEW_W / 2, s.x)) - VIEW_W / 2;
      ty = Math.max(VIEW_H / 2, Math.min(WORLD_H - VIEW_H / 2, s.y)) - VIEW_H / 2;
    }
    if (camX === null || camY === null) { camX = tx; camY = ty; }
    camX += (tx - camX) * 0.14;
    camY += (ty - camY) * 0.14;
    // Screen shake: a deterministic wobble (sin of the frame clock), so a
    // staged screenshot still reproduces exactly even mid-shake.
    const sh = state.shake || 0;
    return {
      x: camX + Math.sin(time * 47.3) * sh * 0.6,
      y: camY + Math.cos(time * 39.7) * sh * 0.6,
    };
  }

  function drawBackground(state, cam) {
    const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    g.addColorStop(0, '#050914');
    g.addColorStop(0.55, '#0a1128');
    g.addColorStop(1, '#04060d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    // Nebula wash, fixed to the world.
    for (const n of state.nebulas) {
      const sx = n.x - cam.x;
      const sy = n.y - cam.y;
      if (sx < -n.r || sx > VIEW_W + n.r || sy < -n.r || sy > VIEW_H + n.r) continue;
      const rg = ctx.createRadialGradient(sx, sy, 0, sx, sy, n.r);
      rg.addColorStop(0, n.color + '2e');
      rg.addColorStop(1, n.color + '00');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(sx, sy, n.r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Three parallax star layers.
    state.stars.forEach((layer, li) => {
      const par = 0.25 + li * 0.25;
      ctx.fillStyle = li === 0 ? '#8fa8d8' : li === 1 ? '#cdd8ee' : '#ffffff';
      for (const st of layer) {
        const sx = ((st.x - cam.x * par) % WORLD_W + WORLD_W) % WORLD_W - 40;
        const sy = ((st.y - cam.y * par) % WORLD_H + WORLD_H) % WORLD_H - 40;
        if (sx < -4 || sx > VIEW_W + 4 || sy < -4 || sy > VIEW_H + 4) continue;
        const tw = 0.55 + 0.45 * Math.sin(time * 1.5 + st.tw);
        ctx.globalAlpha = tw;
        ctx.beginPath();
        ctx.arc(sx, sy, st.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    });
  }

  function drawSun(world, cam) {
    const sun = world.sunPos();
    const sx = sun.x - cam.x;
    const sy = sun.y - cam.y;
    const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, SUN_RADIUS * 3.2);
    glow.addColorStop(0, 'rgba(255, 214, 110, 0.55)');
    glow.addColorStop(0.4, 'rgba(255, 150, 60, 0.18)');
    glow.addColorStop(1, 'rgba(255, 150, 60, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sx, sy, SUN_RADIUS * 3.2, 0, Math.PI * 2);
    ctx.fill();
    const core = ctx.createRadialGradient(sx - 18, sy - 18, 4, sx, sy, SUN_RADIUS);
    core.addColorStop(0, '#fff6d8');
    core.addColorStop(0.55, '#ffd76a');
    core.addColorStop(1, '#ff9a3c');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(sx, sy, SUN_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    if (sx > 90 && sx < VIEW_W - 90) ctx.fillText('KESTREL STAR', sx, sy + SUN_RADIUS + 18);
  }

  function drawPlanet(world, p, cam, showLabels) {
    const pos = world.planetPos(p);
    const sx = pos.x - cam.x;
    const sy = pos.y - cam.y;
    if (sx < -p.radius - 80 || sx > VIEW_W + p.radius + 80 || sy < -p.radius - 80 || sy > VIEW_H + p.radius + 80) return;
    // Orbit path.
    ctx.strokeStyle = 'rgba(160, 190, 255, 0.10)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(WORLD_W / 2 - cam.x, WORLD_H / 2 - cam.y, p.orbitR, 0, Math.PI * 2);
    ctx.stroke();
    // Atmosphere.
    const atm = ctx.createRadialGradient(sx, sy, p.radius * 0.8, sx, sy, p.radius * 1.35);
    atm.addColorStop(0, p.color + '00');
    atm.addColorStop(0.7, p.color + '30');
    atm.addColorStop(1, p.color + '00');
    ctx.fillStyle = atm;
    ctx.beginPath();
    ctx.arc(sx, sy, p.radius * 1.35, 0, Math.PI * 2);
    ctx.fill();
    // Body.
    const body = ctx.createRadialGradient(sx - p.radius * 0.35, sy - p.radius * 0.4, p.radius * 0.1, sx, sy, p.radius);
    body.addColorStop(0, p.color);
    body.addColorStop(1, p.dark);
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(sx, sy, p.radius, 0, Math.PI * 2);
    ctx.fill();
    // Surface speckles.
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (const sp of p.speckles) {
      const px = sx + Math.cos(sp.a) * p.radius * sp.r;
      const py = sy + Math.sin(sp.a) * p.radius * sp.r;
      ctx.beginPath();
      ctx.arc(px, py, sp.s, 0, Math.PI * 2);
      ctx.fill();
    }
    // v2 surface style: each world reads differently at a glance.
    ctx.save();
    ctx.beginPath();
    ctx.arc(sx, sy, p.radius, 0, Math.PI * 2);
    ctx.clip();
    if (p.style === 'bands') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
      for (let i = -2; i <= 2; i += 1) {
        ctx.fillRect(sx - p.radius, sy + i * p.radius * 0.42 - 5, p.radius * 2, 9);
      }
      ctx.fillStyle = 'rgba(0,0,0,0.10)';
      for (let i = -2; i <= 2; i += 1) {
        ctx.fillRect(sx - p.radius, sy + i * p.radius * 0.42 + 12, p.radius * 2, 6);
      }
    } else if (p.style === 'craters') {
      for (const sp of p.speckles.slice(0, 6)) {
        const px = sx + Math.cos(sp.a) * p.radius * sp.r;
        const py = sy + Math.sin(sp.a) * p.radius * sp.r;
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.beginPath();
        ctx.arc(px, py, sp.s + 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.18)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(px, py, sp.s + 4, Math.PI * 0.9, Math.PI * 1.7);
        ctx.stroke();
      }
    } else if (p.style === 'clouds') {
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      for (let i = 0; i < 5; i += 1) {
        const cy = sy - p.radius * 0.6 + i * p.radius * 0.32;
        ctx.beginPath();
        ctx.ellipse(sx + (i % 2 ? 8 : -8), cy, p.radius * 0.85, 7, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (p.style === 'ice') {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1.5;
      for (const sp of p.speckles.slice(0, 5)) {
        const px = sx + Math.cos(sp.a) * p.radius * sp.r;
        const py = sy + Math.sin(sp.a) * p.radius * sp.r;
        ctx.beginPath();
        ctx.moveTo(px - 14, py + 4);
        ctx.lineTo(px, py - 6);
        ctx.lineTo(px + 14, py + 2);
        ctx.stroke();
      }
    } else if (p.style === 'lava') {
      ctx.strokeStyle = 'rgba(255, 190, 80, 0.75)';
      ctx.lineWidth = 2;
      for (const sp of p.speckles.slice(0, 5)) {
        const px = sx + Math.cos(sp.a) * p.radius * sp.r;
        const py = sy + Math.sin(sp.a) * p.radius * sp.r;
        ctx.beginPath();
        ctx.moveTo(px - 12, py - 8);
        ctx.lineTo(px + 2, py + 2);
        ctx.lineTo(px + 14, py - 4);
        ctx.stroke();
      }
    } else if (p.style === 'swirl') {
      ctx.strokeStyle = 'rgba(255,255,255,0.20)';
      ctx.lineWidth = 5;
      for (let i = 0; i < 3; i += 1) {
        ctx.beginPath();
        ctx.arc(sx, sy, p.radius * (0.3 + i * 0.25), i * 1.1, i * 1.1 + Math.PI * 1.2);
        ctx.stroke();
      }
    }
    ctx.restore();
    // Ring.
    if (p.ring) {
      ctx.strokeStyle = 'rgba(240, 210, 140, 0.55)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(sx, sy, p.radius * 1.7, p.radius * 0.42, -0.35, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(240, 210, 140, 0.25)';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.ellipse(sx, sy, p.radius * 1.9, p.radius * 0.5, -0.35, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Label.
    if (!showLabels) return;
    const ship = world.state.ship;
    const near = Math.hypot(ship.x - pos.x, ship.y - pos.y) < 620;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.font = '700 14px system-ui, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText(p.name.toUpperCase(), sx, sy + p.radius + 22);
    if (p.scanned && p.mineral) {
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.fillStyle = MINERALS[p.mineral].color;
      ctx.fillText(`◆ ${MINERALS[p.mineral].name} ×${p.rareLeft}`, sx, sy + p.radius + 40);
    } else if (p.scanned) {
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.fillStyle = '#cfd6dd';
      ctx.fillText(`Ferrite ×${p.oreLeft}`, sx, sy + p.radius + 40);
    } else if (near) {
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.fillStyle = '#9fb4d8';
      ctx.fillText('Unscanned — press E in range', sx, sy + p.radius + 40);
    }
    // Scan progress ring.
    if (world.state.scanning && world.state.scanning.planet === p) {
      const frac = world.state.scanning.t / 1.2;
      ctx.strokeStyle = '#8fe3ff';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(sx, sy, p.radius + 14, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
      ctx.stroke();
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.fillStyle = '#8fe3ff';
      ctx.fillText('SCANNING…', sx, sy - p.radius - 22);
    }
  }

  function drawStation(world, cam, showLabels) {
    const pos = world.stationPos();
    const sx = pos.x - cam.x;
    const sy = pos.y - cam.y;
    if (sx < -120 || sx > VIEW_W + 120 || sy < -120 || sy > VIEW_H + 120) return;
    // Docking beacon.
    const pulse = 0.5 + 0.5 * Math.sin(time * 3);
    const beacon = ctx.createRadialGradient(sx, sy, 0, sx, sy, 110);
    beacon.addColorStop(0, `rgba(120, 220, 255, ${0.10 + pulse * 0.12})`);
    beacon.addColorStop(1, 'rgba(120, 220, 255, 0)');
    ctx.fillStyle = beacon;
    ctx.beginPath();
    ctx.arc(sx, sy, 110, 0, Math.PI * 2);
    ctx.fill();
    // Rotating ring.
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(time * 0.4);
    ctx.strokeStyle = '#b8c6dd';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, 0, 44, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#7fd4e8';
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 44, Math.sin(a) * 44, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    // Hub.
    const hub = ctx.createRadialGradient(sx - 8, sy - 8, 2, sx, sy, 26);
    hub.addColorStop(0, '#eef3fa');
    hub.addColorStop(1, '#7c8aa5');
    ctx.fillStyle = hub;
    ctx.beginPath();
    ctx.arc(sx, sy, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#22314d';
    ctx.beginPath();
    ctx.arc(sx, sy, 10, 0, Math.PI * 2);
    ctx.fill();
    if (!showLabels) return;
    ctx.fillStyle = '#fff';
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HAVEN STATION', sx, sy + 66);
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.fillStyle = '#9fb4d8';
    ctx.fillText('dock · refuel · upgrade', sx, sy + 82);
  }

  function drawAsteroids(state, cam) {
    ctx.fillStyle = '#8a7a68';
    for (const rock of state.asteroids) {
      const sx = rock.x - cam.x;
      const sy = rock.y - cam.y;
      if (sx < -40 || sx > VIEW_W + 40 || sy < -40 || sy > VIEW_H + 40) continue;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(rock.rot);
      ctx.beginPath();
      rock.verts.forEach((v, i) => {
        const px = Math.cos(v.a) * rock.radius * v.r;
        const py = Math.sin(v.a) * rock.radius * v.r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fillStyle = '#7d6f5e';
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.beginPath();
      ctx.arc(-rock.radius * 0.25, -rock.radius * 0.25, rock.radius * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawWrecks(world, cam) {
    const state = world.state;
    for (const w of state.wrecks) {
      const sx = w.x - cam.x;
      const sy = w.y - cam.y;
      if (sx < -80 || sx > VIEW_W + 80 || sy < -80 || sy > VIEW_H + 80) continue;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(w.angle);
      ctx.globalAlpha = w.looted ? 0.45 : 1;
      // A broken hull: two hull plates, torn apart.
      ctx.fillStyle = '#5d6b7d';
      ctx.beginPath();
      ctx.moveTo(-22, -7);
      ctx.lineTo(4, -9);
      ctx.lineTo(8, 0);
      ctx.lineTo(-2, 8);
      ctx.lineTo(-22, 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#46536a';
      ctx.beginPath();
      ctx.moveTo(12, -5);
      ctx.lineTo(24, -2);
      ctx.lineTo(20, 6);
      ctx.lineTo(10, 5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
      // A dying beacon blinks while there is anything left to salvage.
      if (!w.looted) {
        const blink = Math.sin(time * 4 + w.x) > 0;
        ctx.fillStyle = blink ? '#ff5d47' : 'rgba(255, 93, 71, 0.25)';
        ctx.beginPath();
        ctx.arc(sx, sy - 14, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      const ship = state.ship;
      const near = Math.hypot(ship.x - w.x, ship.y - w.y) < 420;
      if (near && !w.looted) {
        ctx.textAlign = 'center';
        ctx.font = '700 12px system-ui, sans-serif';
        ctx.fillStyle = '#8fe3ff';
        ctx.fillText('DERELICT — press E to salvage', sx, sy + 40);
      } else if (near && w.looted) {
        ctx.textAlign = 'center';
        ctx.font = '600 11px system-ui, sans-serif';
        ctx.fillStyle = '#7c8aa5';
        ctx.fillText('DERELICT — salvaged', sx, sy + 40);
      }
      // Salvage progress ring.
      if (state.salvaging && state.salvaging.wreck === w) {
        const frac = state.salvaging.t / 2.0;
        ctx.strokeStyle = '#8fe3ff';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(sx, sy, 34, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.font = '700 12px system-ui, sans-serif';
        ctx.fillStyle = '#8fe3ff';
        ctx.fillText('SALVAGING…', sx, sy - 42);
      }
    }
  }

  function drawDrones(world, cam) {
    const state = world.state;
    for (const d of state.drones) {
      const sx = d.x - cam.x;
      const sy = d.y - cam.y;
      if (sx < -50 || sx > VIEW_W + 50 || sy < -50 || sy > VIEW_H + 50) continue;
      // A red glow when it has spotted the ship.
      if (d.chasing) {
        const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, 42);
        glow.addColorStop(0, 'rgba(255, 70, 50, 0.30)');
        glow.addColorStop(1, 'rgba(255, 70, 50, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(sx, sy, 42, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(d.angle);
      ctx.fillStyle = '#c23b2e';
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(-8, -9);
      ctx.lineTo(-4, 0);
      ctx.lineTo(-8, 9);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ff8a7a';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#ffd94d';
      ctx.beginPath();
      ctx.arc(2, 0, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      // Hull pips: three hits to kill one.
      ctx.fillStyle = '#ff5d47';
      for (let i = 0; i < d.hp; i += 1) {
        ctx.beginPath();
        ctx.arc(sx - 8 + i * 8, sy - 22, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawBolts(world, cam) {
    for (const b of world.state.bolts) {
      const sx = b.x - cam.x;
      const sy = b.y - cam.y;
      const len = 14;
      const mag = Math.hypot(b.vx, b.vy) || 1;
      const tx = sx - (b.vx / mag) * len;
      const ty = sy - (b.vy / mag) * len;
      ctx.strokeStyle = b.friendly ? '#bfefff' : '#ff7a5c';
      ctx.globalAlpha = Math.min(1, b.life * 2);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  function drawShip(state, cam) {
    const s = state.ship;
    const sx = s.x - cam.x;
    const sy = s.y - cam.y;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(s.angle);
    // Engine flame.
    if (s.thrusting) {
      const fl = 16 + Math.random() * 12;
      const fg = ctx.createLinearGradient(-12, 0, -12 - fl, 0);
      fg.addColorStop(0, 'rgba(255, 220, 130, 0.95)');
      fg.addColorStop(1, 'rgba(255, 110, 40, 0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(-12, -5);
      ctx.lineTo(-12 - fl, 0);
      ctx.lineTo(-12, 5);
      ctx.closePath();
      ctx.fill();
    }
    // Hull.
    const hg = ctx.createLinearGradient(-16, 0, 18, 0);
    hg.addColorStop(0, '#5d7ea6');
    hg.addColorStop(0.6, '#dfe9f5');
    hg.addColorStop(1, '#8fb4d8');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.moveTo(20, 0);
    ctx.lineTo(-12, -11);
    ctx.lineTo(-7, 0);
    ctx.lineTo(-12, 11);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(10, 20, 40, 0.6)';
    ctx.lineWidth = 1;
    ctx.stroke();
    // Cockpit.
    ctx.fillStyle = '#1d4e6e';
    ctx.beginPath();
    ctx.arc(6, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Invulnerability blink.
    if (state.invulnerable > 0 && Math.floor(time * 12) % 2 === 0) {
      ctx.strokeStyle = 'rgba(255, 220, 120, 0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx, sy, 22, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawBeamAndParticles(world, cam) {
    const state = world.state;
    if (state.mining) {
      const p = state.mining.planet;
      const pos = world.planetPos(p);
      const sx = state.ship.x - cam.x;
      const sy = state.ship.y - cam.y;
      const ex = pos.x - cam.x;
      const ey = pos.y - cam.y;
      const col = p.mineral ? MINERALS[p.mineral].color : '#cfd6dd';
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.75;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.globalAlpha = 0.25;
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.globalAlpha = 1;
      const frac = state.mining.t / 1.4;
      ctx.fillStyle = col;
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`MINING ${p.name.toUpperCase()} ${Math.round(frac * 100)}%`, (sx + ex) / 2, (sy + ey) / 2 - 12);
    }
    for (const pt of state.particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x - cam.x, pt.y - cam.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    for (const pp of state.popups) {
      ctx.globalAlpha = Math.max(0, pp.life / 1.6);
      ctx.fillStyle = pp.color;
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.fillText(pp.text, pp.x - cam.x, pp.y - cam.y);
    }
    ctx.globalAlpha = 1;
  }

  function drawNavTarget(state, cam, navTarget) {
    if (!navTarget) return;
    const sx = state.ship.x - cam.x;
    const sy = state.ship.y - cam.y;
    const tx = navTarget.x - cam.x;
    const ty = navTarget.y - cam.y;
    ctx.strokeStyle = 'rgba(143, 227, 255, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.setLineDash([]);
    const pulse = 6 + Math.sin(time * 5) * 2;
    ctx.strokeStyle = '#8fe3ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(tx, ty, 10 + pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(tx - 16, ty);
    ctx.lineTo(tx - 6, ty);
    ctx.moveTo(tx + 6, ty);
    ctx.lineTo(tx + 16, ty);
    ctx.moveTo(tx, ty - 16);
    ctx.lineTo(tx, ty - 6);
    ctx.moveTo(tx, ty + 6);
    ctx.lineTo(tx, ty + 16);
    ctx.stroke();
  }

  function drawHud(world, opts) {
    const state = world.state;
    const fuelMax = world.maxFuel();
    const shieldMax = world.maxShield();
    const cargoMax = world.maxCargo();
    ctx.textBaseline = 'middle';
    // Top-left resource panel.
    ctx.fillStyle = 'rgba(6, 12, 24, 0.66)';
    ctx.fillRect(12, 12, 268, 118);
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.strokeRect(12.5, 12.5, 268, 118);
    bar(ctx, 22, 22, 248, 20, state.fuel / fuelMax, state.fuel < 20 ? '#ff5d47' : '#ffb347', 'FUEL', `${Math.round(state.fuel)} / ${fuelMax}`);
    bar(ctx, 22, 50, 248, 20, state.shield / shieldMax, '#7fd4e8', 'SHIELD', `${Math.round(state.shield)} / ${shieldMax}`);
    ctx.fillStyle = '#fff';
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    const ferrite = state.cargo.filter((c) => c === 'ferrite').length;
    const rares = state.cargo.filter((c) => RARE_IDS.includes(c)).length;
    ctx.fillText(`CARGO  ${state.cargo.length}/${cargoMax}   ◆ Ferrite ${ferrite}   ◆ Rare ${rares}`, 22, 86);
    ctx.fillStyle = '#ffd94d';
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.fillText(`◈ ${state.credits} cr`, 22, 112);
    ctx.fillStyle = '#9fb4d8';
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`T+ ${fmtTime(state.elapsed * 1000)}`, 270, 112);

    // Mission checklist, right side under the minimap.
    const mx = VIEW_W - 192;
    const my = 196;
    ctx.fillStyle = 'rgba(6, 12, 24, 0.66)';
    ctx.fillRect(mx, my, 180, 178);
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.strokeRect(mx + 0.5, my + 0.5, 180, 178);
    ctx.fillStyle = '#fff';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('MISSION — RARE MINERALS', mx + 10, my + 16);
    RARE_IDS.forEach((id, i) => {
      const got = state.secured.includes(id);
      const inHold = state.cargo.includes(id);
      const y = my + 40 + i * 19;
      ctx.fillStyle = MINERALS[id].color;
      ctx.beginPath();
      ctx.arc(mx + 18, y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = got ? '#8fe3a8' : '#dfe9f5';
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.fillText(MINERALS[id].name, mx + 30, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = got ? '#8fe3a8' : inHold ? '#ffd94d' : '#7c8aa5';
      ctx.fillText(got ? '✓ SECURED' : inHold ? 'IN HOLD' : '○', mx + 170, y);
      ctx.textAlign = 'left';
    });
    // Pirate bounty progress, when the contract is live.
    const b = state.bounty;
    ctx.font = '600 12px system-ui, sans-serif';
    if (b.active || b.claimed) {
      ctx.fillStyle = b.done && !b.claimed ? '#ffd94d' : '#ff8a7a';
      ctx.fillText(b.claimed ? '☠ Bounty claimed' : b.done ? '☠ Bounty done — claim it!' : `☠ Pirate bounty ${b.kills}/3`, mx + 10, my + 144);
    } else {
      ctx.fillStyle = '#7c8aa5';
      ctx.fillText('☠ Bounty — ask at Haven', mx + 10, my + 144);
    }
    ctx.fillStyle = state.secured.length >= 5 ? '#8fe3a8' : '#9fb4d8';
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.fillText(state.secured.length >= 5 ? '✓ All secured — mission done!' : '→ Bring all 5 home to Haven', mx + 10, my + 164);

    // Discovery log, bottom-left.
    const logLines = state.log.slice(-5);
    const lx = 12;
    const ly = VIEW_H - 24 - logLines.length * 20 - 8;
    ctx.fillStyle = 'rgba(6, 12, 24, 0.66)';
    ctx.fillRect(lx, ly, 430, logLines.length * 20 + 16);
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.strokeRect(lx + 0.5, ly + 0.5, 430, logLines.length * 20 + 16);
    ctx.fillStyle = '#8fe3ff';
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('DISCOVERY LOG', lx + 10, ly + 13);
    ctx.font = '600 12px system-ui, sans-serif';
    logLines.forEach((entry, i) => {
      const y = ly + 32 + i * 20;
      ctx.fillStyle = '#7c8aa5';
      ctx.fillText(fmtTime(entry.t * 1000), lx + 10, y);
      ctx.fillStyle = '#dfe9f5';
      const text = entry.text.length > 52 ? entry.text.slice(0, 52) + '…' : entry.text;
      ctx.fillText(text, lx + 52, y);
    });

    // Context hint, bottom-centre. Hidden while docked: the station panel
    // already explains the keys, and the two bars would collide.
    if (opts.hint && !state.docked) {
      ctx.font = '600 14px system-ui, sans-serif';
      const w = ctx.measureText(opts.hint).width + 28;
      const hx = (VIEW_W - w) / 2;
      const hy = VIEW_H - 44;
      ctx.fillStyle = 'rgba(6, 12, 24, 0.78)';
      ctx.fillRect(hx, hy, w, 30);
      ctx.strokeStyle = 'rgba(143, 227, 255, 0.4)';
      ctx.strokeRect(hx + 0.5, hy + 0.5, w, 30);
      ctx.fillStyle = '#dff3ff';
      ctx.textAlign = 'center';
      ctx.fillText(opts.hint, VIEW_W / 2, hy + 15.5);
    }

    // Mute + controls reminder, bottom-right.
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(opts.muted ? 'M — sound off · P — pause' : 'M mute · P pause · SPACE fire', VIEW_W - 14, VIEW_H - 14);

    // First-minute tutorial toast, under the objective banner.
    if (opts.tutorial) {
      ctx.font = '700 14px system-ui, sans-serif';
      const w = ctx.measureText(opts.tutorial).width + 30;
      const tx = (VIEW_W - w) / 2;
      const ty = 52;
      ctx.fillStyle = 'rgba(40, 32, 6, 0.85)';
      ctx.fillRect(tx, ty, w, 30);
      ctx.strokeStyle = 'rgba(255, 217, 77, 0.6)';
      ctx.strokeRect(tx + 0.5, ty + 0.5, w, 30);
      ctx.fillStyle = '#ffe9a8';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(opts.tutorial, VIEW_W / 2, ty + 15.5);
      ctx.textBaseline = 'alphabetic';
    }
  }

  function drawMinimap(world) {
    const size = 172;
    const x0 = VIEW_W - size - 12;
    const y0 = 12;
    const scale = size / WORLD_W;
    ctx.fillStyle = 'rgba(6, 12, 24, 0.72)';
    ctx.fillRect(x0, y0, size, size);
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.strokeRect(x0 + 0.5, y0 + 0.5, size, size);
    // Sun.
    ctx.fillStyle = '#ffd76a';
    ctx.beginPath();
    ctx.arc(x0 + WORLD_W / 2 * scale, y0 + WORLD_H / 2 * scale, 5, 0, Math.PI * 2);
    ctx.fill();
    // Orbit rings.
    ctx.strokeStyle = 'rgba(160,190,255,0.18)';
    for (const p of world.state.planets) {
      ctx.beginPath();
      ctx.arc(x0 + WORLD_W / 2 * scale, y0 + WORLD_H / 2 * scale, p.orbitR * scale, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (const p of world.state.planets) {
      const pos = world.planetPos(p);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(x0 + pos.x * scale, y0 + pos.y * scale, p.scanned ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    const st = world.stationPos();
    ctx.fillStyle = '#fff';
    ctx.fillRect(x0 + st.x * scale - 3, y0 + st.y * scale - 3, 6, 6);
    // Derelict wrecks: grey crosses, dim once salvaged.
    for (const w of world.state.wrecks) {
      ctx.fillStyle = w.looted ? 'rgba(125, 140, 160, 0.5)' : '#9fb4d8';
      ctx.fillRect(x0 + w.x * scale - 2, y0 + w.y * scale - 2, 4, 4);
    }
    // Pirate drones: red dots.
    ctx.fillStyle = '#ff5d47';
    for (const d of world.state.drones) {
      ctx.beginPath();
      ctx.arc(x0 + d.x * scale, y0 + d.y * scale, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    // Ship.
    const s = world.state.ship;
    ctx.save();
    ctx.translate(x0 + s.x * scale, y0 + s.y * scale);
    ctx.rotate(s.angle);
    ctx.fillStyle = '#8fe3ff';
    ctx.beginPath();
    ctx.moveTo(7, 0);
    ctx.lineTo(-5, -4.5);
    ctx.lineTo(-5, 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    // Viewport.
    const cam = camera(world.state);
    ctx.strokeStyle = 'rgba(143, 227, 255, 0.5)';
    ctx.strokeRect(x0 + cam.x * scale, y0 + cam.y * scale, VIEW_W * scale, VIEW_H * scale);
  }

  function drawDockPanel(world) {
    const state = world.state;
    const fuelMax = world.maxFuel();
    const shieldMax = world.maxShield();
    const cargoMax = world.maxCargo();
    const ferrite = state.cargo.filter((c) => c === 'ferrite').length;
    const refuelCost = world.refuelCost();
    const repairCost = world.repairCost();
    const sellGain = ferrite * MINERALS.ferrite.price;
    const panelW = 340;
    const panelH = 620;
    const px = (VIEW_W - panelW) / 2;
    const py = 76;
    ctx.fillStyle = 'rgba(5, 10, 22, 0.92)';
    ctx.fillRect(px, py, panelW, panelH);
    ctx.strokeStyle = 'rgba(143, 227, 255, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(px + 0.5, py + 0.5, panelW, panelH);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fff';
    ctx.font = '700 18px system-ui, sans-serif';
    ctx.fillText('HAVEN STATION', px + 18, py + 32);
    ctx.fillStyle = '#9fb4d8';
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.fillText(`Credits ${state.credits} cr   ·   Cargo ${state.cargo.length}/${cargoMax}   ·   Secured ${state.secured.length}/5`, px + 18, py + 54);
    dockButtons = [];
    let y = py + 74;
    const button = (label, sub, enabled, action) => {
      const h = 40;
      ctx.fillStyle = enabled ? 'rgba(38, 84, 138, 0.85)' : 'rgba(40, 48, 64, 0.6)';
      ctx.fillRect(px + 18, y, panelW - 36, h);
      ctx.strokeStyle = enabled ? 'rgba(143, 227, 255, 0.55)' : 'rgba(255,255,255,0.12)';
      ctx.strokeRect(px + 18.5, y + 0.5, panelW - 36, h);
      ctx.fillStyle = enabled ? '#fff' : '#7c8aa5';
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.fillText(label, px + 30, y + 16);
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.fillStyle = enabled ? '#bcd8ee' : '#5d6b82';
      ctx.fillText(sub, px + 30, y + 31);
      dockButtons.push({ x: px + 18, y, w: panelW - 36, h, action });
      y += h + 8;
    };
    button('⛽  Refuel  [1]', state.fuel >= fuelMax - 0.5 ? 'Tanks full' : `Top up ${Math.round(state.fuel)} → ${fuelMax} fuel · ${refuelCost} cr`, state.fuel < fuelMax - 0.5 && state.credits >= refuelCost, 'refuel');
    button('🛡  Repair shield  [2]', state.shield >= shieldMax - 0.5 ? 'Shield at full strength' : `Restore ${Math.round(state.shield)} → ${shieldMax} · ${repairCost} cr`, state.shield < shieldMax - 0.5 && state.credits >= repairCost, 'repair');
    button('⬡  Sell Ferrite  [3]', ferrite > 0 ? `Sell ${ferrite} Ferrite · +${sellGain} cr` : 'No Ferrite in the hold', ferrite > 0, 'sell');
    // Pirate bounty: take it, hunt drones, come back for the pay.
    const b = state.bounty;
    if (!b.active && !b.claimed) {
      button('☠  Pirate Bounty  [9]', `Destroy 3 pirate drones · reward 120 cr`, true, 'bounty');
    } else if (b.active && !b.done) {
      button('☠  Pirate Bounty  [9]', `Drones down ${b.kills}/3 — keep hunting`, false, 'bounty');
    } else if (b.active && b.done) {
      button('☠  Claim Bounty  [9]', `3/3 drones down · claim 120 cr`, true, 'bounty');
    } else {
      button('☠  Pirate Bounty', 'Claimed — the belt is quiet… for now', false, 'bounty');
    }
    y += 4;
    ctx.fillStyle = '#fff';
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText('UPGRADES', px + 18, y + 6);
    y += 20;
    UPGRADES.forEach((def, i) => {
      const level = state.upgrades[def.id];
      const cost = level >= def.max ? null : def.costs[level];
      const label = `${def.name} Mk ${level + 1}  [${4 + i}]`;
      const sub = cost === null ? `Maxed out — ${def.desc}` : `${def.desc} · ${cost} cr  (now Mk ${level})`;
      button(label, sub, cost !== null && state.credits >= cost, `upgrade:${def.id}`);
    });
    button('🚀  Launch  [E]', 'Undock and return to the survey', true, 'launch');
    ctx.fillStyle = '#9fb4d8';
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Click a button or press its key', px + panelW / 2, py + panelH - 12);
  }

  function overlay(title, lines, accent) {
    ctx.fillStyle = 'rgba(3, 6, 14, 0.72)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.textAlign = 'center';
    ctx.fillStyle = accent || '#fff';
    ctx.font = '800 54px system-ui, sans-serif';
    ctx.fillText(title, VIEW_W / 2, 250);
    ctx.fillStyle = '#dfe9f5';
    ctx.font = '600 17px system-ui, sans-serif';
    lines.forEach((line, i) => ctx.fillText(line, VIEW_W / 2, 300 + i * 30));
    ctx.fillStyle = '#8fe3ff';
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.fillText('— press SPACE or click to continue —', VIEW_W / 2, 300 + lines.length * 30 + 26);
  }

  function draw(state, world, screen, opts) {
    time += 1 / 60;
    const cam = camera(state, screen);
    const showLabels = screen !== SCREEN_TITLE;
    drawBackground(state, cam);
    drawSun(world, cam);
    for (const p of state.planets) drawPlanet(world, p, cam, showLabels);
    drawStation(world, cam, showLabels);
    drawWrecks(world, cam);
    drawAsteroids(state, cam);
    drawDrones(world, cam);
    drawShip(state, cam);
    drawBolts(world, cam);
    drawBeamAndParticles(world, cam);
    drawNavTarget(state, cam, opts.navTarget || null);
    if (opts.objective) drawObjective(world, cam, opts.objective);
    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) {
      drawHud(world, opts);
      drawMinimap(world);
      if (state.docked && screen === SCREEN_PLAY) drawDockPanel(world);
      else dockButtons = [];
    }
    if (screen === SCREEN_TITLE) {
      ctx.fillStyle = 'rgba(3, 6, 14, 0.45)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#8fe3ff';
      ctx.font = '700 15px system-ui, sans-serif';
      ctx.fillText('M A K E . F U N   ·   S P A C E   E X P L O R A T I O N', VIEW_W / 2, 150);
      ctx.fillStyle = '#fff';
      ctx.font = '800 64px system-ui, sans-serif';
      ctx.fillText('STELLAR SURVEYOR', VIEW_W / 2, 225);
      ctx.fillStyle = '#ffd94d';
      ctx.font = '600 19px system-ui, sans-serif';
      ctx.fillText('Chart the Kestrel system. Find all 5 rare minerals. Bring them home.', VIEW_W / 2, 268);
      ctx.fillStyle = '#dfe9f5';
      ctx.font = '600 15px system-ui, sans-serif';
      ctx.fillText('WASD / arrows — thrust      ·      Click — fly there      ·      E — scan / dock / salvage', VIEW_W / 2, 330);
      ctx.fillText('SPACE — fire the laser      ·      Mine by hovering over a planet      ·      Sell Ferrite at Haven Station', VIEW_W / 2, 356);
      ctx.fillText('Pirate drones guard the belt — and pay a bounty. Derelict wrecks hide salvage.', VIEW_W / 2, 382);
      if (opts.bestMs) {
        ctx.fillStyle = '#8fe3a8';
        ctx.font = '700 15px system-ui, sans-serif';
        ctx.fillText(`Best mission: ${fmtTime(opts.bestMs)}`, VIEW_W / 2, 424);
      }
      const pulse = 0.6 + 0.4 * Math.sin(time * 3);
      ctx.globalAlpha = pulse;
      ctx.fillStyle = '#8fe3ff';
      ctx.font = '800 20px system-ui, sans-serif';
      ctx.fillText('— CLICK OR PRESS SPACE TO LAUNCH —', VIEW_W / 2, 480);
      ctx.globalAlpha = 1;
    }
    if (screen === SCREEN_PAUSED) {
      overlay('PAUSED', ['The Kestrel system waits for you.'], '#8fe3ff');
    }
    if (screen === SCREEN_WIN) {
      const lines = [
        `All 5 rare minerals secured at Haven Station.`,
        `Mission time ${fmtTime(state.elapsed * 1000)}   ·   Credits ${state.credits} cr`,
        `The Kestrel system is fully charted.`,
      ];
      overlay('MISSION COMPLETE', lines, '#8fe3a8');
    }
    if (screen === SCREEN_OVER) {
      const reason = state.overReason === 'stranded'
        ? 'Out of fuel, drifting cold between the stars.'
        : state.overReason === 'pirates'
          ? 'The pirate drones picked the Pathfinder apart.'
          : 'The Pathfinder broke apart among the rocks.';
      const lines = [
        reason,
        `Minerals secured ${state.secured.length}/5   ·   Time ${fmtTime(state.elapsed * 1000)}`,
        'The survey is not over — the system is still out there.',
      ];
      overlay('SURVEY FAILED', lines, '#ff7a6b');
    }
    // Hit flash: a red wash that fades as the shield steadies.
    if (state.flash > 0) {
      ctx.fillStyle = `rgba(255, 60, 35, ${state.flash * 0.16})`;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    }
  }

  // The current objective, top-centre, plus a marker on the target itself:
  // a pulsing diamond where it is on screen, an edge arrow where it is not.
  function drawObjective(world, cam, objective) {
    const text = `OBJECTIVE ${objective.step}/${objective.total}  ·  ${objective.text}`;
    ctx.font = '700 14px system-ui, sans-serif';
    const w = ctx.measureText(text).width + 30;
    const hx = (VIEW_W - w) / 2;
    const hy = 12;
    ctx.fillStyle = 'rgba(6, 12, 24, 0.78)';
    ctx.fillRect(hx, hy, w, 30);
    ctx.strokeStyle = 'rgba(143, 227, 255, 0.55)';
    ctx.strokeRect(hx + 0.5, hy + 0.5, w, 30);
    ctx.fillStyle = '#dff3ff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, VIEW_W / 2, hy + 15.5);
    ctx.textBaseline = 'alphabetic';
    if (!objective.target) return;
    const t = objective.target;
    const sx = t.x - cam.x;
    const sy = t.y - cam.y;
    const pulse = 1 + Math.sin(time * 5) * 0.18;
    const onScreen = sx > 60 && sx < VIEW_W - 60 && sy > 60 && sy < VIEW_H - 60;
    ctx.strokeStyle = '#8fe3ff';
    ctx.fillStyle = '#8fe3ff';
    ctx.lineWidth = 2;
    if (onScreen) {
      const r = 16 * pulse;
      const my = sy - (t.r || 0) - 26;
      ctx.beginPath();
      ctx.moveTo(sx, my - r);
      ctx.lineTo(sx + r * 0.7, my);
      ctx.lineTo(sx, my + r);
      ctx.lineTo(sx - r * 0.7, my);
      ctx.closePath();
      ctx.stroke();
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(t.label, sx, my - r - 8);
    } else {
      // Clamp the marker to the screen edge and point it at the target.
      const cx = VIEW_W / 2;
      const cy = VIEW_H / 2;
      const dx = sx - cx;
      const dy = sy - cy;
      const ang = Math.atan2(dy, dx);
      const ex = cx + Math.cos(ang) * (VIEW_W / 2 - 46);
      const ey = cy + Math.sin(ang) * (VIEW_H / 2 - 46);
      const exC = Math.max(30, Math.min(VIEW_W - 30, ex));
      const eyC = Math.max(56, Math.min(VIEW_H - 30, ey));
      ctx.save();
      ctx.translate(exC, eyC);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(-8, -9);
      ctx.lineTo(-8, 9);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      const distM = Math.round(Math.hypot(dx, dy) / 10);
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${t.label} · ${distM}m`, exC, eyC + 24);
    }
  }

  return {
    draw,
    dockButtons: () => dockButtons,
    SCREEN_TITLE,
    SCREEN_PLAY,
    SCREEN_PAUSED,
    SCREEN_OVER,
    SCREEN_WIN,
  };
}
