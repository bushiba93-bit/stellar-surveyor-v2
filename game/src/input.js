// Keyboard and mouse: WASD / arrows to thrust, click to set a nav target,
// E to scan / dock / salvage, Space or J to fire the laser, P to pause,
// M to mute. Docked, the number keys work the station panel (1 refuel,
// 2 repair, 3 sell, 4–8 upgrades, 9 pirate bounty).
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_SCAN_DOCK = 4;
export const ACTION_MUTE = 8;
export const ACTION_LAUNCH = 16;

export function createInput(canvas) {
  const keys = new Set();
  let actions = 0;
  let navTarget = null; // {x, y} in world coordinates, or null
  let clicked = null; // {x, y} screen coordinates of the last click, consumed by the caller
  let refuel = false;
  let repair = false;
  let sell = false;
  let upgrade = null;
  let launch = false;
  let bounty = false;

  function keyName(e) {
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    return k;
  }

  function onKeyDown(e) {
    const k = keyName(e);
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    if (e.repeat) return;
    keys.add(k);
    if (k === ' ' || k === 'enter') actions |= ACTION_CONFIRM;
    if (k === 'p' || k === 'escape') actions |= ACTION_PAUSE;
    if (k === 'e') actions |= ACTION_SCAN_DOCK;
    if (k === 'm') actions |= ACTION_MUTE;
    if (k === '1') refuel = true;
    if (k === '2') repair = true;
    if (k === '3') sell = true;
    if (k === '4') upgrade = 'engine';
    if (k === '5') upgrade = 'cargo';
    if (k === '6') upgrade = 'shield';
    if (k === '7') upgrade = 'scanner';
    if (k === '8') upgrade = 'tank';
    if (k === '9') bounty = true;
  }

  function onKeyUp(e) {
    keys.delete(keyName(e));
  }

  function onPointerDown(e) {
    const rect = canvas.getBoundingClientRect();
    clicked = { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onPointerDown);

  function thrustVector() {
    let x = 0;
    let y = 0;
    if (keys.has('a') || keys.has('arrowleft')) x -= 1;
    if (keys.has('d') || keys.has('arrowright')) x += 1;
    if (keys.has('w') || keys.has('arrowup')) y -= 1;
    if (keys.has('s') || keys.has('arrowdown')) y += 1;
    if (x !== 0 && y !== 0) {
      x *= Math.SQRT1_2;
      y *= Math.SQRT1_2;
    }
    return { x, y, manual: x !== 0 || y !== 0 };
  }

  return {
    thrustVector,
    // Held down: the laser fires while Space or J is down.
    firing() { return keys.has(' ') || keys.has('j'); },
    takeActions() {
      const a = actions;
      actions = 0;
      return a;
    },
    takeDockActions() {
      const out = { refuel, repair, sell, upgrade, launch, bounty };
      refuel = false;
      repair = false;
      sell = false;
      upgrade = null;
      launch = false;
      bounty = false;
      return out;
    },
    takeClick() {
      const c = clicked;
      clicked = null;
      return c;
    },
    get navTarget() { return navTarget; },
    setNavTarget(t) { navTarget = t; },
    clearNavTarget() { navTarget = null; },
  };
}
