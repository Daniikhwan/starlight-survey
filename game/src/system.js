// The Meridian Deep Field itself: the star, its bodies, the station, the asteroid belt and the
// background starfield. All positions come from config.js (hand-placed so the map reads at a
// glance); only the belt rocks and the far stars are seeded, so seed 1 always builds the
// same system. Nothing here draws or steps — it only builds the state the world steps.
import { BELT, BODIES, STATION, WORLD_HALF } from './config.js';
import { range } from './random.js';

/** The star Aurelion, at the centre of the world. */
export const STAR = { x: 0, y: 0, radius: 210, name: 'Aurelion' };

export function buildSystem(random) {
  const bodies = BODIES.map((def) => ({
    ...def,
    scanned: false,
    harvested: 0,
    remaining: def.amount,
    revealed: !def.hidden,
  }));
  const station = { ...STATION };
  const asteroids = [];
  for (let index = 0; index < BELT.count; index += 1) {
    const angle = random() * Math.PI * 2;
    const dist = range(random, BELT.inner, BELT.outer);
    const speed = range(random, 4, 12) * (random() < 0.5 ? 1 : -1);
    asteroids.push({
      x: Math.cos(angle) * dist,
      y: Math.sin(angle) * dist,
      vx: -Math.sin(angle) * speed,
      vy: Math.cos(angle) * speed,
      r: range(random, BELT.minR, BELT.maxR),
      rot: random() * Math.PI * 2,
      vr: range(random, -0.4, 0.4),
      hitCooldown: 0,
    });
  }
  const stars = [];
  for (let index = 0; index < 260; index += 1) {
    stars.push({
      x: range(random, -WORLD_HALF, WORLD_HALF),
      y: range(random, -WORLD_HALF, WORLD_HALF),
      size: range(random, 0.6, 2.2),
      twinkle: range(random, 0, Math.PI * 2),
      layer: random() < 0.5 ? 0.35 : 0.7,
    });
  }
  return { bodies, station, asteroids, stars };
}

/** The body with this id, or undefined. */
export function bodyById(system, id) {
  return system.bodies.find((body) => body.id === id);
}

/** Bodies the player can see and reach right now (hidden ones stay out until revealed). */
export function visibleBodies(system) {
  return system.bodies.filter((body) => body.revealed);
}

/** The nearest visible body to (x, y), with its distance, or null when there is none. */
export function nearestBody(system, x, y) {
  let best = null;
  let bestDist = Infinity;
  for (const body of visibleBodies(system)) {
    const dist = Math.hypot(body.x - x, body.y - y) - body.radius;
    if (dist < bestDist) {
      bestDist = dist;
      best = body;
    }
  }
  return best === null ? null : { body: best, dist: bestDist };
}

/**
 * The nearest UNSCANNED visible body to (x, y), with its distance, or null when there is
 * none: a scan press near a surveyed planet and an unsurveyed moon must find the moon,
 * not try the planet again.
 */
export function nearestUnscannedBody(system, x, y) {
  let best = null;
  let bestDist = Infinity;
  for (const body of visibleBodies(system)) {
    if (body.scanned) continue;
    const dist = Math.hypot(body.x - x, body.y - y) - body.radius;
    if (dist < bestDist) {
      bestDist = dist;
      best = body;
    }
  }
  return best === null ? null : { body: best, dist: bestDist };
}

/** How many scannable bodies exist once every hidden one is revealed. */
export function totalBodies(system) {
  return system.bodies.length;
}
