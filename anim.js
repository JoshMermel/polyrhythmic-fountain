import { mod } from './utils.js';
import {
  DWELL_DEPTH,
  buildHandRhythm,
  evaluateBallWorld,
  evaluateHandWorld,
} from './rhythm.js';
import {
  THROW_X,
  CATCH_X,
  computeJugglerPose,
} from './juggler.js';
import {
  LEFT_HAND_COLOR,
  RIGHT_HAND_COLOR,
  pickDistinctColors,
} from './colors.js';
import { getSyncedBeatTime, syncAudioClock } from './sound.js';

const BASE_RADIUS = 10;
const BASE_DWELL_PX_PER_Y = 9;
const REF_AVG_BEAT_GAP = 48; // Reference gap (e.g. 3:2 at period 120) so playback speed is scale-invariant

let pace = 1;
let keyframeCount = 0;
let period = 120;
let beatUnitScale = 1;
let leftRhythm = null;
let rightRhythm = null;
let maxFlightDur = 1;
let leftBalls = [];
let rightBalls = [];
let colorMode = 'by_hand';

let canvasEl = null;
let ctx = null;
let logicalWidth = 350;
let logicalHeight = 600;
let cachedMetrics = computeSceneMetrics(350, 600);
let lastDrawTime = null;
let rafId = null;
let resizeBound = false;
let onFrameCallback = null;

function currentUnitsPerSec() {
  return (1000 / 16) * pace * beatUnitScale;
}

function pushAudioSync() {
  syncAudioClock(
    keyframeCount,
    currentUnitsPerSec(),
    leftRhythm ? leftRhythm.beats : [],
    rightRhythm ? rightRhythm.beats : [],
    period
  );
}

export function setPace(newPace) {
  const synced = getSyncedBeatTime();
  if (synced !== null) {
    keyframeCount = synced;
  }
  pace = newPace;
  pushAudioSync();
}

export function setOnFrame(cb) {
  onFrameCallback = cb;
}

export function getHandColors() {
  return { left: LEFT_HAND_COLOR, right: RIGHT_HAND_COLOR };
}

export function getBeatTime() {
  const synced = getSyncedBeatTime();
  return synced !== null ? synced : keyframeCount;
}

export function computeSceneMetrics(canvasWidth, canvasHeight) {
  const radius = BASE_RADIUS;
  const jugglerScale = canvasWidth / 350;
  const dwellPxPerY = BASE_DWELL_PX_PER_Y;
  const bottomMargin = Math.max(DWELL_DEPTH * dwellPxPerY + radius + 8, 56 * jugglerScale);
  const handLineY = canvasHeight - bottomMargin;
  const topMargin = radius + 14;
  // Normalized flight peakY is in (0, 1]; map peakY=1 cleanly to availSky.
  const flightPxPerY = Math.max(80, handLineY - topMargin);

  return {
    radius,
    jugglerScale,
    handLineY,
    dwellPxPerY,
    flightPxPerY,
    canvasWidth,
    canvasHeight,
  };
}

function worldToScreen(wx, wy, metrics, { useHandScale = false } = {}) {
  const x = (wx * metrics.canvasWidth / 200) + (metrics.canvasWidth / 2);
  const pxPerY = (useHandScale || wy <= 0) ? metrics.dwellPxPerY : metrics.flightPxPerY;
  const y = metrics.handLineY - wy * pxPerY;
  return { x, y };
}

const JUGGLER_STROKE = '#444444';
const JUGGLER_FILL = '#ffffff';

function drawArm(ctx2d, arm, scale) {
  ctx2d.lineCap = 'round';
  ctx2d.lineJoin = 'round';
  ctx2d.strokeStyle = JUGGLER_STROKE;

  ctx2d.lineWidth = Math.max(2.0, 3.5 * scale);
  ctx2d.beginPath();
  ctx2d.moveTo(arm.shoulder.x, arm.shoulder.y);
  ctx2d.lineTo(arm.elbow.x, arm.elbow.y);
  ctx2d.lineTo(arm.hand.x, arm.hand.y);
  ctx2d.stroke();

  ctx2d.fillStyle = JUGGLER_FILL;
  ctx2d.lineWidth = Math.max(1.4, 2.0 * scale);
  ctx2d.beginPath();
  ctx2d.arc(arm.hand.x, arm.hand.y, Math.max(2.6, 4.5 * scale), 0, 2 * Math.PI);
  ctx2d.fill();
  ctx2d.stroke();
}

