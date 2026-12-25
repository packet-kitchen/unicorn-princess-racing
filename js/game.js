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

function screenY(d) {
  return PLAYER_Y - (d - race.player.distance);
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
    player: {
      x: roadX(0, track.curveSeed),
      distance: 0,
      speed: 0,
      boost: 0,
      offroad: false,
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
      spawnSparkles(it.x, screenY(it.distance), 14);
    }
  });

  if (p.boost > 0 && Math.random() < 0.5 * dt) spawnSparkles(p.x, PLAYER_Y + 16, 1);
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
  if (!grassGradient) {
    grassGradient = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
    grassGradient.addColorStop(0, t.grass[0]);
    grassGradient.addColorStop(1, t.grass[1]);
  }
  ctx.fillStyle = grassGradient;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  drawRoad();
  drawFinishLines();
  drawDecorations();
  drawItems();
  drawRacers();
  drawParticles();
}

function drawRoad() {
  const p = race.player;
  const seed = race.track.curveSeed;
  const step = 14;
  ctx.beginPath();
  for (let y = -step; y <= CANVAS_H + step; y += step) {
    const x = roadX(p.distance + (PLAYER_Y - y), seed) - ROAD_WIDTH / 2;
    if (y === -step) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  for (let y = CANVAS_H + step; y >= -step; y -= step) {
    ctx.lineTo(roadX(p.distance + (PLAYER_Y - y), seed) + ROAD_WIDTH / 2, y);
  }
  ctx.closePath();
  ctx.fillStyle = race.track.road;
  ctx.fill();
  ctx.strokeStyle = race.track.roadEdge;
  ctx.lineWidth = 5;
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  const d0 = p.distance - (CANVAS_H - PLAYER_Y) - 40;
  const d1 = p.distance + PLAYER_Y + 40;
  for (let d = Math.floor(d0 / 42) * 42; d <= d1; d += 42) {
    ctx.beginPath();
    ctx.arc(roadX(d, seed), screenY(d), 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawFinishLines() {
  const p = race.player;
  const seed = race.track.curveSeed;
  const size = 18;
  for (let k = 1; k <= TOTAL_LAPS; k++) {
    const d = k * TRACK_LENGTH;
    const y = screenY(d);
    if (y < -30 || y > CANVAS_H + 30) continue;
    const cx = roadX(d, seed);
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < Math.ceil(ROAD_WIDTH / size); i++) {
        ctx.fillStyle = (i + row) % 2 ? '#ffffff' : '#5a4a5a';
        ctx.fillRect(cx - ROAD_WIDTH / 2 + i * size, y - size + row * size, size, size);
      }
    }
  }
}

function drawDecorations() {
  const p = race.player;
  const t = race.track;
  const seg = 110;
  const dMin = p.distance - (CANVAS_H - PLAYER_Y) - seg;
  const dMax = p.distance + PLAYER_Y + seg;
  ctx.font = '30px serif';
  for (let k = Math.floor(dMin / seg); k <= Math.ceil(dMax / seg); k++) {
    for (const side of [-1, 1]) {
      const r = hashRand(k * 2.3 + (side > 0 ? 17.7 : 0) + t.curveSeed * 13);
      if (r < 0.25) continue;
      const d = k * seg + hashRand(k * 9.1 + side) * seg;
      const off = ROAD_WIDTH / 2 + 34 + hashRand(k * 5.3 + side * 3) * 130;
      const x = roadX(d, t.curveSeed) + side * off;
      if (x < -40 || x > CANVAS_W + 40) continue;
      const y = screenY(d);
      if (y < -40 || y > CANVAS_H + 40) continue;
      const emoji = t.decor[Math.floor(hashRand(k * 3.9 + side * 7) * t.decor.length)];
      ctx.fillText(emoji, x, y);
    }
  }
}

function drawItems() {
  race.items.forEach((it) => {
    if (it.taken) return;
    const y = screenY(it.distance);
    if (y < -50 || y > CANVAS_H + 50) return;
    const bob = Math.sin(race.time * 3 + it.phase) * 5;
    ctx.fillStyle = 'rgba(255, 244, 214, 0.95)';
    ctx.strokeStyle = '#ffd98a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(it.x, y + bob, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.font = '24px serif';
    ctx.fillText('⭐', it.x, y + bob + 1);
  });
}

function drawRacers() {
  const p = race.player;
  const list = race.ais.map((ai) => ({
    x: ai.x, y: screenY(ai.distance), emoji: ai.emoji, name: ai.name, size: 44,
  })).concat([{
    x: p.x, y: PLAYER_Y, emoji: race.character.emoji, name: 'You', size: 52, you: true,
  }]).filter((e) => e.y > -70 && e.y < CANVAS_H + 70)
    .sort((a, b) => a.y - b.y);

  list.forEach((e) => {
    ctx.fillStyle = 'rgba(90, 60, 90, 0.18)';
    ctx.beginPath();
    ctx.ellipse(e.x, e.y + e.size * 0.42, e.size * 0.5, e.size * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
    if (e.you && p.boost > 0) {
      ctx.strokeStyle = 'rgba(255, 215, 120, 0.9)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(e.x, e.y + 6, e.size * 0.62, e.size * 0.3, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.font = `${e.size}px serif`;
    ctx.fillStyle = '#5a4a5a';
    ctx.fillText(e.emoji, e.x, e.y);
    ctx.font = '600 11px "Comic Sans MS", cursive';
    ctx.fillStyle = e.you ? '#ff8fc7' : 'rgba(90,74,90,0.75)';
    ctx.fillText(e.name, e.x, e.y + e.size * 0.62);
  });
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
  const p = race.player;
  race.particles.push({
    emoji: '💨',
    x: p.x + (Math.random() - 0.5) * 40,
    y: PLAYER_Y + 22,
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
