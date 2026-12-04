// Keyboard and pointer input. Held keys give steering; one-shot presses (confirm, pause,
// scan, dock) are queued as bit flags and taken once by the loop, so a press between two
// frames is never lost and never counted twice. A mouse click on the map sets a navigation
// target in world coordinates (converted by main.js); a click on a body in scan range starts
// a scan instead.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_SCAN = 4;
export const ACTION_DOCK = 8;
export const ACTION_MUTE = 16;

const THRUST = new Set(['KeyW', 'ArrowUp']);
const BRAKE = new Set(['KeyS', 'ArrowDown']);
const LEFT = new Set(['KeyA', 'ArrowLeft']);
const RIGHT = new Set(['KeyD', 'ArrowRight']);
const HARVEST = new Set(['KeyH']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const SCAN = new Set(['KeyE']);
const DOCK = new Set(['KeyR']);
const MUTE = new Set(['KeyM']);

export function createInput(canvas, toWorld) {
  let thrust = false;
  let brake = false;
  let left = false;
  let right = false;
  let harvest = false;
  let dockHeld = false;
  let actions = 0;
  let navClick = null;
  let clickScan = false;

  window.addEventListener('keydown', (event) => {
    if (THRUST.has(event.code)) thrust = true;
    else if (BRAKE.has(event.code)) brake = true;
    else if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (HARVEST.has(event.code)) harvest = true;
    else if (DOCK.has(event.code)) dockHeld = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (SCAN.has(event.code)) {
      if (!event.repeat) actions |= ACTION_SCAN;
    } else if (MUTE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (THRUST.has(event.code)) thrust = false;
    else if (BRAKE.has(event.code)) brake = false;
    else if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (HARVEST.has(event.code)) harvest = false;
    else if (DOCK.has(event.code)) dockHeld = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    thrust = false;
    brake = false;
    left = false;
    right = false;
    harvest = false;
    dockHeld = false;
  });
  canvas.addEventListener('pointerdown', (event) => {
    const point = toWorld(event.clientX, event.clientY);
    if (point) {
      navClick = point;
      clickScan = true;
    }
    actions |= ACTION_CONFIRM;
  });

  return {
    /** The held steering state, read every frame. */
    controls() {
      return {
        thrust,
        brake,
        rotate: (right ? 1 : 0) - (left ? 1 : 0),
        harvestHeld: harvest,
        dock: dockHeld,
        scanPressed: false,
        navClick: null,
      };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** A world point the pilot clicked since the last call, or null. */
    takeNavClick() {
      const point = navClick;
      navClick = null;
      return point;
    },
    /** True when the last click should also try a scan (a click is both "fly there" and "scan it"). */
    takeClickScan() {
      const value = clickScan;
      clickScan = false;
      return value;
    },
  };
}