function drawJuggler(ctx2d, t, metrics) {
  const leftWorld = leftRhythm
    ? evaluateHandWorld(leftRhythm.handEvents, period, t, THROW_X[true], CATCH_X[true])
    : { x: (THROW_X[true] + CATCH_X[true]) / 2, y: 0 };
  const rightWorld = rightRhythm
    ? evaluateHandWorld(rightRhythm.handEvents, period, t, THROW_X[false], CATCH_X[false])
    : { x: (THROW_X[false] + CATCH_X[false]) / 2, y: 0 };

  const leftHand = worldToScreen(leftWorld.x, leftWorld.y, metrics, { useHandScale: true });
  const rightHand = worldToScreen(rightWorld.x, rightWorld.y, metrics, { useHandScale: true });

  const pose = computeJugglerPose(
    leftHand,
    rightHand,
    metrics.handLineY,
    metrics.canvasWidth,
    metrics.canvasHeight,
    1
  );
  const s = pose.scale;
  const cx = pose.collar.x;
  const hipW = pose.rightHip.x - cx;
  const bottomY = metrics.canvasHeight + 4;
  const innerLegHalfGap = 5 * s;

  ctx2d.save();
  ctx2d.lineCap = 'round';
  ctx2d.lineJoin = 'round';
  ctx2d.strokeStyle = JUGGLER_STROKE;

  // Neck
  ctx2d.lineWidth = Math.max(2.0, 3.5 * s);
  ctx2d.beginPath();
  ctx2d.moveTo(pose.neckTop.x, pose.neckTop.y);
  ctx2d.lineTo(pose.collar.x, pose.collar.y + 4 * s);
  ctx2d.stroke();

  // Torso with waist, hips, and upper legs
  ctx2d.fillStyle = JUGGLER_FILL;
  ctx2d.lineWidth = Math.max(1.8, 3.0 * s);
  ctx2d.beginPath();
  ctx2d.moveTo(cx - hipW * 1.02, bottomY);
  ctx2d.lineTo(pose.leftHip.x, pose.leftHip.y);
  ctx2d.quadraticCurveTo(pose.leftWaist.x, pose.leftWaist.y + 4 * s, pose.leftWaist.x, pose.leftWaist.y);
  ctx2d.quadraticCurveTo(
    pose.leftShoulder.x + 2 * s,
    (pose.leftShoulder.y + pose.leftWaist.y) / 2,
    pose.leftShoulder.x,
    pose.leftShoulder.y
  );
  ctx2d.quadraticCurveTo(pose.leftShoulder.x, pose.collar.y, cx - 10 * s, pose.collar.y);
  ctx2d.lineTo(cx + 10 * s, pose.collar.y);
  ctx2d.quadraticCurveTo(pose.rightShoulder.x, pose.collar.y, pose.rightShoulder.x, pose.rightShoulder.y);
  ctx2d.quadraticCurveTo(
    pose.rightShoulder.x - 2 * s,
    (pose.rightShoulder.y + pose.rightWaist.y) / 2,
    pose.rightWaist.x,
    pose.rightWaist.y
  );
  ctx2d.quadraticCurveTo(pose.rightWaist.x, pose.rightWaist.y + 4 * s, pose.rightHip.x, pose.rightHip.y);
  ctx2d.lineTo(cx + hipW * 1.02, bottomY);
  ctx2d.lineTo(cx + innerLegHalfGap, bottomY);
  ctx2d.lineTo(pose.crotch.x, pose.crotch.y);
  ctx2d.lineTo(cx - innerLegHalfGap, bottomY);
  ctx2d.closePath();
  ctx2d.fill();
  ctx2d.stroke();

  // Head
  ctx2d.fillStyle = JUGGLER_FILL;
  ctx2d.lineWidth = Math.max(1.8, 3.0 * s);
  ctx2d.beginPath();
  ctx2d.arc(pose.headCenter.x, pose.headCenter.y, pose.headRadius, 0, 2 * Math.PI);
  ctx2d.fill();
  ctx2d.stroke();

  // 3D-IK arms
  drawArm(ctx2d, pose.leftArm, s);
  drawArm(ctx2d, pose.rightArm, s);

  ctx2d.restore();
}

