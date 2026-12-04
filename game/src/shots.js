// The screenshot scenes behind ?shot=start|play|scan|end. Each one plays the real rules
// forward from a fresh world for a fixed script, steered by an autopilot that flies the ship
// the way a player would — thrust toward the target, brake to stop, scan in range, harvest,
// dock to refuel — so the frame is what a real game looks like and the same seed always
// gives the same frame. No teleporting, no state edits: only the controls a player has.
//
// The autopilot routes around Aurelion (a straight leg that would cross the star gets a
// detour waypoint), caps its speed so it can stop in time, and brakes by stopping distance,
// because the star kills and fuel is finite.
import { SHIP, STEP } from './config.js';
import { STAR, bodyById } from './system.js';
import { autopilotControls } from './ship.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN } from './render.js';

const START_SECONDS = 5;
const MAX_SECONDS = 600;
const STAR_CLEARANCE = 420;

/** Steering toward a point through the ship's velocity-aware autopilot. */
function steerTo(ship, tx, ty, stopDist) {
  return autopilotControls(ship, tx, ty, stopDist);
}

function idleControls() {
  return { thrust: false, rotate: 0, brake: false, dock: false, scanPressed: false, harvestHeld: false, navClick: null };
}

/**
 * Waypoints from (fx, fy) to (tx, ty): the direct leg, or a detour around Aurelion when the
 * direct leg would pass within STAR_CLEARANCE of the star.
 */
