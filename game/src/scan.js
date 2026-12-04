// Scanning, harvesting and the discovery log: the survey itself. A scan takes time and then
// answers — it reveals a body's resource, its anomaly, and sometimes a hidden body. Harvesting
// lifts resource into the hold. Every finding goes into the log the HUD shows, and the mission
// chain advances as the survey grows. Nothing here draws; it only changes the world's state.
import { RESOURCES, SCAN, SHIP } from './config.js';
import { bodyById, totalBodies } from './system.js';
import { stowCargo } from './ship.js';

export const LOG_SCAN = 'scan';
export const LOG_DISCOVERY = 'discovery';
export const LOG_WARN = 'warn';
export const LOG_INFO = 'info';

const MAX_LOG = 8;

export function createSurvey() {
  return {
    scannedCount: 0,
    log: [],
    scan: null,
    harvestTarget: null,
    missionStage: 0,
    discoveries: [],
    creditsEarned: 0,
    unitsHarvested: 0,
    soldOnce: false,
  };
}

/** Append a line to the discovery log (newest first, capped). */
export function addLog(survey, time, text, kind = LOG_INFO) {
  survey.log.unshift({ time, text, kind });
  if (survey.log.length > MAX_LOG) survey.log.length = MAX_LOG;
}

/** Recompute which mission stage the survey is on, from what has been scanned. */
export function updateMission(survey, system) {
  const scanned = survey.scannedCount;
  const mirelle = bodyById(system, 'mirelle');
  const hollow = bodyById(system, 'hollow');
  let stage = 0;
  if (bodyById(system, 'veyra').scanned) stage = 1;
  if (scanned >= 4) stage = 2;
  if (mirelle && mirelle.scanned) stage = 3;
  if (hollow && hollow.scanned) stage = 4;
  if (scanned >= totalBodies(system)) stage = 5;
  survey.missionStage = stage;
  return stage;
}

/** Start scanning `body` when the ship is in range; returns true when a scan began. */
export function startScan(survey, ship, body) {
  if (survey.scan !== null || body.scanned) return false;
  const dist = Math.hypot(body.x - ship.x, body.y - ship.y) - body.radius;
  if (dist > SHIP.scanRange) return false;
  survey.scan = { body, progress: 0 };
  return true;
}

/**
 * Advance an active scan. Returns the finished body when the scan completes, else null.
 * A solar flare pauses the scan — the dish cannot hold a lock through the storm.
 */
export function stepScan(survey, dt, flareActive) {
  if (survey.scan === null) return null;
  if (flareActive) return null;
  survey.scan.progress += dt / SCAN.seconds;
  if (survey.scan.progress < 1) return null;
  const body = survey.scan.body;
  survey.scan = null;
  return body;
}

/** Apply a completed scan: mark the body, log the finding, reveal what it hides. */
export function completeScan(survey, system, body, time) {
  body.scanned = true;
  survey.scannedCount += 1;
  const resource = RESOURCES[body.resource];
  addLog(survey, time, `${body.name} surveyed — ${resource.name} detected (${body.remaining} units).`, LOG_SCAN);
  if (body.anomaly) {
    addLog(survey, time, `DISCOVERY: ${body.anomaly}`, LOG_DISCOVERY);
    survey.discoveries.push(body.name);
  }
  if (body.reveals) {
    const hidden = bodyById(system, body.reveals);
    if (hidden && !hidden.revealed) {
      hidden.revealed = true;
      addLog(survey, time, `New contact on the chart: ${hidden.name} — a signal in the dark.`, LOG_DISCOVERY);
    }
  }
  updateMission(survey, system);
  return body;
}

/**
 * Harvest from `body` while the pilot holds the harvest key in range. Returns units taken
 * this step (0 when out of range, un-scanned, empty or the hold is full).
 */
export function harvestStep(survey, ship, body, dt) {
  if (!body || !body.scanned || body.remaining <= 0) return 0;
  const dist = Math.hypot(body.x - ship.x, body.y - ship.y) - body.radius;
  if (dist > SHIP.harvestRange) return 0;
  const want = SCAN.harvestRate * dt;
  const taken = stowCargo(ship, body.resource, want);
  if (taken > 0) {
    body.remaining -= taken;
    body.harvested += taken;
    survey.unitsHarvested += taken;
  }
  return taken;
}

/** Sell everything in the hold at the outpost; returns the credits earned. */
export function sellCargo(survey, ship, time) {
  let earned = 0;
  let units = 0;
  for (const [resource, amount] of Object.entries(ship.cargo)) {
    earned += Math.floor(amount) * RESOURCES[resource].value;
    units += Math.floor(amount);
  }
  if (earned > 0) {
    ship.credits += earned;
    survey.creditsEarned += earned;
    addLog(survey, time, `Cargo sold at Halcyon Outpost: ${units} units for ${earned} credits.`, LOG_INFO);
  }
  ship.cargo = {};
  ship.cargoTotal = 0;
  return earned;
}

/** The survey percentage, 0..100. */
export function surveyPercent(survey, system) {
  return Math.round((survey.scannedCount / totalBodies(system)) * 100);
}