export function applyColors(mode = colorMode) {
  colorMode = mode;
  if (colorMode === 'by_hand') {
    for (const ball of leftBalls) {
      ball.color = LEFT_HAND_COLOR;
    }
    for (const ball of rightBalls) {
      ball.color = RIGHT_HAND_COLOR;
    }
  } else {
    const total = leftBalls.length + rightBalls.length;
    const picked = pickDistinctColors(total, { randomize: true });
    for (let i = 0; i < leftBalls.length; i++) {
      leftBalls[i].color = picked[i];
    }
    for (let i = 0; i < rightBalls.length; i++) {
      rightBalls[i].color = picked[leftBalls.length + i];
    }
  }
  renderFrame();
}

export function setPattern(leftBeats, rightBeats, measurePeriod, leftCount = 2, rightCount = 2, mode = colorMode) {
  period = measurePeriod;
  const avgBeats = Math.max(1, (leftBeats.length + rightBeats.length) / 2);
  beatUnitScale = (measurePeriod / avgBeats) / REF_AVG_BEAT_GAP;
  leftRhythm = buildHandRhythm(leftBeats, measurePeriod, leftCount);
  rightRhythm = buildHandRhythm(rightBeats, measurePeriod, rightCount);
  maxFlightDur = Math.max(leftRhythm.maxFlightDur, rightRhythm.maxFlightDur);

  leftBalls = leftRhythm.ballTracks.map(track => ({
    track,
    tossX: THROW_X[true],
    catchX: CATCH_X[true],
    color: LEFT_HAND_COLOR,
  }));
  rightBalls = rightRhythm.ballTracks.map(track => ({
    track,
    tossX: THROW_X[false],
    catchX: CATCH_X[false],
    color: RIGHT_HAND_COLOR,
  }));

  keyframeCount = 0;
  applyColors(mode);
  pushAudioSync();
}

export function resizeCanvas() {
  if (!canvasEl || !ctx) {
    return;
  }
  const dpr = window.devicePixelRatio || 1;
  logicalWidth = canvasEl.clientWidth || 350;
  logicalHeight = canvasEl.clientHeight || 600;
  canvasEl.width = Math.round(logicalWidth * dpr);
  canvasEl.height = Math.round(logicalHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  cachedMetrics = computeSceneMetrics(logicalWidth, logicalHeight);
  renderFrame();
}

export function startAnimation(canvas) {
  canvasEl = canvas || document.getElementById('canvas');
  if (!canvasEl) {
    return;
  }
  ctx = canvasEl.getContext('2d');
  resizeCanvas();
  if (!resizeBound) {
    window.addEventListener('resize', resizeCanvas);
    resizeBound = true;
  }
  if (rafId !== null) {
    window.cancelAnimationFrame(rafId);
  }
  lastDrawTime = null;
  rafId = window.requestAnimationFrame(draw);
}

function drawBallsList(ctx2d, list, t, metrics) {
  for (const ball of list) {
    const pos = evaluateBallWorld(ball.track, t, ball.tossX, ball.catchX, maxFlightDur);
    const { x, y } = worldToScreen(pos.x, pos.y, metrics);
    ctx2d.fillStyle = ball.color;
    ctx2d.beginPath();
    ctx2d.arc(x, y, metrics.radius, 0, 2 * Math.PI);
    ctx2d.fill();
  }
}

export function renderFrame() {
  if (!ctx) {
    return;
  }
  ctx.clearRect(0, 0, logicalWidth, logicalHeight);
  drawJuggler(ctx, keyframeCount, cachedMetrics);
  drawBallsList(ctx, leftBalls, keyframeCount, cachedMetrics);
  drawBallsList(ctx, rightBalls, keyframeCount, cachedMetrics);

  if (period > 0 && onFrameCallback) {
    const curPhase = mod(keyframeCount, period);
    onFrameCallback(curPhase, period);
  }
}

function draw(timestamp) {
  if (lastDrawTime === null) {
    lastDrawTime = timestamp;
  }
  const delta = Math.min(timestamp - lastDrawTime, 100);
  lastDrawTime = timestamp;

  const syncedBeatTime = getSyncedBeatTime();
  if (syncedBeatTime !== null) {
    keyframeCount = syncedBeatTime;
  } else {
    keyframeCount += (delta * pace / 16) * beatUnitScale;
  }

  renderFrame();
  rafId = window.requestAnimationFrame(draw);
}
