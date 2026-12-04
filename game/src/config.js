// Every tuning number, colour and world definition in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window. The world itself is a
// 6400x6400 star system centred on the star Aurelion, and the camera follows the ship.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Half the world, in world units: the system spans -3200..3200 on both axes. */
export const WORLD_HALF = 3200;

export const SHIP = {
  radius: 14,
  turnSpeed: 3.4,
  thrustAccel: 300,
  brakeAccel: 420,
  maxSpeed: 460,
  fuelMax: 100,
  thrustBurn: 5.5,
  brakeBurn: 3,
  hullMax: 100,
  cargoMax: 60,
  scanRange: 240,
  harvestRange: 110,
  dockRange: 150,
};

export const SCAN = { seconds: 2.5, harvestRate: 5 };

export const FLARE = { every: 80, warn: 6, length: 9 };

/** Credits paid per harvested unit when the cargo is sold at Halcyon Outpost. */
export const RESOURCES = {
  water: { name: 'Water Ice', unit: 'H2O', value: 3, color: '#7fd4ff' },
  titanium: { name: 'Titanium Ore', unit: 'Ti', value: 6, color: '#c8ccd4' },
  biogel: { name: 'Bio-Gel', unit: 'BIO', value: 8, color: '#7dff9a' },
  helium: { name: 'Helium-3', unit: 'He3', value: 10, color: '#ffe27a' },
  xeno: { name: 'Xenocrystal', unit: 'Xe', value: 25, color: '#e08cff' },
  deuterium: { name: 'Deuterium', unit: 'D2', value: 9, color: '#8fd0ff' },
  ferric: { name: 'Ferric Dust', unit: 'Fe', value: 5, color: '#ff9a6b' },
  auric: { name: 'Auric Veins', unit: 'Au', value: 14, color: '#ffd94d' },
  voidsignal: { name: 'Void Signal', unit: '???', value: 40, color: '#ff7ad9' },
};

/**
 * The bodies of the Meridian Deep Field. Positions are hand-placed around the star so the
 * map reads at a glance; the seed only jitters the asteroid belt and the starfield.
 * `anomaly` is the discovery text a scan of this body reveals; `reveals` names a hidden body
 * the scan uncovers. `amount` is how many harvestable units the body holds.
 */
export const BODIES = [
  { id: 'veyra', name: 'Veyra Prime', kind: 'planet', x: 620, y: -180, radius: 64, color: '#3fae8c', color2: '#1d6f5c', resource: 'water', amount: 40, atmosphere: '#7fe7c8', anomaly: 'Ancient riverbeds under the ice caps — this world once ran with water.', },
  { id: 'cinder', name: 'Cinder', kind: 'planet', x: -760, y: -560, radius: 46, color: '#e2543e', color2: '#7a1f12', resource: 'titanium', amount: 34, atmosphere: '#ff8a5c', anomaly: 'Lava tubes glow beneath the crust; the ore here is almost pure.', },
  { id: 'thalassa', name: 'Thalassa', kind: 'planet', x: -1240, y: 420, radius: 58, color: '#2f7fd0', color2: '#123f6e', resource: 'biogel', amount: 30, atmosphere: '#7fc4ff', anomaly: 'Bioluminescent tides — something alive glows in the deep ocean.', },
  { id: 'kestrel', name: 'Kestrel', kind: 'planet', x: 1480, y: 760, radius: 108, color: '#d8a35a', color2: '#8a5a28', resource: 'helium', amount: 50, atmosphere: '#ffe9b0', ring: true, anomaly: 'Storm bands hide pockets of Helium-3 dense enough to scoop.', },
  { id: 'mirelle', name: 'Mirelle', kind: 'moon', x: 1720, y: 560, radius: 30, color: '#b98cff', color2: '#5e2f9e', resource: 'xeno', amount: 24, atmosphere: '#d9b8ff', anomaly: 'XENOCRYSTAL SPIRE — a crystal tower hums a signal toward the dark.', reveals: 'hollow', },
  { id: 'duskfall', name: 'Duskfall', kind: 'planet', x: -1980, y: -980, radius: 52, color: '#a8c8e8', color2: '#4a6a8a', resource: 'deuterium', amount: 36, atmosphere: '#d8ecff', anomaly: 'Frozen methane seas; deuterium locked in the ice, easy to lift.', },
  { id: 'pyralis', name: 'Pyralis', kind: 'planet', x: 2230, y: -1180, radius: 48, color: '#ff7a3c', color2: '#8a2f10', resource: 'ferric', amount: 38, atmosphere: '#ffb08a', anomaly: 'Iron-rich ash falls like snow. The whole surface is a mine.', },
  { id: 'solenne', name: 'Solenne', kind: 'planet', x: 2620, y: 1180, radius: 56, color: '#d8b878', color2: '#8a6a34', resource: 'auric', amount: 28, atmosphere: '#ffe9b8', anomaly: 'Gold veins trace the dunes in perfect geometric lines. Not natural.', },
  { id: 'hollow', name: 'The Hollow', kind: 'derelict', x: -2820, y: 1560, radius: 40, color: '#8a93a3', color2: '#3a3f4a', resource: 'voidsignal', amount: 12, atmosphere: '#ff7ad9', hidden: true, anomaly: 'A derelict survey ship, dead a century — its beacon still answers your scan.', },
];

export const STATION = {
  id: 'halcyon', name: 'Halcyon Outpost', x: 800, y: -330, radius: 34,
  refuelRate: 30, repairRate: 12,
};

/** The asteroid belt: a ring between Thalassa and Kestrel, seeded by the run's random. */
export const BELT = { inner: 1380, outer: 1560, count: 42, minR: 10, maxR: 26 };

export const MISSIONS = [
  { id: 'm1', text: 'Survey Veyra Prime — scan your home world (E near a planet)' },
  { id: 'm2', text: 'Survey 4 worlds to map the inner system' },
  { id: 'm3', text: 'Scan Mirelle, moon of Kestrel — something hums there' },
  { id: 'm4', text: 'Investigate the signal source The Hollow revealed' },
  { id: 'm5', text: 'Complete the survey — scan every world in the Meridian Deep Field' },
];

export const PALETTE = {
  backdrop: '#04060f',
  space: '#070d1d',
  star: '#ffb347',
  starCore: '#fff3c8',
  hud: '#7fe7ff',
  hudDim: '#5a7a8a',
  fuel: '#ffc857',
  hull: '#6fe08c',
  danger: '#ff5c5c',
  panel: 'rgba(8, 16, 32, 0.82)',
  panelBorder: 'rgba(127, 231, 255, 0.35)',
  text: '#eef6ff',
  muted: '#93a8bd',
  logDiscovery: '#ffd94d',
  logScan: '#7fe7ff',
  logWarn: '#ff9a6b',
  ship: '#e8f4ff',
  shipAccent: '#ff8a5c',
  nav: '#7dff9a',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best survey score is kept between visits (this browser only). */
export const BEST_KEY = 'starlight-survey.best';