function routeWaypoints(fx, fy, tx, ty) {
  const dx = tx - fx;
  const dy = ty - fy;
  const len2 = dx * dx + dy * dy;
  let t = ((STAR.x - fx) * dx + (STAR.y - fy) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = fx + dx * t;
  const cy = fy + dy * t;
  if (Math.hypot(STAR.x - cx, STAR.y - cy) > STAR_CLEARANCE) return [{ x: tx, y: ty }];
  let nx = cx - STAR.x;
  let ny = cy - STAR.y;
  const nl = Math.hypot(nx, ny) || 1;
  nx /= nl;
  ny /= nl;
  return [
    { x: STAR.x + nx * STAR_CLEARANCE, y: STAR.y + ny * STAR_CLEARANCE },
    { x: tx, y: ty },
  ];
}

/** Fly the leg's waypoints in order; returns true when the last one is reached. */
function flyLeg(world, waypoints, stopDist) {
  const { state, ship } = world;
  let index = 0;
  let seconds = 0;
  while (seconds < MAX_SECONDS) {
    if (state.won || state.over) return false;
    const point = waypoints[index];
    const dist = Math.hypot(point.x - ship.x, point.y - ship.y);
    const isLast = index === waypoints.length - 1;
    if (dist < (isLast ? stopDist : 90)) {
      index += 1;
      if (index >= waypoints.length) return true;
      continue;
    }
    world.step(STEP, steerTo(ship, point.x, point.y, isLast ? stopDist : 60));
    seconds += STEP;
  }
  return false;
}

/**
 * Fly to `body`, scan it, and harvest for `harvestSeconds`. The ship refuels and repairs at
 * the outpost first when its tank is low or its hull is hurt. Returns true when the whole
 * visit finished.
 */
function visitBody(world, body, harvestSeconds) {
  const { state, ship, survey, system } = world;
  const station = system.station;
  let seconds = 0;
  let scanPressed = false;
  let harvestLeft = harvestSeconds;
  let docking = false;
  let dockLeg = null;
  let waypoints = null;
  while (seconds < MAX_SECONDS) {
    if (state.won || state.over) return false;
    let controls;
    const dist = Math.hypot(body.x - ship.x, body.y - ship.y) - body.radius;
    const speed = Math.hypot(ship.vx, ship.vy);
    // A scan press that found no unsurveyed body in range must not latch: the autopilot
    // retries every step until the ship is closest to the body it came to scan.
    if (survey.scan === null) scanPressed = false;
    if (!docking && (ship.fuel < 60 || ship.hull < 55) && !ship.docked) {
      docking = true;
      dockLeg = null;
      waypoints = null;
    }
    if (docking) {
      if (ship.docked) {
        if (ship.fuel >= 99 && ship.hull >= 99) {
          docking = false;
          dockLeg = null;
          controls = { ...idleControls(), thrust: true };
        } else {
          controls = { ...idleControls(), dock: true };
        }
      } else {
        // The route to the outpost is fixed once per docking run, so its detour waypoint
        // cannot wander while the ship flies toward it.
        if (dockLeg === null) dockLeg = routeWaypoints(ship.x, ship.y, station.x, station.y);
        const point = dockLeg[0];
        const isLast = dockLeg.length === 1;
        if (!isLast && Math.hypot(point.x - ship.x, point.y - ship.y) < 100) {
          dockLeg.shift();
          continue;
        }
        controls = steerTo(ship, point.x, point.y, isLast ? 40 : 60);
        const stationDist = Math.hypot(station.x - ship.x, station.y - ship.y);
        if (stationDist < SHIP.dockRange + station.radius && speed < 90) controls.dock = true;
      }
    } else if (!body.scanned) {
      // Stop beside the body before scanning: a scan started at cruise speed would carry
      // the ship hundreds of units past it while the dish works.
      if (dist <= SHIP.scanRange && speed < 80 && survey.scan === null && !scanPressed) {
        controls = idleControls();
        controls.scanPressed = true;
        scanPressed = true;
      } else if (survey.scan !== null) {
        // Hold position while the scan runs.
        controls = { ...idleControls(), brake: speed > 20 };
      } else {
        if (waypoints === null) waypoints = routeWaypoints(ship.x, ship.y, body.x, body.y);
        const point = waypoints[0];
        const isLast = waypoints.length === 1;
        const pointDist = Math.hypot(point.x - ship.x, point.y - ship.y);
        if (!isLast && pointDist < 100) {
          waypoints.shift();
          continue;
        }
        controls = steerTo(ship, point.x, point.y, isLast ? body.radius + SHIP.scanRange * 0.6 : 60);
      }
    } else if (harvestLeft > 0 && body.remaining > 0) {
      if (dist <= SHIP.harvestRange && speed < 80) {
        controls = { ...idleControls(), harvestHeld: true, brake: speed > 20 };
        harvestLeft -= STEP;
      } else {
        if (waypoints === null) waypoints = routeWaypoints(ship.x, ship.y, body.x, body.y);
        controls = steerTo(ship, body.x, body.y, body.radius + 50);
      }
    } else {
      return true;
    }
    world.step(STEP, controls);
    seconds += STEP;
  }
  return false;
}

/** Fly to a point and stop there (used to frame the ship beside a planet). */
function flyToPoint(world, tx, ty, stopDist) {
  const { state, ship } = world;
  const waypoints = routeWaypoints(ship.x, ship.y, tx, ty);
  return flyLeg(world, waypoints, stopDist);
}

/**
 * Set `world` to the named scene (start, play, scan or end; any other name is start) and
 * return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  const { state, ship, survey, system } = world;
  world.reset();
  if (name !== 'play' && name !== 'scan' && name !== 'end') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) world.step(STEP, idleControls());
    // Frame the shot beside the title panel: Veyra Prime and the ship sit in the open
    // lower-right of the frame instead of hiding behind the panel or the star chart.
    state.camera.x = 108;
    state.camera.y = -505;
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'play') {
    visitBody(world, bodyById(system, 'veyra'), 2);
    visitBody(world, bodyById(system, 'cinder'), 2);
    visitBody(world, bodyById(system, 'kestrel'), 3);
    const kestrel = bodyById(system, 'kestrel');
    flyToPoint(world, kestrel.x - kestrel.radius - 190, kestrel.y - 120, 30);
    // Frame on Kestrel, not on the ship: the ringed giant sits left of centre and its moon
    // Mirelle stays clear of the log panel whatever the ship's exact stop point is.
    state.camera.x = kestrel.x - 170;
    state.camera.y = kestrel.y - 100;
    const over = state.over;
    return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: 0 };
  }
  if (name === 'scan') {
    visitBody(world, bodyById(system, 'veyra'), 0);
    visitBody(world, bodyById(system, 'kestrel'), 0);
    visitBody(world, bodyById(system, 'mirelle'), 0);
    // Frame the discovery: Mirelle sits right of centre, the ship near it, the banner above.
    const mirelle = bodyById(system, 'mirelle');
    state.camera.x = mirelle.x - 300;
    state.camera.y = mirelle.y + 50;
    const over = state.over;
    return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: 0 };
  }
  // end: survey every world, in a route that works its way outward from home.
  const route = ['veyra', 'cinder', 'thalassa', 'kestrel', 'mirelle', 'duskfall', 'pyralis', 'solenne', 'hollow'];
  for (const id of route) {
    const body = bodyById(system, id);
    if (!body || !body.revealed) continue;
    if (!visitBody(world, body, 1)) break;
    if (state.won || state.over) break;
  }
  const over = state.over;
  return { screen: state.won ? SCREEN_WIN : over ? SCREEN_OVER : SCREEN_PLAY, best: 0 };
}
