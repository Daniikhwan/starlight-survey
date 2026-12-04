// The survey ship: Newtonian thrust and drift, fuel, hull, cargo and docking. The ship has no
// idea about screens or sound; step() takes the pilot's controls and returns what happened as
// bit flags, so the world can react without the ship knowing about missions or the log.
import { SHIP, STATION, WORLD_HALF } from './config.js';

export const SHIP_HIT = 1;
export const SHIP_DOCKED = 2;
export const SHIP_UNDOCKED = 4;
export const SHIP_OUT_OF_FUEL = 8;

function clampSpeed(ship) {
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > SHIP.maxSpeed) {
    ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
    ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
  }
}

export function createShip() {
  return {
    x: 760,
    y: -120,
    vx: 0,
    vy: 0,
    angle: -Math.PI / 2,
    fuel: SHIP.fuelMax,
    hull: SHIP.hullMax,
    cargo: {},
    cargoTotal: 0,
    credits: 0,
    docked: false,
    thrusting: false,
    braking: false,
  };
}

/**
 * One fixed step. `controls` is { thrust, rotate (-1, 0, 1), brake, dock } and `station` the
 * outpost. Docking happens when the ship is slow inside the dock ring and the pilot holds
 * dock; thrusting undocks. While docked the ship refuels, repairs and sells its cargo.
 */
export function stepShip(ship, dt, controls, station) {
  let events = 0;
  ship.thrusting = false;
  ship.braking = false;

  if (ship.docked) {
    if (controls.thrust) {
      ship.docked = false;
      events |= SHIP_UNDOCKED;
    } else {
      if (ship.fuel < SHIP.fuelMax) ship.fuel = Math.min(SHIP.fuelMax, ship.fuel + STATION.refuelRate * dt);
      if (ship.hull < SHIP.hullMax) ship.hull = Math.min(SHIP.hullMax, ship.hull + STATION.repairRate * dt);
      // Cargo is sold by the world (it values the hold and logs the sale); the ship only holds it.
      return events;
    }
  }

  ship.angle += controls.rotate * SHIP.turnSpeed * dt;

  const distToStation = Math.hypot(station.x - ship.x, station.y - ship.y);
  const speed = Math.hypot(ship.vx, ship.vy);
  if (controls.dock && distToStation < SHIP.dockRange + station.radius && speed < 90) {
    ship.docked = true;
    ship.vx = 0;
    ship.vy = 0;
    return events | SHIP_DOCKED;
  }

  if (controls.thrust && ship.fuel > 0) {
    ship.fuel = Math.max(0, ship.fuel - SHIP.thrustBurn * dt);
    ship.vx += Math.cos(ship.angle) * SHIP.thrustAccel * dt;
    ship.vy += Math.sin(ship.angle) * SHIP.thrustAccel * dt;
    ship.thrusting = true;
    if (ship.fuel === 0) events |= SHIP_OUT_OF_FUEL;
  }
  if (controls.brake && ship.fuel > 0) {
    ship.fuel = Math.max(0, ship.fuel - SHIP.brakeBurn * dt);
    const sp = Math.hypot(ship.vx, ship.vy);
    if (sp > 1) {
      const slow = Math.min(sp, SHIP.brakeAccel * dt);
      ship.vx -= (ship.vx / sp) * slow;
      ship.vy -= (ship.vy / sp) * slow;
    }
    ship.braking = true;
  }

  clampSpeed(ship);
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  // The system has an edge: the nav computer turns the ship back rather than letting it drift out.
  if (ship.x < -WORLD_HALF || ship.x > WORLD_HALF) ship.vx *= -0.4;
  if (ship.y < -WORLD_HALF || ship.y > WORLD_HALF) ship.vy *= -0.4;
  ship.x = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, ship.x));
  ship.y = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, ship.y));
  return events;
}

/** Hull damage from a collision; returns true when the ship is destroyed. */
export function damageShip(ship, amount) {
  ship.hull = Math.max(0, ship.hull - amount);
  return ship.hull === 0;
}

/**
 * Velocity-aware autopilot controls to fly the ship to (tx, ty) and stop `stopDist` short of
 * it: the desired speed shrinks as the target nears, the ship brakes while it turns around
 * instead of coasting the wrong way at full speed, and it only thrusts when the burn points
 * roughly where the ship needs to accelerate. A player clicking the map and the screenshot
 * autopilot both fly through this, so a course never ends in a wild overshoot.
 */
export function autopilotControls(ship, tx, ty, stopDist, cruiseSpeed = 320) {
  const dx = tx - ship.x;
  const dy = ty - ship.y;
  const dist = Math.hypot(dx, dy);
  const desiredSpeed = dist <= stopDist ? 0 : Math.min(cruiseSpeed, Math.max(60, (dist - stopDist) * 1.1));
  const desVx = dist > 0.01 ? (dx / dist) * desiredSpeed : 0;
  const desVy = dist > 0.01 ? (dy / dist) * desiredSpeed : 0;
  const errX = desVx - ship.vx;
  const errY = desVy - ship.vy;
  const err = Math.hypot(errX, errY);
  const want = Math.atan2(errY, errX);
  let diff = want - ship.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const rotate = diff > 0.1 ? 1 : diff < -0.1 ? -1 : 0;
  const speed = Math.hypot(ship.vx, ship.vy);
  const brake = (speed > desiredSpeed + 50 && err > 40) || (err > 40 && Math.abs(diff) > 2.2);
  const thrust = err > 20 && Math.abs(diff) < 0.6 && !brake;
  return { thrust, rotate, brake: brake && !thrust, dock: false, scanPressed: false, harvestHeld: false, navClick: null };
}

/** Add harvested units of a resource to the hold; returns how many actually fit. */
export function stowCargo(ship, resource, amount) {
  const room = SHIP.cargoMax - ship.cargoTotal;
  const taken = Math.min(room, amount);
  if (taken <= 0) return 0;
  ship.cargo[resource] = (ship.cargo[resource] ?? 0) + taken;
  ship.cargoTotal += taken;
  return taken;
}
