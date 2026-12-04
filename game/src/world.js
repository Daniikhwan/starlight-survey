// The game's rules and state, with no drawing and no browser in it: the ship, the system, the
// survey, the asteroid belt, solar flares, particles and the win/lose conditions. step()
// advances one fixed step and returns what happened as bit flags, so the caller can react
// (sounds, announcements) without the world knowing about screens. Nothing here allocates
// after createWorld returns, except the small particle pool's recycled entries.
import { FLARE, SHIP, STEP } from './config.js';
import { buildSystem, nearestBody, nearestUnscannedBody } from './system.js';
import { createShip, autopilotControls, damageShip, stepShip, SHIP_DOCKED, SHIP_HIT, SHIP_OUT_OF_FUEL, SHIP_UNDOCKED } from './ship.js';
import { addLog, completeScan, createSurvey, harvestStep, LOG_WARN, sellCargo, startScan, stepScan, surveyPercent } from './scan.js';
import { STAR } from './system.js';

export const EVENT_SCAN_DONE = 1;
export const EVENT_DISCOVERY = 2;
export const EVENT_HIT = 4;
export const EVENT_DOCK = 8;
export const EVENT_WIN = 16;
export const EVENT_OVER = 32;
export const EVENT_FLARE_START = 64;
export const EVENT_FLARE_END = 128;
export const EVENT_OUT_OF_FUEL = 256;
export const EVENT_HARVEST = 512;
export const EVENT_SOLD = 1024;

const MAX_PARTICLES = 240;

