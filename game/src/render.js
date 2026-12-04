// Drawing only: the world's state and the current screen in, pixels out. The camera follows
// the ship through the 6400-unit system at a fixed zoom; the HUD, the discovery log, the
// minimap and the panels are drawn in the 1280x720 logical screen on top. Flat canvas shapes,
// gradients and text only — no image assets. Every decorative wobble comes from a hash of its
// index, never Math.random, so the same state always paints the same frame.
import { FIELD, FONT, MISSIONS, PALETTE, RESOURCES, SHIP } from './config.js';
import { STAR, visibleBodies } from './system.js';
import { LOG_DISCOVERY, LOG_SCAN, LOG_WARN, surveyPercent } from './scan.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_WIN = 'win';

const ZOOM = 0.8;
const MAP = { x: 16, y: 556, w: 224, h: 148 };
const LOG = { x: 1000, y: 58, w: 264, h: 330 };

/** A deterministic 0..1 hash of an integer, for decoration that must not flicker. */
function hash(n) {
  let h = (n * 2654435761) | 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return ((h >>> 0) % 10000) / 10000;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, fit: 1, ox: 0, oy: 0 };
  const fonts = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.fit = Math.min(width / FIELD.width, height / FIELD.height);
    view.scale = view.fit * ZOOM;
    view.ox = (width - FIELD.width * view.fit) / 2;
    view.oy = (height - FIELD.height * view.fit) / 2;
  }

  function font(size, weight = 400) {
    const key = `${weight}:${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight} ${size}px ${FONT}`);
    return fonts.get(key);
  }

  function text(value, x, y, size, color, align = 'left', weight = 400) {
    context.font = font(size, weight);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  /** Convert a client (mouse) point to world coordinates with the current camera. */
  function toWorld(clientX, clientY, camera) {
    const rect = canvas.getBoundingClientRect();
    const px = (clientX - rect.left) * (canvas.width / rect.width);
    const py = (clientY - rect.top) * (canvas.height / rect.height);
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    return {
      x: camera.x + (px - cx) / view.scale,
      y: camera.y + (py - cy) / view.scale,
    };
  }

  function bar(x, y, w, h, frac, color, bg = 'rgba(255,255,255,0.14)') {
    context.fillStyle = bg;
    context.fillRect(x, y, w, h);
    context.fillStyle = color;
    context.fillRect(x, y, Math.max(0, Math.min(1, frac)) * w, h);
  }

  function drawStarfield(state, camera) {
    const t = state.elapsed;
    for (const star of state.system.stars) {
      const sx = (star.x - camera.x) * star.layer + camera.x;
      const sy = (star.y - camera.y) * star.layer + camera.y;
      const tw = 0.55 + 0.45 * Math.sin(t * 1.7 + star.twinkle);
      context.globalAlpha = tw;
      context.fillStyle = '#dfeaff';
      context.fillRect(sx - star.size / 2, sy - star.size / 2, star.size, star.size);
    }
    context.globalAlpha = 1;
    // Two faint nebulae, fixed in the world so they never jump.
    nebula(-1500, -1400, 900, 'rgba(80, 60, 160, 0.20)');
    nebula(1900, 1500, 1000, 'rgba(20, 110, 130, 0.18)');
    nebula(400, 2100, 700, 'rgba(150, 50, 90, 0.14)');
  }

  function nebula(x, y, r, color) {
    const grad = context.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    context.fillStyle = grad;
    context.beginPath();
    context.arc(x, y, r, 0, Math.PI * 2);
    context.fill();
  }

  function drawStar(state) {
    const pulse = 1 + 0.03 * Math.sin(state.elapsed * 0.8);
    const r = STAR.radius * pulse;
    const glow = context.createRadialGradient(STAR.x, STAR.y, r * 0.4, STAR.x, STAR.y, r * 2.1);
    glow.addColorStop(0, 'rgba(255, 179, 71, 0.5)');
    glow.addColorStop(0.35, 'rgba(255, 140, 60, 0.14)');
    glow.addColorStop(1, 'rgba(255, 140, 60, 0)');
    context.fillStyle = glow;
    context.beginPath();
    context.arc(STAR.x, STAR.y, r * 2.1, 0, Math.PI * 2);
    context.fill();
    const body = context.createRadialGradient(STAR.x - r * 0.3, STAR.y - r * 0.3, r * 0.1, STAR.x, STAR.y, r);
    body.addColorStop(0, PALETTE.starCore);
    body.addColorStop(0.6, PALETTE.star);
    body.addColorStop(1, '#e2601e');
    context.fillStyle = body;
    context.beginPath();
    context.arc(STAR.x, STAR.y, r, 0, Math.PI * 2);
    context.fill();
    text('AURELION', STAR.x, STAR.y + r + 26, 15, PALETTE.muted, 'center', 600);
  }

  function drawBody(state, body) {
    const r = body.radius;
    const grad = context.createRadialGradient(body.x - r * 0.35, body.y - r * 0.4, r * 0.1, body.x, body.y, r);
    grad.addColorStop(0, body.color);
    grad.addColorStop(1, body.color2);
    context.fillStyle = grad;
    context.beginPath();
    context.arc(body.x, body.y, r, 0, Math.PI * 2);
    context.fill();
    // Surface marks: bands for the ringed giant, craters for the rocky worlds.
    context.save();
    context.beginPath();
    context.arc(body.x, body.y, r, 0, Math.PI * 2);
    context.clip();
    if (body.ring) {
      for (let band = 0; band < 5; band += 1) {
        context.fillStyle = `rgba(255, 233, 176, ${0.10 + band * 0.03})`;
        context.fillRect(body.x - r, body.y - r * 0.55 + band * r * 0.28, r * 2, r * 0.14);
      }
    } else {
      for (let index = 0; index < 7; index += 1) {
        const hx = hash(index * 7 + body.name.length);
        const hy = hash(index * 13 + body.name.length * 3);
        context.fillStyle = 'rgba(0, 0, 0, 0.18)';
        context.beginPath();
        context.arc(body.x - r + hx * r * 2, body.y - r + hy * r * 2, r * (0.08 + hx * 0.12), 0, Math.PI * 2);
        context.fill();
      }
    }
    // Night side shading.
    const shade = context.createLinearGradient(body.x - r, body.y - r, body.x + r, body.y + r);
    shade.addColorStop(0, 'rgba(255,255,255,0.10)');
    shade.addColorStop(0.5, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(0,0,0,0.42)');
    context.fillStyle = shade;
    context.fillRect(body.x - r, body.y - r, r * 2, r * 2);
    context.restore();
    // Atmosphere rim.
    context.strokeStyle = body.atmosphere;
    context.globalAlpha = 0.55;
    context.lineWidth = 3;
    context.beginPath();
    context.arc(body.x, body.y, r + 2, 0, Math.PI * 2);
    context.stroke();
    context.globalAlpha = 1;
    // Rings for Kestrel.
    if (body.ring) {
      context.save();
      context.translate(body.x, body.y);
      context.rotate(-0.32);
      context.strokeStyle = 'rgba(255, 233, 176, 0.75)';
      context.lineWidth = 10;
      context.beginPath();
      context.ellipse(0, 0, r * 1.75, r * 0.42, 0, 0, Math.PI * 2);
      context.stroke();
      context.strokeStyle = 'rgba(216, 163, 90, 0.6)';
      context.lineWidth = 5;
      context.beginPath();
      context.ellipse(0, 0, r * 1.45, r * 0.34, 0, 0, Math.PI * 2);
      context.stroke();
      context.restore();
    }
    // Unscanned bodies get a "?" beacon so the player knows there is something to find.
    const labelY = body.y - r - 14;
    text(body.name.toUpperCase(), body.x, labelY, 16, PALETTE.text, 'center', 700);
    if (!body.scanned) {
      text('?  UNSURVEYED', body.x, labelY + 18, 12, PALETTE.hud, 'center', 600);
    } else {
      const res = RESOURCES[body.resource];
      text(`${res.name} · ${Math.floor(body.remaining)} left`, body.x, labelY + 18, 12, res.color, 'center', 600);
    }
    if (body.kind === 'derelict') {
      context.strokeStyle = '#ff7ad9';
      context.setLineDash([6, 6]);
      context.lineWidth = 2;
      context.beginPath();
      context.arc(body.x, body.y, r + 16, 0, Math.PI * 2);
      context.stroke();
      context.setLineDash([]);
    }
  }

  function drawStation(state, station) {
    const t = state.elapsed;
    context.save();
    context.translate(station.x, station.y);
    context.rotate(t * 0.25);
    context.strokeStyle = '#9fd8e8';
    context.lineWidth = 5;
    context.beginPath();
    context.arc(0, 0, station.radius, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = '#2a4a5a';
    for (let arm = 0; arm < 4; arm += 1) {
      context.rotate(Math.PI / 2);
      context.fillRect(-4, -station.radius, 8, station.radius * 2);
    }
    context.restore();
    context.fillStyle = '#c8e8f2';
    context.beginPath();
    context.arc(station.x, station.y, 12, 0, Math.PI * 2);
    context.fill();
    text('HALCYON OUTPOST', station.x, station.y - station.radius - 14, 15, PALETTE.text, 'center', 700);
    text('dock · refuel · sell', station.x, station.y - station.radius + 4, 12, PALETTE.muted, 'center', 600);
    // Dock ring.
    context.strokeStyle = 'rgba(127, 255, 154, 0.5)';
    context.setLineDash([8, 8]);
    context.lineWidth = 2;
    context.beginPath();
    context.arc(station.x, station.y, SHIP.dockRange + station.radius, 0, Math.PI * 2);
    context.stroke();
    context.setLineDash([]);
  }

  function drawAsteroids(state) {
    for (let index = 0; index < state.system.asteroids.length; index += 1) {
      const rock = state.system.asteroids[index];
      context.save();
      context.translate(rock.x, rock.y);
      context.rotate(rock.rot);
      context.fillStyle = '#6a6f7a';
      context.beginPath();
      for (let v = 0; v < 7; v += 1) {
        const ang = (v / 7) * Math.PI * 2;
        const rr = rock.r * (0.75 + hash(index * 31 + v * 7) * 0.45);
        if (v === 0) context.moveTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
        else context.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
      }
      context.closePath();
      context.fill();
      context.fillStyle = 'rgba(0,0,0,0.25)';
      context.beginPath();
      context.arc(-rock.r * 0.2, -rock.r * 0.2, rock.r * 0.35, 0, Math.PI * 2);
      context.fill();
      context.restore();
    }
  }

  function drawShip(state) {
    const ship = state.ship;
    context.save();
    context.translate(ship.x, ship.y);
    context.rotate(ship.angle);
    // Engine flame: bright when thrusting, a flicker from the clock so it reads as fire.
    if (ship.thrusting) {
      const flick = 0.75 + 0.25 * Math.sin(state.elapsed * 42);
      const flame = context.createLinearGradient(-14, 0, -14 - 34 * flick, 0);
      flame.addColorStop(0, 'rgba(255, 220, 130, 0.95)');
      flame.addColorStop(0.5, 'rgba(255, 138, 92, 0.8)');
      flame.addColorStop(1, 'rgba(255, 138, 92, 0)');
      context.fillStyle = flame;
      context.beginPath();
      context.moveTo(-13, -6);
      context.lineTo(-14 - 34 * flick, 0);
      context.lineTo(-13, 6);
      context.closePath();
      context.fill();
    }
    // The hull: a swept dart with twin pods — one silhouette, readable at any zoom.
    context.fillStyle = PALETTE.ship;
    context.beginPath();
    context.moveTo(20, 0);
    context.lineTo(-6, -7);
    context.lineTo(-14, -16);
    context.lineTo(-10, -5);
    context.lineTo(-14, 0);
    context.lineTo(-10, 5);
    context.lineTo(-14, 16);
    context.lineTo(-6, 7);
    context.closePath();
    context.fill();
    context.fillStyle = PALETTE.shipAccent;
    context.beginPath();
    context.moveTo(20, 0);
    context.lineTo(2, -4);
    context.lineTo(2, 4);
    context.closePath();
    context.fill();
    context.fillStyle = '#12263a';
    context.beginPath();
    context.arc(8, 0, 4, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.hud;
    context.beginPath();
    context.arc(8, 0, 2, 0, Math.PI * 2);
    context.fill();
    context.restore();
    // Scan lock: a sweeping ring around the body being scanned.
    const scan = state.survey.scan;
    if (scan) {
      const target = scan.body;
      const sweep = state.elapsed * 2.4;
      context.strokeStyle = PALETTE.hud;
      context.lineWidth = 3;
      context.beginPath();
      context.arc(target.x, target.y, target.radius + 26, sweep, sweep + Math.PI * 1.4);
      context.stroke();
      context.strokeStyle = 'rgba(127, 231, 255, 0.35)';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(target.x, target.y, target.radius + 26, 0, Math.PI * 2);
      context.stroke();
      bar(ship.x - 40, ship.y - 34, 80, 7, scan.progress, PALETTE.hud);
      text('SCANNING…', ship.x, ship.y - 40, 13, PALETTE.hud, 'center', 700);
    }
  }

  function drawParticles(state) {
    for (const p of state.particles) {
      context.globalAlpha = Math.max(0, 1 - p.age / p.life);
      context.fillStyle = p.color;
      context.beginPath();
      context.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawNavTarget(state) {
    const target = state.navTarget;
    if (!target) return;
    context.strokeStyle = PALETTE.nav;
    context.lineWidth = 2;
    context.beginPath();
    context.arc(target.x, target.y, 12, 0, Math.PI * 2);
    context.stroke();
    context.beginPath();
    context.moveTo(target.x - 18, target.y);
    context.lineTo(target.x + 18, target.y);
    context.moveTo(target.x, target.y - 18);
    context.lineTo(target.x, target.y + 18);
    context.stroke();
    context.setLineDash([4, 8]);
    context.beginPath();
    context.moveTo(state.ship.x, state.ship.y);
    context.lineTo(target.x, target.y);
    context.stroke();
    context.setLineDash([]);
  }

  function drawWorld(state) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    context.setTransform(view.scale, 0, 0, view.scale, cx - state.camera.x * view.scale, cy - state.camera.y * view.scale);
    drawStarfield(state, state.camera);
    drawStar(state);
    for (const body of visibleBodies(state.system)) drawBody(state, body);
    drawStation(state, state.system.station);
    drawAsteroids(state);
    drawNavTarget(state);
    drawParticles(state);
    drawShip(state);
    // Solar flare wash over the whole scene.
    if (state.flare !== 'calm') {
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.fillStyle = state.flare === 'warn' ? 'rgba(255, 179, 71, 0.08)' : 'rgba(255, 120, 60, 0.14)';
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
  }

  function drawHud(state) {
    const ship = state.ship;
    const survey = state.survey;
    context.setTransform(view.fit, 0, 0, view.fit, view.ox, view.oy);
    // Top bar.
    context.fillStyle = 'rgba(4, 8, 18, 0.78)';
    context.fillRect(0, 0, FIELD.width, 48);
    context.fillStyle = PALETTE.panelBorder;
    context.fillRect(0, 48, FIELD.width, 1);
    text('FUEL', 16, 20, 14, PALETTE.muted, 'left', 700);
    bar(16, 26, 150, 12, ship.fuel / SHIP.fuelMax, ship.fuel < 25 ? PALETTE.danger : PALETTE.fuel);
    text(`${Math.floor(ship.fuel)}`, 172, 38, 20, ship.fuel < 25 ? PALETTE.danger : PALETTE.text, 'left', 700);
    text('HULL', 230, 20, 14, PALETTE.muted, 'left', 700);
    bar(230, 26, 150, 12, ship.hull / SHIP.hullMax, ship.hull < 30 ? PALETTE.danger : PALETTE.hull);
    text(`${Math.floor(ship.hull)}%`, 386, 38, 20, ship.hull < 30 ? PALETTE.danger : PALETTE.text, 'left', 700);
    const percent = surveyPercent(survey, state.system);
    text('SURVEY', 500, 20, 14, PALETTE.muted, 'left', 700);
    bar(500, 26, 150, 12, percent / 100, PALETTE.hud);
    text(`${percent}%  (${survey.scannedCount}/${state.system.bodies.length})`, 656, 38, 20, PALETTE.text, 'left', 700);
    text(`CARGO ${Math.floor(ship.cargoTotal)}/${SHIP.cargoMax}`, 900, 20, 14, PALETTE.muted, 'left', 700);
    const cargoText = Object.entries(ship.cargo).map(([key, amount]) => `${RESOURCES[key].unit} ${Math.floor(amount)}`).join('  ') || 'empty';
    text(cargoText, 900, 38, 16, PALETTE.text, 'left', 600);
    text('CREDITS', 1100, 20, 14, PALETTE.muted, 'left', 700);
    text(`${ship.credits} cr`, 1100, 38, 20, '#ffd94d', 'left', 700);
    text(`T+${formatClockShort(state.time)}`, 1230, 38, 18, PALETTE.muted, 'right', 600);
    // Objective line under the bar.
    const stage = Math.min(survey.missionStage, MISSIONS.length - 1);
    text(`OBJECTIVE: ${MISSIONS[stage].text}`, 16, 74, 16, '#cfe9ff', 'left', 600);
    if (state.flare !== 'calm') {
      text(state.flare === 'warn' ? '⚠ SOLAR FLARE INBOUND — SCANS WILL HOLD' : '⚠ SOLAR FLARE — SCANS ON HOLD', 640, 74, 16, PALETTE.logWarn, 'center', 700);
    }
    // Discovery log panel.
    context.fillStyle = PALETTE.panel;
    context.fillRect(LOG.x, LOG.y, LOG.w, LOG.h);
    context.strokeStyle = PALETTE.panelBorder;
    context.lineWidth = 1;
    context.strokeRect(LOG.x, LOG.y, LOG.w, LOG.h);
    text('DISCOVERY LOG', LOG.x + 12, LOG.y + 22, 15, PALETTE.hud, 'left', 700);
    context.fillStyle = PALETTE.panelBorder;
    context.fillRect(LOG.x + 12, LOG.y + 30, LOG.w - 24, 1);
    let lineY = LOG.y + 54;
    for (const entry of survey.log) {
      const color = entry.kind === LOG_DISCOVERY ? PALETTE.logDiscovery : entry.kind === LOG_SCAN ? PALETTE.logScan : entry.kind === LOG_WARN ? PALETTE.logWarn : PALETTE.muted;
      const minutes = Math.floor(entry.time / 60);
      const seconds = Math.floor(entry.time % 60);
      const stamp = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
      text(stamp, LOG.x + 12, lineY, 12, PALETTE.muted, 'left', 600);
      wrapText(entry.text, LOG.x + 52, lineY, LOG.w - 64, 13, color, 16);
      lineY += 16 * Math.max(1, Math.ceil(entry.text.length / 34)) + 8;
      if (lineY > LOG.y + LOG.h - 12) break;
    }
    if (survey.log.length === 0) text('No findings yet. Scan a world.', LOG.x + 12, lineY, 13, PALETTE.muted, 'left');
    // Minimap.
    context.fillStyle = PALETTE.panel;
    context.fillRect(MAP.x, MAP.y, MAP.w, MAP.h);
    context.strokeStyle = PALETTE.panelBorder;
    context.strokeRect(MAP.x, MAP.y, MAP.w, MAP.h);
    text('STAR CHART', MAP.x + 10, MAP.y + 18, 13, PALETTE.hud, 'left', 700);
    const mapScale = Math.min((MAP.w - 20) / 6400, (MAP.h - 34) / 6400);
    const mapCx = MAP.x + MAP.w / 2;
    const mapCy = MAP.y + 34 + (MAP.h - 34) / 2;
    const mapX = (wx) => mapCx + wx * mapScale;
    const mapY = (wy) => mapCy + wy * mapScale;
    context.fillStyle = PALETTE.star;
    context.beginPath();
    context.arc(mapX(STAR.x), mapY(STAR.y), 5, 0, Math.PI * 2);
    context.fill();
    for (const body of visibleBodies(state.system)) {
      context.fillStyle = body.scanned ? body.color : '#8a93a3';
      context.beginPath();
      context.arc(mapX(body.x), mapY(body.y), body.scanned ? 4 : 3, 0, Math.PI * 2);
      context.fill();
    }
    context.fillStyle = '#9fd8e8';
    context.fillRect(mapX(state.system.station.x) - 3, mapY(state.system.station.y) - 3, 6, 6);
    context.fillStyle = PALETTE.ship;
    context.beginPath();
    context.moveTo(mapX(state.ship.x), mapY(state.ship.y) - 5);
    context.lineTo(mapX(state.ship.x) - 4, mapY(state.ship.y) + 4);
    context.lineTo(mapX(state.ship.x) + 4, mapY(state.ship.y) + 4);
    context.closePath();
    context.fill();
    if (state.navTarget) {
      context.strokeStyle = PALETTE.nav;
      context.strokeRect(mapX(state.navTarget.x) - 4, mapY(state.navTarget.y) - 4, 8, 8);
    }
    // Context hints, bottom centre.
    const near = nearestBodyInRange(state);
    let hint = 'W thrust · A/D turn · S brake · click map to fly there';
    if (near) {
      if (!near.scanned) hint = 'E — SCAN ' + near.name.toUpperCase() + '  ·  click the planet to scan';
      else if (near.remaining > 0) hint = 'H — HARVEST ' + RESOURCES[near.resource].name.toUpperCase();
      else hint = near.name.toUpperCase() + ' depleted — move on, Surveyor';
    }
    if (state.ship.docked) hint = 'DOCKED — refuelling · repairing · cargo sold  ·  W to undock';
    text(hint, 640, 700, 16, '#cfe9ff', 'center', 600);
    // Discovery banner.
    if (state.banner) {
      const alpha = Math.min(1, state.bannerTimer);
      context.globalAlpha = alpha;
      context.fillStyle = 'rgba(4, 8, 18, 0.8)';
      const bw = 760;
      context.fillRect((FIELD.width - bw) / 2, 120, bw, 92);
      context.strokeStyle = '#ffd94d';
      context.lineWidth = 2;
      context.strokeRect((FIELD.width - bw) / 2, 120, bw, 92);
      text(state.banner.text, 640, 158, 26, '#ffd94d', 'center', 800);
      wrapText(state.banner.sub, 640, 186, bw - 60, 15, PALETTE.text, 20, 'center');
      context.globalAlpha = 1;
    }
  }

  function nearestBodyInRange(state) {
    let best = null;
    let bestDist = Infinity;
    for (const body of visibleBodies(state.system)) {
      const dist = Math.hypot(body.x - state.ship.x, body.y - state.ship.y) - body.radius;
      if (dist < bestDist) {
        bestDist = dist;
        best = body;
      }
    }
    if (!best || bestDist > SHIP.scanRange + 40) return null;
    return best;
  }

  function formatClockShort(seconds) {
    const total = Math.floor(seconds);
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  }

  /** Word-wrap a string into lines of at most `maxChars` characters, drawn left or centred. */
  function wrapText(value, x, y, maxWidth, size, color, lineHeight, align = 'left') {
    context.font = font(size, 400);
    const words = value.split(' ');
    const lines = [''];
    for (const word of words) {
      const candidate = lines[lines.length - 1] === '' ? word : `${lines[lines.length - 1]} ${word}`;
      if (context.measureText(candidate).width > maxWidth && lines[lines.length - 1] !== '') lines.push(word);
      else lines[lines.length - 1] = candidate;
    }
    lines.forEach((line, index) => text(line, x, y + index * lineHeight, size, color, align));
  }

  function drawPanel(title, lines, prompt, accent = PALETTE.hud) {
    context.setTransform(view.fit, 0, 0, view.fit, view.ox, view.oy);
    context.fillStyle = 'rgba(2, 5, 12, 0.55)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    const width = 680;
    const height = 150 + lines.length * 30 + 70;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, width, height);
    context.strokeStyle = accent;
    context.lineWidth = 2;
    context.strokeRect(x, y, width, height);
    text(title, FIELD.width / 2, y + 62, 44, PALETTE.text, 'center', 800);
    lines.forEach((line, index) => {
      text(line.text, FIELD.width / 2, y + 108 + index * 30, line.size ?? 20, line.color ?? PALETTE.muted, 'center', line.weight ?? 400);
    });
    text(prompt, FIELD.width / 2, y + height - 30, 20, accent, 'center', 700);
  }

  /** Paint one frame: the world, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best) {
    drawWorld(state);
    if (screen === SCREEN_TITLE) {
      drawHud(state);
      drawPanel('STARLIGHT SURVEY', [
        { text: 'A deep-field expedition in the Meridian system', size: 21, color: PALETTE.hud },
        { text: 'Scan 9 worlds · harvest their riches · follow the Xenocrystal signal', size: 18 },
        { text: 'W thrust · A/D turn · S brake · E scan · H harvest · R dock · click map to fly', size: 17 },
        { text: `Best survey score: ${best}`, size: 17, color: PALETTE.text },
      ], 'Press SPACE or click to launch', PALETTE.hud);
      return;
    }
    drawHud(state);
    if (screen === SCREEN_PAUSED) {
      drawPanel('PAUSED', [{ text: 'The stars will wait.', size: 20 }], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      drawPanel('EXPEDITION LOST', [
        { text: state.overReason, size: 20, color: PALETTE.danger },
        { text: `Surveyed ${state.survey.scannedCount} of ${state.system.bodies.length} worlds · ${state.ship.credits} credits banked`, size: 18 },
      ], 'Press SPACE to fly again', PALETTE.danger);
    } else if (screen === SCREEN_WIN) {
      const survey = state.survey;
      const names = survey.discoveries;
      const half = Math.ceil(names.length / 2);
      const discoveryLines = names.length === 0
        ? [{ text: 'Discoveries: none', size: 16, color: PALETTE.logDiscovery }]
        : [
          { text: `Discoveries: ${names.slice(0, half).join(' · ')}`, size: 16, color: PALETTE.logDiscovery },
          { text: names.slice(half).join(' · '), size: 16, color: PALETTE.logDiscovery },
        ];
      drawPanel('SURVEY COMPLETE', [
        { text: 'Every world in the Meridian Deep Field is charted.', size: 20, color: PALETTE.hud },
        { text: `Time ${formatClockShort(state.time)}  ·  ${Math.floor(survey.unitsHarvested)} units harvested  ·  ${survey.creditsEarned} credits earned`, size: 18 },
        ...discoveryLines,
        { text: `Score ${scoreOf(state)}  ·  Best ${Math.max(best, scoreOf(state))}`, size: 18, color: PALETTE.text },
      ], 'Press SPACE to fly again', '#ffd94d');
    }
  }

  /** The expedition's score: survey progress plus what the cargo earned. */
  function scoreOf(state) {
    return surveyPercent(state.survey, state.system) * 10 + state.survey.creditsEarned + Math.floor(state.survey.unitsHarvested);
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, toWorld, scoreOf };
}
