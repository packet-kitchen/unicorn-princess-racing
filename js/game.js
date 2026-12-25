(function () {
'use strict';

const $ = (id) => document.getElementById(id);
const canvas = $('game-canvas');
const ctx = canvas.getContext('2d');

let selectedCharacter = CHARACTERS[0];
let selectedTrack = TRACKS[0];
let race = null;
let rafId = null;
let lastTime = 0;
let grassGradient = null;
let skyGradient = null;

const keys = { left: false, right: false };
const touch = { left: false, right: false };

let audioCtx = null;
let muted = storeGet('upr-muted') === '1';

function storeGet(k) {
  try { return localStorage.getItem(k); } catch (e) { return null; }
}

function storeSet(k, v) {
  try { localStorage.setItem(k, v); } catch (e) { /* private mode */ }
}

function ensureAudio() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audioCtx = new AC();
  }
  if (audioCtx.state === 'suspended') audioCtx.resume();
}

function blip(freq, dur, type, vol) {
  if (muted) return;
  ensureAudio();
  if (!audioCtx) return;
  const t0 = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type || 'sine';
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(vol || 0.12, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(t0);
  osc.stop(t0 + dur);
}

function fanfare(place) {
  const notes = place === 1 ? [523, 659, 784, 1047] : [392, 494, 587, 494];
  notes.forEach((f, i) => setTimeout(() => blip(f, 0.22, 'triangle', 0.16), i * 160));
}

function showScreen(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
}

function stopRace() {
  if (rafId) cancelAnimationFrame(rafId);
  rafId = null;
  race = null;
}

function cameraDistance() {
  return race.player.distance - CAMERA_BACK;
}

function project(d, x) {
  return projectPoint(d, x, cameraDistance(), race.cameraX);
}

function playerScreen() {
  const p = race.player;
  return projectPoint(p.distance, p.x, cameraDistance(), race.cameraX);
}

function inputDirection() {
  return (keys.right || touch.right ? 1 : 0) - (keys.left || touch.left ? 1 : 0);
}

function createRaceState(character, track) {
  const totalDist = TRACK_LENGTH * TOTAL_LAPS;
  const items = [];
  let n = 0;
  for (let d = 350; d < totalDist - 100; d += 340) {
    const r1 = hashRand(n * 3.7 + track.curveSeed);
    const r2 = hashRand(n * 7.1 + 2.9);
    items.push({
      distance: d,
      x: roadX(d, track.curveSeed) + (r1 - 0.5) * (ROAD_WIDTH - 90),
      taken: false,
      phase: r2 * Math.PI * 2,
    });
    n++;
  }
  const others = CHARACTERS.filter((c) => c.id !== character.id).slice(0, AI_COUNT);
  const offsets = [-85, 85, 0];
  const ais = others.map((c, i) => {
    const distance = -25 - i * 25;
    return {
      name: c.name.replace('Princess ', ''),
      emoji: c.emoji,
      icon: c.icon,
      character: c,
      distance,
      baseSpeed: track.aiSpeed + i * 0.06,
      speed: 0,
      offset: offsets[i],
      x: roadX(distance, track.curveSeed) + offsets[i],
    };
  });
  return {
    track,
    character,
    totalDist,
    cameraX: roadX(0, track.curveSeed),
    player: {
      x: roadX(0, track.curveSeed),
      distance: 0,
      speed: 0,
      boost: 0,
      offroad: false,
      steerVisual: 0,
    },
    ais,
    items,
    particles: [],
    dots: [],
    countdown: 3.0,
    goFlash: 0,
    lapFlash: 0,
    lastCountShown: null,
    lap: 1,
    time: 0,
    over: false,
  };
}

function startRace() {
  if (rafId) cancelAnimationFrame(rafId);
  race = createRaceState(selectedCharacter, selectedTrack);
  grassGradient = null;
  skyGradient = null;
  buildProgressDots();
  showScreen('screen-race');
  updateHud();
  lastTime = performance.now();
  rafId = requestAnimationFrame(loop);
}

function loop(now) {
  const dtSec = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
  lastTime = now;
  const dt = dtSec * 60;
  if (race && !race.over) {
    update(dt, dtSec);
    render();
    updateHud();
    if (race && !race.over) rafId = requestAnimationFrame(loop);
  }
}

function update(dt, dtSec) {
  const p = race.player;
  const t = race.track;
  race.time += dtSec;

  if (race.countdown > 0) {
    race.countdown -= dtSec;
    const n = Math.ceil(race.countdown);
    if (n !== race.lastCountShown) {
      race.lastCountShown = n;
      if (n > 0) blip(440, 0.12);
    }
    if (race.countdown <= 0) {
      race.goFlash = 0.9;
      blip(880, 0.3);
    }
    updateParticles(dt);
    return;
  }
  if (race.goFlash > 0) race.goFlash -= dtSec;
  if (race.lapFlash > 0) race.lapFlash -= dtSec;

  const dir = inputDirection();
  p.steerVisual += (dir - p.steerVisual) * Math.min(1, 0.16 * dt);
  p.x = clamp(p.x + dir * STEER_SPEED * dt, 24, CANVAS_W - 24);

  const center = roadX(p.distance, t.curveSeed);
  p.offroad = Math.abs(p.x - center) > ROAD_WIDTH / 2 - 12;

  let target = p.offroad ? OFFROAD_SPEED : BASE_SPEED;
  if (p.boost > 0) {
    target *= BOOST_MULT;
    p.boost = Math.max(0, p.boost - dt);
  }
  p.speed += (target - p.speed) * Math.min(1, 0.09 * dt);
  p.distance += p.speed * dt;
  race.cameraX += (p.x - race.cameraX) * Math.min(1, 0.1 * dt);

  race.ais.forEach((ai, i) => {
    const rubber = clamp((p.distance - ai.distance) * 0.0009, -0.7, 1.0);
    ai.speed += ((ai.baseSpeed + rubber) - ai.speed) * Math.min(1, 0.05 * dt);
    ai.distance = Math.min(race.totalDist, ai.distance + ai.speed * dt);
    ai.x = roadX(ai.distance, t.curveSeed) + ai.offset + Math.sin(race.time * 1.7 + i * 2.1) * 14;
  });

  race.items.forEach((it) => {
    if (it.taken) return;
    if (Math.abs(it.distance - p.distance) < 34 && Math.abs(it.x - p.x) < 46) {
      it.taken = true;
      p.boost = BOOST_FRAMES;
      blip(660, 0.09);
      setTimeout(() => blip(990, 0.16), 90);
      const pos = project(it.distance, it.x);
      spawnSparkles(pos.x, pos.y - 24 * pos.scale, 14);
    }
  });

  if (p.boost > 0 && Math.random() < 0.5 * dt) {
    const pos = playerScreen();
    spawnSparkles(pos.x + (Math.random() - 0.5) * 50, pos.y, 1);
  }
  if (p.offroad && Math.random() < 0.25 * dt) spawnDust();

  const lapNow = clamp(Math.floor(p.distance / TRACK_LENGTH) + 1, 1, TOTAL_LAPS);
  if (lapNow !== race.lap) {
    race.lap = lapNow;
    if (p.distance < race.totalDist) {
      race.lapFlash = 1.4;
      blip(784, 0.18);
    }
  }

  updateParticles(dt);

  if (p.distance >= race.totalDist) endRace();
}

function render() {
  const t = race.track;
  if (!skyGradient) {
    skyGradient = ctx.createLinearGradient(0, 0, 0, HORIZON_Y);
    skyGradient.addColorStop(0, '#ffd6e8');
    skyGradient.addColorStop(1, '#d6ecff');
  }
  if (!grassGradient) {
    grassGradient = ctx.createLinearGradient(0, HORIZON_Y, 0, CANVAS_H);
    grassGradient.addColorStop(0, t.grass[0]);
    grassGradient.addColorStop(1, t.grass[1]);
  }
  ctx.fillStyle = skyGradient;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.fillStyle = grassGradient;
  ctx.fillRect(0, HORIZON_Y, CANVAS_W, CANVAS_H - HORIZON_Y);
  drawSky();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  drawRoad();
  drawFinishLines();
  drawDecorations();
  drawItems();
  drawRacers();
  drawParticles();
}

function drawSky() {
  const t = race.track;
  ctx.fillStyle = 'rgba(255, 244, 214, 0.85)';
  ctx.beginPath();
  ctx.arc(675, 72, 36, 0, Math.PI * 2);
  ctx.fill();

  const span = CANVAS_W + 260;
  for (let i = 0; i < 6; i++) {
    const base = hashRand(i * 19.3) * span;
    const shift = race.cameraX * 0.18 + race.player.distance * 0.02;
    const x = ((base - shift) % span + span) % span - 130;
    const y = 45 + hashRand(i * 7.7) * 105;
    const s = 0.65 + hashRand(i * 11.1) * 0.75;
    ctx.fillStyle = `rgba(255, 255, 255, ${0.5 + hashRand(i * 5.2) * 0.25})`;
    ctx.beginPath();
    ctx.ellipse(x, y, 42 * s, 14 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(x - 25 * s, y + 4 * s, 25 * s, 11 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(x + 28 * s, y + 5 * s, 28 * s, 12 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(x, y - 10 * s, 25 * s, 18 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.globalAlpha = 0.35;
  ctx.fillStyle = t.grass[1];
  ctx.beginPath();
  ctx.moveTo(0, HORIZON_Y + 35);
  for (let x = 0; x <= CANVAS_W; x += 30) {
    const y = HORIZON_Y - 8 - Math.sin(x * 0.008 + t.curveSeed) * 18;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(CANVAS_W, HORIZON_Y + 35);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;
}

function fillQuad(a, b, c, d, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineTo(c.x, c.y);
  ctx.lineTo(d.x, d.y);
  ctx.closePath();
  ctx.fill();
}

function strokeProjectedLine(points, color, width) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  points.forEach((p, i) => {
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.stroke();
}

function drawRoad() {
  const t = race.track;
  const start = cameraDistance() + CAMERA_NEAR;
  const end = cameraDistance() + CAMERA_FAR;
  const points = [];

  for (let d = start; d < end; d += 50) {
    const center = roadX(d, t.curveSeed);
    points.push({
      d,
      left: project(d, center - ROAD_WIDTH / 2),
      right: project(d, center + ROAD_WIDTH / 2),
    });
  }
  const centerEnd = roadX(end, t.curveSeed);
  points.push({
    d: end,
    left: project(end, centerEnd - ROAD_WIDTH / 2),
    right: project(end, centerEnd + ROAD_WIDTH / 2),
  });

  ctx.beginPath();
  points.forEach((p, i) => {
    if (i === 0) ctx.moveTo(p.left.x, p.left.y);
    else ctx.lineTo(p.left.x, p.left.y);
  });
  for (let i = points.length - 1; i >= 0; i--) {
    ctx.lineTo(points[i].right.x, points[i].right.y);
  }
  ctx.closePath();
  ctx.fillStyle = t.road;
  ctx.fill();

  for (let i = points.length - 1; i > 0; i--) {
    if (Math.floor(points[i].d / 100) % 2 === 0) {
      fillQuad(
        points[i].left, points[i].right,
        points[i - 1].right, points[i - 1].left,
        'rgba(255, 255, 255, 0.07)'
      );
    }
  }

  strokeProjectedLine(points.map((p) => p.left), t.roadEdge, 5);
  strokeProjectedLine(points.map((p) => p.right), t.roadEdge, 5);

  for (let d = Math.ceil(start / 46) * 46; d < end; d += 46) {
    const pos = project(d, roadX(d, t.curveSeed));
    const radius = clamp(4 * pos.scale, 0.7, 14);
    ctx.globalAlpha = clamp(1.25 - pos.depth / CAMERA_FAR, 0.15, 0.9);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y, radius, radius * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFinishLines() {
  const t = race.track;
  const start = cameraDistance() + CAMERA_NEAR;
  const end = cameraDistance() + CAMERA_FAR;
  const cols = 14;
  const cellW = ROAD_WIDTH / cols;
  const cellD = 24;

  for (let k = 1; k <= TOTAL_LAPS; k++) {
    const d = k * TRACK_LENGTH;
    if (d < start || d > end) continue;
    const center = roadX(d, t.curveSeed);
    for (let row = 1; row >= 0; row--) {
      for (let col = 0; col < cols; col++) {
        const x0 = center - ROAD_WIDTH / 2 + col * cellW;
        const x1 = x0 + cellW;
        const d0 = d + row * cellD;
        const d1 = d0 + cellD;
        fillQuad(
          project(d0, x0), project(d0, x1),
          project(d1, x1), project(d1, x0),
          (col + row) % 2 ? '#ffffff' : '#5a4a5a'
        );
      }
    }
  }
}

function drawDecorations() {
  const t = race.track;
  const seg = 110;
  const start = cameraDistance() + CAMERA_NEAR;
  const end = cameraDistance() + CAMERA_FAR;
  const visible = [];

  for (let k = Math.floor(start / seg); k <= Math.ceil(end / seg); k++) {
    for (const side of [-1, 1]) {
      const r = hashRand(k * 2.3 + (side > 0 ? 17.7 : 0) + t.curveSeed * 13);
      if (r < 0.25) continue;
      const d = k * seg + hashRand(k * 9.1 + side) * seg;
      if (d < start || d > end) continue;
      const off = ROAD_WIDTH / 2 + 34 + hashRand(k * 5.3 + side * 3) * 130;
      const x = roadX(d, t.curveSeed) + side * off;
      const pos = project(d, x);
      const size = clamp(30 * pos.scale, 7, 110);
      if (pos.x < -size || pos.x > CANVAS_W + size) continue;
      if (pos.y < HORIZON_Y - 30 || pos.y > CANVAS_H + size) continue;
      const emoji = t.decor[Math.floor(hashRand(k * 3.9 + side * 7) * t.decor.length)];
      visible.push({ d, pos, size, emoji });
    }
  }

  visible.sort((a, b) => b.d - a.d);
  visible.forEach((item) => {
    ctx.globalAlpha = clamp(1.15 - item.pos.depth / CAMERA_FAR, 0.2, 1);
    ctx.font = `${item.size}px serif`;
    ctx.fillText(item.emoji, item.pos.x, item.pos.y - item.size * 0.35);
  });
  ctx.globalAlpha = 1;
}

function drawItems() {
  const start = cameraDistance() + CAMERA_NEAR;
  const end = cameraDistance() + CAMERA_FAR;
  const visible = race.items.filter((it) => !it.taken && it.distance >= start && it.distance <= end)
    .map((it) => ({ it, pos: project(it.distance, it.x) }))
    .sort((a, b) => b.pos.depth - a.pos.depth);

  visible.forEach(({ it, pos }) => {
    const radius = clamp(20 * pos.scale, 3, 64);
    const bob = Math.sin(race.time * 3 + it.phase) * 5 * pos.scale;
    const y = pos.y - radius * 1.5 + bob;
    if (pos.x < -radius || pos.x > CANVAS_W + radius || y > CANVAS_H + radius) return;
    ctx.globalAlpha = clamp(1.2 - pos.depth / CAMERA_FAR, 0.2, 1);
    ctx.fillStyle = 'rgba(255, 244, 214, 0.95)';
    ctx.strokeStyle = '#ffd98a';
    ctx.lineWidth = clamp(3 * pos.scale, 1, 7);
    ctx.beginPath();
    ctx.arc(pos.x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.font = `${clamp(24 * pos.scale, 8, 76)}px serif`;
    ctx.fillText('⭐', pos.x, y + 1);
  });
  ctx.globalAlpha = 1;
}

function drawRacers() {
  const start = cameraDistance() + CAMERA_NEAR;
  const end = cameraDistance() + CAMERA_FAR;
  const visible = race.ais.filter((ai) => ai.distance >= start && ai.distance <= end)
    .map((ai) => ({ ai, pos: project(ai.distance, ai.x) }))
    .sort((a, b) => b.pos.depth - a.pos.depth);

  visible.forEach(({ ai, pos }, i) => {
    const size = clamp(60 * CAMERA_BACK / pos.depth, 7, 150);
    if (pos.x < -size || pos.x > CANVAS_W + size || pos.y > CANVAS_H + size * 2) return;
    drawRacer(pos.x, pos.y, size, ai.character, Math.sin(race.time * 2 + i) * 0.12, false, ai.name);
  });

  const pos = playerScreen();
  drawRacer(pos.x, pos.y, 64, race.character, race.player.steerVisual, true, 'You');
}

function drawRacer(x, groundY, size, character, steer, you, name) {
  const p = race.player;
  ctx.fillStyle = 'rgba(90, 60, 90, 0.2)';
  ctx.beginPath();
  ctx.ellipse(x, groundY + 3, size * 0.48, size * 0.12, 0, 0, Math.PI * 2);
  ctx.fill();

  if (you && p.boost > 0) {
    ctx.strokeStyle = 'rgba(255, 215, 120, 0.95)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(x, groundY + 2, size * 0.65, size * 0.2, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.save();
  ctx.translate(x, groundY);
  ctx.rotate(steer * 0.07);
  ctx.scale(size / 60, size / 60);
  ctx.translate(0, Math.sin(race.time * 14) * 1.5);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (you && p.boost > 0) {
    const colors = ['#ff8fc7', '#ffe6a8', '#a8e6cf', '#b3d9ff', '#c9b3ff'];
    colors.forEach((color, i) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-18 + i * 9, -14);
      ctx.quadraticCurveTo(-24 + i * 12, 4, -18 + i * 9 + Math.sin(race.time * 16 + i) * 5, 26);
      ctx.stroke();
    });
  }

  ctx.strokeStyle = character.color;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(-12, -34);
  ctx.quadraticCurveTo(-34, -14, -15 + Math.sin(race.time * 9) * 4, 8);
  ctx.stroke();
  ctx.strokeStyle = '#fffaf5';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-14, -32);
  ctx.quadraticCurveTo(-28, -12, -13, 5);
  ctx.stroke();

  ctx.fillStyle = '#e9e0ef';
  [-19, -9, 9, 19].forEach((legX) => {
    ctx.fillRect(legX - 4, -30, 8, 29);
    fillEllipse(legX, -1, 6, 4, '#d4c4d8');
  });

  fillEllipse(0, -38, 30, 25, '#fffaf5', character.color, 3);
  fillEllipse(8, -65, 16, 23, '#fffaf5', character.color, 3);
  fillEllipse(15, -79, 19, 16, '#fffaf5', character.color, 3);
  fillPolygon([[4, -88], [1, -104], [15, -91]], '#fffaf5', character.color, 2);
  fillPolygon([[25, -90], [35, -103], [33, -84]], '#fffaf5', character.color, 2);
  fillPolygon([[25, -91], [36, -117], [32, -87]], '#ffe6a8', '#d9b85c', 2);

  ctx.strokeStyle = character.color;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(3, -88);
  ctx.quadraticCurveTo(-8, -68, 0, -48);
  ctx.stroke();

  fillPolygon([[-15, -72], [13, -72], [23, -38], [-23, -38]], character.color, '#ffffff', 2);
  fillEllipse(-2, -82, 15, 20, character.color);
  fillEllipse(-18, -77, 5, 12, '#ffdfd3');
  fillEllipse(13, -77, 5, 12, '#ffdfd3');
  ctx.fillStyle = '#ffdfd3';
  ctx.fillRect(-9, -96, 10, 12);

  fillEllipse(-3, -110, 17, 18, character.hair);
  fillPolygon([[-18, -114], [11, -114], [17, -76], [-3, -66], [-21, -78]], character.hair);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-10, -108);
  ctx.quadraticCurveTo(-15, -88, -8, -74);
  ctx.stroke();

  fillPolygon([
    [-17, -123], [-19, -140], [-9, -131], [-3, -145],
    [4, -131], [14, -140], [12, -123],
  ], '#ffe6a8', '#d9b85c', 2);
  fillEllipse(-3, -124, 12, 4, '#ffd98a');
  fillEllipse(-11, -132, 2.5, 2.5, '#ff8fc7');
  fillEllipse(-3, -137, 2.5, 2.5, '#b3d9ff');
  fillEllipse(7, -132, 2.5, 2.5, '#ff8fc7');

  ctx.restore();

  if (you || size > 16) {
    ctx.font = `600 ${clamp(size * 0.18, 8, 13)}px "Comic Sans MS", cursive`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.strokeText(name, x, groundY + Math.max(12, size * 0.22));
    ctx.fillStyle = you ? '#ff8fc7' : '#5a4a5a';
    ctx.fillText(name, x, groundY + Math.max(12, size * 0.22));
  }
}

function fillEllipse(x, y, rx, ry, fill, stroke, width) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width || 1;
    ctx.stroke();
  }
}

function fillPolygon(points, fill, stroke, width) {
  ctx.beginPath();
  points.forEach((point, i) => {
    if (i === 0) ctx.moveTo(point[0], point[1]);
    else ctx.lineTo(point[0], point[1]);
  });
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width || 1;
    ctx.stroke();
  }
}

function spawnSparkles(x, y, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 0.6 + Math.random() * 1.6;
    race.particles.push({
      emoji: '✨', x, y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 0.6,
      life: 26 + Math.random() * 14,
      max: 40,
      size: 14 + Math.random() * 12,
    });
  }
}

function spawnDust() {
  const pos = playerScreen();
  race.particles.push({
    emoji: '💨',
    x: pos.x + (Math.random() - 0.5) * 50,
    y: pos.y + 8,
    vx: (Math.random() - 0.5) * 0.8,
    vy: 1.4 + Math.random(),
    life: 24,
    max: 24,
    size: 18 + Math.random() * 10,
  });
}

function updateParticles(dt) {
  race.particles.forEach((pt) => {
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.life -= dt;
  });
  race.particles = race.particles.filter((pt) => pt.life > 0);
}

function drawParticles() {
  race.particles.forEach((pt) => {
    ctx.globalAlpha = Math.max(0, pt.life / pt.max);
    ctx.font = `${pt.size}px serif`;
    ctx.fillText(pt.emoji, pt.x, pt.y);
  });
  ctx.globalAlpha = 1;
}

function buildProgressDots() {
  const wrap = $('progress-dots');
  wrap.innerHTML = '';
  race.dots = [];
  race.ais.forEach((ai) => {
    const el = document.createElement('div');
    el.className = 'progress-dot';
    el.textContent = ai.icon;
    wrap.appendChild(el);
    race.dots.push({ el, ai });
  });
  const el = document.createElement('div');
  el.className = 'progress-dot you';
  el.textContent = race.character.icon;
  wrap.appendChild(el);
  race.dots.push({ el, you: true });
}

function updateHud() {
  const p = race.player;
  const place = 1 + race.ais.filter((ai) => ai.distance > p.distance).length;
  $('hud-position').textContent = ordinal(place);
  $('hud-lap').textContent = `Lap ${race.lap}/${TOTAL_LAPS}`;
  $('hud-boost').classList.toggle('active', p.boost > 0);
  $('hud-hint').classList.toggle('visible', p.offroad && race.countdown <= 0);
  race.dots.forEach((dot) => {
    const d = dot.you ? p.distance : dot.ai.distance;
    dot.el.style.left = `${clamp(d / race.totalDist, 0, 1) * 100}%`;
  });
  const overlay = $('countdown-overlay');
  let text = '';
  if (race.countdown > 0) text = String(Math.ceil(race.countdown));
  else if (race.goFlash > 0) text = 'GO! 🌈';
  else if (race.lapFlash > 0) text = `Lap ${race.lap}/${TOTAL_LAPS}!`;
  if (overlay.textContent !== text) overlay.textContent = text;
  overlay.classList.toggle('visible', !!text);
}

function endRace() {
  race.over = true;
  const p = race.player;
  const standings = [{ name: 'You', emoji: race.character.emoji, distance: p.distance, you: true }]
    .concat(race.ais.map((ai) => ({ name: ai.name, emoji: ai.emoji, distance: ai.distance })))
    .sort((a, b) => b.distance - a.distance);
  const place = standings.findIndex((s) => s.you) + 1;
  const stars = place === 1 ? 3 : place === 2 ? 2 : 1;

  $('results-emoji').textContent = place === 1 ? '🏆' : '🌈';
  $('results-title').textContent = place === 1 ? 'You Won!' : 'Great Race!';
  $('results-subtitle').textContent = place === 1
    ? `${race.character.name} raced across the rainbow with ${race.character.blurb.split(' · ')[0]}!`
    : 'Every racer is a winner. Ready for another adventure?';
  $('results-stars').textContent = '⭐'.repeat(stars) + '☆'.repeat(3 - stars);

  const list = $('results-standings');
  list.innerHTML = '';
  const medals = ['🥇', '🥈', '🥉'];
  standings.forEach((s, i) => {
    const row = document.createElement('div');
    row.className = 'standing-row' + (s.you ? ' you' : '');
    const medal = medals[i] || ordinal(i + 1);
    row.innerHTML = `<span class="standing-medal">${medal}</span><span class="standing-emoji">${s.emoji}</span><span class="standing-name">${s.name}</span>`;
    list.appendChild(row);
  });

  spawnConfetti();
  fanfare(place);
  showScreen('screen-results');
}

function spawnConfetti() {
  const wrap = $('results-confetti');
  wrap.innerHTML = '';
  const colors = ['#ff8fc7', '#c9b3ff', '#ffe6a8', '#a8e6cf', '#b3d9ff'];
  for (let i = 0; i < 26; i++) {
    const c = document.createElement('div');
    c.className = 'confetti';
    c.style.left = `${Math.random() * 100}%`;
    c.style.background = colors[i % colors.length];
    c.style.animationDelay = `${Math.random() * 2.5}s`;
    c.style.animationDuration = `${2.5 + Math.random() * 2}s`;
    wrap.appendChild(c);
  }
}

function buildCharacterCards() {
  const row = $('character-cards');
  row.innerHTML = '';
  CHARACTERS.forEach((c) => {
    const el = document.createElement('div');
    el.className = 'card-choice' + (c.id === selectedCharacter.id ? ' selected' : '');
    el.innerHTML = `<span class="card-emoji">${c.emoji}</span><div class="card-name">${c.name}</div><div class="card-desc">${c.blurb}</div>`;
    el.addEventListener('click', () => {
      selectedCharacter = c;
      blip(660, 0.08);
      buildCharacterCards();
    });
    row.appendChild(el);
  });
}

function buildTrackCards() {
  const row = $('track-cards');
  row.innerHTML = '';
  TRACKS.forEach((t) => {
    const el = document.createElement('div');
    el.className = 'card-choice' + (t.id === selectedTrack.id ? ' selected' : '');
    el.innerHTML = `<span class="card-emoji">${t.emoji}</span><div class="card-name">${t.name}</div><div class="card-desc">${'⭐'.repeat(t.stars)} ${t.label}</div>`;
    el.addEventListener('click', () => {
      selectedTrack = t;
      blip(660, 0.08);
      buildTrackCards();
    });
    row.appendChild(el);
  });
}

function bindHold(el, prop) {
  const on = (e) => {
    e.preventDefault();
    ensureAudio();
    touch[prop] = true;
    el.classList.add('held');
  };
  const off = (e) => {
    if (e) e.preventDefault();
    touch[prop] = false;
    el.classList.remove('held');
  };
  el.addEventListener('pointerdown', on);
  el.addEventListener('pointerup', off);
  el.addEventListener('pointercancel', off);
  el.addEventListener('pointerleave', off);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}

function updateSoundButton() {
  $('btn-sound').textContent = muted ? '🔇' : '🔊';
}

function init() {
  buildCharacterCards();
  buildTrackCards();
  updateSoundButton();

  $('btn-play').addEventListener('click', () => { ensureAudio(); blip(660, 0.1); showScreen('screen-character'); });
  $('btn-to-track').addEventListener('click', () => { blip(660, 0.1); showScreen('screen-track'); });
  $('btn-start-race').addEventListener('click', () => { ensureAudio(); startRace(); });
  $('btn-again').addEventListener('click', startRace);
  $('btn-change-track').addEventListener('click', () => { stopRace(); showScreen('screen-track'); });
  $('btn-menu').addEventListener('click', () => { stopRace(); showScreen('screen-title'); });
  $('btn-sound').addEventListener('click', () => {
    muted = !muted;
    storeSet('upr-muted', muted ? '1' : '0');
    updateSoundButton();
    if (!muted) blip(660, 0.1);
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') e.preventDefault();
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = true;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = true;
    ensureAudio();
  });
  window.addEventListener('keyup', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = false;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = false;
  });
  window.addEventListener('blur', () => {
    keys.left = keys.right = touch.left = touch.right = false;
  });

  bindHold($('btn-left'), 'left');
  bindHold($('btn-right'), 'right');
}

document.addEventListener('DOMContentLoaded', init);
})();