function formatClock(seconds) {
  const total = Math.floor(seconds);
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function createWorld(random) {
  const system = buildSystem(random);
  const ship = createShip();
  const survey = createSurvey();
  const state = {
    ship,
    system,
    survey,
    time: 0,
    elapsed: 0,
    flareTimer: FLARE.every,
    flare: 'calm',
    flarePhase: 0,
    navTarget: null,
    banner: null,
    bannerTimer: 0,
    particles: [],
    won: false,
    over: false,
    overReason: '',
    camera: { x: ship.x, y: ship.y },
  };

  function spawnParticles(x, y, count, color, speed) {
    for (let index = 0; index < count; index += 1) {
      if (state.particles.length >= MAX_PARTICLES) state.particles.shift();
      const angle = random() * Math.PI * 2;
      const sp = speed * (0.3 + random() * 0.7);
      state.particles.push({
        x, y,
        vx: Math.cos(angle) * sp,
        vy: Math.sin(angle) * sp,
        life: 0.5 + random() * 0.7,
        age: 0,
        size: 1.5 + random() * 2.5,
        color,
      });
    }
  }

  function showBanner(text, sub) {
    state.banner = { text, sub };
    state.bannerTimer = 3.2;
  }

  function reset() {
    const fresh = buildSystem(random);
    system.bodies = fresh.bodies;
    system.asteroids = fresh.asteroids;
    system.stars = fresh.stars;
    const freshShip = createShip();
    Object.assign(ship, freshShip);
    const freshSurvey = createSurvey();
    Object.assign(survey, freshSurvey);
    survey.log = freshSurvey.log;
    state.time = 0;
    state.elapsed = 0;
    state.flareTimer = FLARE.every;
    state.flare = 'calm';
    state.flarePhase = 0;
    state.navTarget = null;
    state.banner = null;
    state.bannerTimer = 0;
    state.particles.length = 0;
    state.won = false;
    state.over = false;
    state.overReason = '';
    state.camera.x = ship.x;
    state.camera.y = ship.y;
    addLog(survey, 0, 'Expedition launched from Halcyon Outpost. Survey the Meridian Deep Field.', 'info');
    addLog(survey, 0, 'Fuel is limited — dock at the outpost (hold R in range) to refuel and sell cargo.', 'info');
  }

  /**
   * One fixed step. `controls` is { thrust, rotate, brake, dock, scanPressed, harvestHeld,
   * navClick } where navClick is a world point the pilot clicked (or null). The mouse
   * autopilot steers toward navTarget until the pilot takes the stick again.
   */
  function step(dt, controls) {
    let events = 0;
    if (state.won || state.over) return events;
    state.time += dt;
    state.elapsed += dt;

    // Solar flare cycle: calm, then a warning, then the storm itself.
    state.flareTimer -= dt;
    if (state.flare === 'calm' && state.flareTimer <= 0) {
      state.flare = 'warn';
      state.flarePhase = FLARE.warn;
      state.flareTimer = FLARE.warn;
      addLog(survey, state.time, 'WARNING: Solar flare inbound from Aurelion — scans will hold.', LOG_WARN);
      events |= EVENT_FLARE_START;
    } else if (state.flare === 'warn' && state.flareTimer <= 0) {
      state.flare = 'storm';
      state.flarePhase = FLARE.length;
      state.flareTimer = FLARE.length;
    } else if (state.flare === 'storm' && state.flareTimer <= 0) {
      state.flare = 'calm';
      state.flareTimer = FLARE.every;
      addLog(survey, state.time, 'Flare passed. The dish is clear again.', 'info');
      events |= EVENT_FLARE_END;
    }
    const flareActive = state.flare === 'storm';

    // Mouse navigation: a click sets a destination; the autopilot flies there.
    if (controls.navClick) {
      state.navTarget = { x: controls.navClick.x, y: controls.navClick.y };
    }
    let pilot = controls;
    if (state.navTarget && !controls.thrust && controls.rotate === 0 && !controls.brake) {
      const dist = Math.hypot(state.navTarget.x - ship.x, state.navTarget.y - ship.y);
      const speed = Math.hypot(ship.vx, ship.vy);
      if (dist < 30 || (speed < 8 && dist < 60)) {
        state.navTarget = null;
      } else {
        pilot = autopilotControls(ship, state.navTarget.x, state.navTarget.y, 30);
        pilot.scanPressed = controls.scanPressed;
      }
    } else if (controls.thrust || controls.rotate !== 0 || controls.brake) {
      state.navTarget = null;
    }

    // Scan request: E, or a click on a body in range (handled by main via scanPressed).
    // The scan finds the nearest UNSURVEYED body in range, so a press beside a surveyed
    // planet and an unsurveyed moon reaches the moon.
    if (controls.scanPressed && survey.scan === null) {
      const near = nearestUnscannedBody(system, ship.x, ship.y);
      if (near && near.dist <= SHIP.scanRange) {
        if (startScan(survey, ship, near.body)) {
          addLog(survey, state.time, `Scanning ${near.body.name}…`, 'info');
        }
      }
    }

    const shipEvents = stepShip(ship, dt, pilot, system.station);
    if (shipEvents & SHIP_DOCKED) {
      events |= EVENT_DOCK;
      addLog(survey, state.time, 'Docked at Halcyon Outpost — refuelling, repairing, selling cargo.', 'info');
    }
    if (shipEvents & SHIP_UNDOCKED) addLog(survey, state.time, 'Undocked. Fly safe, Surveyor.', 'info');
    if (shipEvents & SHIP_OUT_OF_FUEL) {
      events |= EVENT_OUT_OF_FUEL;
      addLog(survey, state.time, 'FUEL EMPTY — drifting. You need a tow… or a miracle.', LOG_WARN);
    }

    // Selling happens the moment the ship is docked with a hold to sell.
    if (ship.docked && ship.cargoTotal > 0.5) {
      const earned = sellCargo(survey, ship, state.time);
      if (earned > 0) events |= EVENT_SOLD;
    }

    // The scan answers.
    const finished = stepScan(survey, dt, flareActive);
    if (finished) {
      completeScan(survey, system, finished, state.time);
      events |= EVENT_SCAN_DONE;
      if (finished.anomaly) {
        events |= EVENT_DISCOVERY;
        showBanner('DISCOVERY', finished.anomaly);
        spawnParticles(ship.x, ship.y, 26, '#ffd94d', 120);
      }
      if (survey.scannedCount >= system.bodies.length) {
        state.won = true;
        state.banner = null;
        state.bannerTimer = 0;
        events |= EVENT_WIN;
      }
    }

    // Harvesting: hold H near a surveyed body.
    if (controls.harvestHeld) {
      const near = nearestBody(system, ship.x, ship.y);
      if (near && near.dist <= SHIP.harvestRange) {
        const taken = harvestStep(survey, ship, near.body, dt);
        if (taken > 0) {
          events |= EVENT_HARVEST;
          if (random() < dt * 6) spawnParticles(near.body.x, near.body.y, 1, '#7fe7ff', 40);
        }
      }
    }

    // Asteroid belt: drifting rocks, collisions hurt.
    for (const rock of system.asteroids) {
      rock.x += rock.vx * dt;
      rock.y += rock.vy * dt;
      rock.rot += rock.vr * dt;
      if (rock.hitCooldown > 0) rock.hitCooldown -= dt;
      const dx = ship.x - rock.x;
      const dy = ship.y - rock.y;
      const dist = Math.hypot(dx, dy);
      if (dist < rock.r + SHIP.radius && rock.hitCooldown <= 0 && !ship.docked) {
        rock.hitCooldown = 1.2;
        const destroyed = damageShip(ship, 12);
        events |= EVENT_HIT;
        ship.vx += (dx / (dist || 1)) * 160;
        ship.vy += (dy / (dist || 1)) * 160;
        spawnParticles(ship.x, ship.y, 18, '#ff9a6b', 140);
        addLog(survey, state.time, 'Hull strike — asteroid impact! Hull ' + Math.round(ship.hull) + '%.', LOG_WARN);
        if (destroyed) {
          state.over = true;
          state.overReason = 'Hull destroyed in the asteroid belt.';
          events |= EVENT_OVER;
        }
      }
    }

    // The star is hot: flying into it ends the expedition.
    const starDist = Math.hypot(ship.x - STAR.x, ship.y - STAR.y);
    if (starDist < STAR.radius + SHIP.radius && !ship.docked) {
      state.over = true;
      state.overReason = 'The ship flew into Aurelion.';
      events |= EVENT_OVER;
    }

    // Exhaust particles while thrusting.
    if (ship.thrusting && state.particles.length < MAX_PARTICLES) {
      const backX = ship.x - Math.cos(ship.angle) * 18;
      const backY = ship.y - Math.sin(ship.angle) * 18;
      state.particles.push({
        x: backX, y: backY,
        vx: -Math.cos(ship.angle) * 90 + (random() - 0.5) * 30,
        vy: -Math.sin(ship.angle) * 90 + (random() - 0.5) * 30,
        life: 0.45, age: 0, size: 2.5, color: '#ffb347',
      });
    }
    for (let index = state.particles.length - 1; index >= 0; index -= 1) {
      const p = state.particles[index];
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.age >= p.life) state.particles.splice(index, 1);
    }

    if (state.bannerTimer > 0) {
      state.bannerTimer -= dt;
      if (state.bannerTimer <= 0) state.banner = null;
    }

    // The camera eases after the ship so motion reads as drift, not a snap.
    state.camera.x += (ship.x - state.camera.x) * Math.min(1, dt * 4);
    state.camera.y += (ship.y - state.camera.y) * Math.min(1, dt * 4);
    return events;
  }

  reset();
  return { state, system, ship, survey, reset, step, formatClock, surveyPercent: () => surveyPercent(survey, system) };
}
