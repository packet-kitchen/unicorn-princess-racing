const CANVAS_W = 800;
const CANVAS_H = 600;
const ROAD_WIDTH = 260;
const PLAYER_Y = 470;
const HORIZON_Y = 210;
const CAMERA_BACK = 280;
const CAMERA_HEIGHT = 140;
const FOCAL_LENGTH = 520;
const CAMERA_NEAR = 60;
const CAMERA_FAR = 4500;
const TRACK_LENGTH = 4000;
const TOTAL_LAPS = 3;
const BASE_SPEED = 4.2;
const OFFROAD_SPEED = 1.8;
const BOOST_MULT = 1.9;
const BOOST_FRAMES = 120;
const STEER_SPEED = 5.2;
const AI_COUNT = 3;

const CHARACTERS = [
  { id: 'rosa', name: 'Princess Rosa', emoji: '👸🦄', icon: '👸', color: '#ff8fc7', hair: '#8a5a44', blurb: 'Sparkle · pink unicorn' },
  { id: 'luna', name: 'Princess Luna', emoji: '🧚‍♀️🦄', icon: '🧚', color: '#c9b3ff', hair: '#5a4a7a', blurb: 'Moonbeam · purple unicorn' },
  { id: 'ivy', name: 'Princess Ivy', emoji: '👑🦄', icon: '👑', color: '#a8e6cf', hair: '#b87545', blurb: 'Clover · mint unicorn' },
  { id: 'marina', name: 'Princess Marina', emoji: '🧜‍♀️🦄', icon: '🧜', color: '#b3d9ff', hair: '#4a6a8a', blurb: 'Splash · blue unicorn' },
];

const TRACKS = [
  { id: 'candy', name: 'Candy Canyon', emoji: '🍭🌈', label: 'Easy', stars: 1,
    grass: ['#d6f5e6', '#b8ecd9'], road: '#ffe6a8', roadEdge: '#fff4d6',
    decor: ['🍭', '🍬', '🌈', '☁️'], curveSeed: 0.0, aiSpeed: 3.85 },
  { id: 'rainbow', name: 'Rainbow Falls', emoji: '🌈💦', label: 'Medium', stars: 2,
    grass: ['#d6ecff', '#b3d9ff'], road: '#e6d6ff', roadEdge: '#f3ecff',
    decor: ['🌈', '💦', '☁️', '🦋'], curveSeed: 1.7, aiSpeed: 3.95 },
  { id: 'forest', name: 'Enchanted Forest', emoji: '🌳✨', label: 'Easy', stars: 1,
    grass: ['#d6f5e6', '#a8e6cf'], road: '#ffe6d6', roadEdge: '#fff4e6',
    decor: ['🌳', '🍄', '✨', '🦋'], curveSeed: 3.1, aiSpeed: 3.85 },
  { id: 'castle', name: 'Castle in the Clouds', emoji: '🏰⭐', label: 'Tricky', stars: 3,
    grass: ['#e6d6ff', '#c9b3ff'], road: '#fff4d6', roadEdge: '#fffaf5',
    decor: ['☁️', '🏰', '⭐', '🌈'], curveSeed: 4.6, aiSpeed: 4.05 },
];

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function roadX(d, seed) {
  return CANVAS_W / 2
    + 150 * Math.sin(d * 0.0021 + seed)
    + 70 * Math.sin(d * 0.0007 + seed * 2.3 + 1.3);
}

function hashRand(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function projectPoint(d, x, cameraDistance, cameraX) {
  const depth = d - cameraDistance;
  if (depth <= 0) return { x: 0, y: 0, scale: 0, depth };
  const scale = FOCAL_LENGTH / depth;
  return {
    x: CANVAS_W / 2 + (x - cameraX) * scale,
    y: HORIZON_Y + CAMERA_HEIGHT * scale,
    scale,
    depth,
  };
}

function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    CANVAS_W, CANVAS_H, ROAD_WIDTH, PLAYER_Y, HORIZON_Y, CAMERA_BACK,
    CAMERA_HEIGHT, FOCAL_LENGTH, CAMERA_NEAR, CAMERA_FAR, TRACK_LENGTH, TOTAL_LAPS,
    BASE_SPEED, OFFROAD_SPEED, BOOST_MULT, BOOST_FRAMES, STEER_SPEED, AI_COUNT,
    CHARACTERS, TRACKS, clamp, roadX, hashRand, projectPoint, ordinal,
  };
}
