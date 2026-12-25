'use strict';

const S = require('../js/shared.js');

let failures = 0;

function check(cond, msg) {
  if (!cond) {
    failures++;
    console.error('FAIL:', msg);
  }
}

for (const t of S.TRACKS) {
  for (let d = -300; d <= S.TRACK_LENGTH * S.TOTAL_LAPS + 600; d += 5) {
    const x = S.roadX(d, t.curveSeed);
    check(x - S.ROAD_WIDTH / 2 >= 8, `${t.id}: road left edge off canvas at d=${d}`);
    check(x + S.ROAD_WIDTH / 2 <= S.CANVAS_W - 8, `${t.id}: road right edge off canvas at d=${d}`);
  }
}

for (let i = -2000; i < 2000; i++) {
  const r = S.hashRand(i * 0.731);
  check(r >= 0 && r < 1, `hashRand out of range at ${i}: ${r}`);
}

check(
  S.ordinal(1) === '1st' && S.ordinal(2) === '2nd' && S.ordinal(3) === '3rd'
  && S.ordinal(4) === '4th' && S.ordinal(11) === '11th' && S.ordinal(21) === '21st',
  'ordinal failed'
);

const playerProjection = S.projectPoint(1000, 440, 720, 400);
check(Math.abs(playerProjection.x - (S.CANVAS_W / 2 + 40 * S.FOCAL_LENGTH / S.CAMERA_BACK)) < 0.001,
  'chase camera should project player lateral offset');
check(Math.abs(playerProjection.y - S.PLAYER_Y) < 0.001,
  `player should project to y=${S.PLAYER_Y}, got ${playerProjection.y}`);
check(S.projectPoint(900, 400, 1000, 400).scale === 0, 'points behind the camera should be culled');

const nearProjection = S.projectPoint(1000, 400, 0, 400);
const farProjection = S.projectPoint(2000, 400, 0, 400);
check(farProjection.y < nearProjection.y && farProjection.y > S.HORIZON_Y,
  'distant road should approach the horizon');
check(farProjection.scale < nearProjection.scale, 'distant objects should be smaller');

for (const t of S.TRACKS) {
  for (let d = 0; d <= S.TRACK_LENGTH * S.TOTAL_LAPS; d += 100) {
    const center = S.roadX(d, t.curveSeed);
    const cameraDistance = d - S.CAMERA_BACK;
    const left = S.projectPoint(d, center - S.ROAD_WIDTH / 2, cameraDistance, center);
    const right = S.projectPoint(d, center + S.ROAD_WIDTH / 2, cameraDistance, center);
    check(left.x >= 0 && right.x <= S.CANVAS_W, `${t.id}: road too wide at player depth for d=${d}`);
    check(Math.abs(left.y - S.PLAYER_Y) < 0.001 && Math.abs(right.y - S.PLAYER_Y) < 0.001,
      `${t.id}: player-depth road should share the player ground line`);
  }
}
console.log('Chase camera projection checks passed');

function simulate(steer, track) {
  const total = S.TRACK_LENGTH * S.TOTAL_LAPS;
  let x = S.roadX(0, track.curveSeed);
  let dist = 0;
  let speed = 0;
  let frames = 0;
  while (dist < total && frames < 60 * 60 * 5) {
    const center = S.roadX(dist, track.curveSeed);
    const dir = steer ? (Math.abs(x - center) < 5 ? 0 : Math.sign(center - x)) : 0;
    x = S.clamp(x + dir * S.STEER_SPEED, 24, S.CANVAS_W - 24);
    const onRoad = Math.abs(x - center) < S.ROAD_WIDTH / 2 - 12;
    speed += ((onRoad ? S.BASE_SPEED : S.OFFROAD_SPEED) - speed) * 0.09;
    dist += speed;
    frames++;
  }
  return { dist, frames, finished: dist >= total };
}

for (const t of S.TRACKS) {
  const good = simulate(true, t);
  const idle = simulate(false, t);
  check(good.finished, `${t.id}: steering player should finish the race`);
  check(good.frames < 60 * 90, `${t.id}: steering player too slow: ${good.frames} frames`);
  check(idle.frames > good.frames * 1.3, `${t.id}: idle player should be much slower than steering player`);
  console.log(
    `${t.name}: steering finish ${(good.frames / 60).toFixed(1)}s, `
    + `idle finish ${(idle.frames / 60).toFixed(1)}s`
  );
}

const maxSlope = Math.max(...S.TRACKS.map((t) => {
  let m = 0;
  for (let d = 0; d < S.TRACK_LENGTH; d += 2) {
    m = Math.max(m, Math.abs(S.roadX(d + 2, t.curveSeed) - S.roadX(d, t.curveSeed)) / 2);
  }
  return m;
}));
check(
  maxSlope * S.BASE_SPEED < S.STEER_SPEED,
  `road curves too sharp to steer: slope ${maxSlope} * speed ${S.BASE_SPEED} >= steer ${S.STEER_SPEED}`
);
console.log(`Max road slope ${maxSlope.toFixed(3)} px/unit; steerable at full speed: ${maxSlope * S.BASE_SPEED < S.STEER_SPEED}`);

if (failures) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
console.log('All checks passed');
