export const THROW_X = Object.freeze({ true: -22, false: 22 });
export const CATCH_X = Object.freeze({ true: -64, false: 64 });

function elasticBoneScale(rawDist, baseReach) {
  const softStart = baseReach * 0.72;
  if (rawDist <= softStart) {
    return 1.0;
  }
  const excess = (rawDist - softStart) / baseReach;
  return 1.0 + excess * 0.55;
}

export function solveTwoBoneIK3D(shoulder, target, baseUpperLen, baseForeLen, pole, { elastic = false } = {}) {
  const dx = target.x - shoulder.x;
  const dy = target.y - shoulder.y;
  const dz = target.z - shoulder.z;
  const rawDist = Math.hypot(dx, dy, dz);

  const stretch = elastic ? elasticBoneScale(rawDist, baseUpperLen + baseForeLen) : 1.0;
  const upperLen = baseUpperLen * stretch;
  const foreLen = baseForeLen * stretch;

  const minDist = Math.abs(upperLen - foreLen) + 1e-3;
  const maxDist = upperLen + foreLen - 1e-3;
  const dist = Math.max(minDist, Math.min(maxDist, rawDist));

  let ux, uy, uz;
  if (rawDist > 1e-6) {
    ux = dx / rawDist;
    uy = dy / rawDist;
    uz = dz / rawDist;
  } else {
    ux = 0;
    uy = 1;
    uz = 0;
  }

  const a = (upperLen * upperLen + dist * dist - foreLen * foreLen) / (2 * dist);
  const h = Math.sqrt(Math.max(0, upperLen * upperLen - a * a));

  const dot = pole.x * ux + pole.y * uy + pole.z * uz;
  let vx = pole.x - dot * ux;
  let vy = pole.y - dot * uy;
  let vz = pole.z - dot * uz;
  let vLen = Math.hypot(vx, vy, vz);

  if (vLen < 1e-6) {
    vx = 0;
    vy = 0;
    vz = -1;
    const fDot = vz * uz;
    vx -= fDot * ux;
    vy -= fDot * uy;
    vz -= fDot * uz;
    vLen = Math.hypot(vx, vy, vz) || 1;
  }

  vx /= vLen;
  vy /= vLen;
  vz /= vLen;

  const elbow = {
    x: shoulder.x + a * ux + h * vx,
    y: shoulder.y + a * uy + h * vy,
    z: shoulder.z + a * uz + h * vz,
  };

  const hand = (rawDist >= minDist && rawDist <= maxDist)
    ? { x: target.x, y: target.y, z: target.z }
    : {
        x: shoulder.x + dist * ux,
        y: shoulder.y + dist * uy,
        z: shoulder.z + dist * uz,
      };

  return { shoulder, elbow, hand };
}

export function computeJugglerPose(leftHand, rightHand, handLineY, canvasWidth, canvasHeight, zoom = 1) {
  const scale = (canvasWidth / 350) * zoom;
  const centerX = canvasWidth / 2;

  const crotchY = Math.min(canvasHeight - 16 * scale, handLineY + 20 * scale);
  const hipY = crotchY - 14 * scale;
  const waistY = hipY - 22 * scale;
  const shoulderY = waistY - 76 * scale;
  const shoulderHalfWidth = 39 * scale;
  const waistHalfWidth = 26 * scale;
  const hipHalfWidth = 30 * scale;

  const collar = { x: centerX, y: shoulderY - 5 * scale };
  const leftShoulder = { x: centerX - shoulderHalfWidth, y: shoulderY + 4 * scale, z: 0 };
  const rightShoulder = { x: centerX + shoulderHalfWidth, y: shoulderY + 4 * scale, z: 0 };

  const neckLength = 14 * scale;
  const headRadius = 20 * scale;
  const neckTop = { x: centerX, y: collar.y - neckLength };
  const headCenter = { x: centerX, y: neckTop.y - headRadius };

  const leftWaist = { x: centerX - waistHalfWidth, y: waistY };
  const rightWaist = { x: centerX + waistHalfWidth, y: waistY };
  const pelvis = { x: centerX, y: hipY };
  const leftHip = { x: centerX - hipHalfWidth, y: hipY };
  const rightHip = { x: centerX + hipHalfWidth, y: hipY };
  const crotch = { x: centerX, y: crotchY };

  const clamp = (v, lim) => Math.max(-lim, Math.min(lim, v));
  const leftDy = clamp(leftHand.y - handLineY, 45 * scale);
  const rightDy = clamp(rightHand.y - handLineY, 45 * scale);

  const handZ = 64 * scale;
  const baseUpperLen = 74 * scale;
  const baseForeLen = 78 * scale;

  const leftUpperLen = baseUpperLen + leftDy * 0.42;
  const rightUpperLen = baseUpperLen + rightDy * 0.42;
  const leftForeLen = baseForeLen + Math.max(0, leftDy) * 0.18;
  const rightForeLen = baseForeLen + Math.max(0, rightDy) * 0.18;

  const leftTarget = { x: leftHand.x, y: leftHand.y, z: handZ + leftDy * 0.12 };
  const rightTarget = { x: rightHand.x, y: rightHand.y, z: handZ + rightDy * 0.12 };

  const leftPole = { x: -0.22, y: 1.0, z: -0.40 };
  const rightPole = { x: 0.22, y: 1.0, z: -0.40 };

  const leftArm = solveTwoBoneIK3D(leftShoulder, leftTarget, leftUpperLen, leftForeLen, leftPole, { elastic: true });
  const rightArm = solveTwoBoneIK3D(rightShoulder, rightTarget, rightUpperLen, rightForeLen, rightPole, { elastic: true });

  return {
    scale,
    headCenter,
    headRadius,
    neckTop,
    collar,
    leftShoulder,
    rightShoulder,
    leftWaist,
    rightWaist,
    pelvis,
    leftHip,
    rightHip,
    crotch,
    leftArm,
    rightArm,
  };
}
