import { mod, randInt, lcm } from './utils.js';

export const DWELL_FRACTION = 0.14;
export const MAX_GAP_DWELL_FRACTION = 0.55;
export const DWELL_DEPTH = 3.8; // world units (consistent with juggler.js scale)

// Parses and validates a comma- or whitespace-separated list of beat times in [0, period).
// Returns `{ beats }` or `{ error }`.
export function parseBeatList(raw, period, handLabel = 'Hand') {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) {
    return { error: `${handLabel} beats cannot be empty.` };
  }
  const parts = trimmed.split(/[\s,]+/).filter(Boolean);
  if (parts.length === 0) {
    return { error: `${handLabel} beats cannot be empty.` };
  }

  const beats = [];
  let prev = -Infinity;
  for (const part of parts) {
    const val = Number(part);
    if (!Number.isFinite(val)) {
      return { error: `Failed to parse '${part}' as a number in ${handLabel.toLowerCase()} beats.` };
    }
    if (val < 0) {
      return { error: `${handLabel} beats must be 0 or greater.` };
    }
    if (val >= period) {
      return { error: `${handLabel} beat ${val} must be strictly less than measure length (${period}).` };
    }
    if (val <= prev) {
      return { error: `${handLabel} beats must be strictly increasing (duplicate or out-of-order '${part}').` };
    }
    beats.push(val);
    prev = val;
  }

  return { beats };
}

// Formats a beat sequence concisely without losing significant digits on fractional beats.
export function formatBeatList(beats) {
  return beats.map(b => String(Number(b.toPrecision(10)))).join(', ');
}

// Generates a clean polyrhythmic ratio preset (l beats in left hand, r beats in right hand).
export function buildRatioPattern(l, r) {
  const base = lcm(l, r);
  let period = base * 10;
  while (period < 120) {
    period += base * 10;
  }
  const left = [];
  for (let i = 0; i < l; i++) {
    left.push((period * i) / l);
  }
  const right = [];
  for (let i = 0; i < r; i++) {
    right.push((period * i) / r);
  }
  return { left, right, period };
}

export function generateRandomNiceRatio() {
  const l = randInt(2, 6);
  let r = randInt(2, 5);
  if (r >= l) {
    r += 1;
  }
  return { l, r, ...buildRatioPattern(l, r) };
}

function randomBeatSeq(minSpacing, period) {
  const seq = [];
  const firstMax = Math.max(0, Math.min(period - 1, 40));
  const first = randInt(0, firstMax);
  seq.push(first);
  const maxLast = first + period - minSpacing;
  while (true) {
    const last = seq[seq.length - 1];
    const nextMin = last + minSpacing;
    if (nextMin > maxLast || nextMin >= period) {
      break;
    }
    const nextMax = Math.min(period - 1, maxLast, nextMin + 95);
    seq.push(randInt(nextMin, nextMax));
  }
  return seq;
}

export function generateRandomArhythmic() {
  const period = randInt(120, 360);
  const left = randomBeatSeq(30, period);
  const right = randomBeatSeq(30, period);
  return { left, right, period };
}

// Binary search returning the enclosing throw interval `{ idx, upTime, downTime }`
// for wrapped time `t` in [0, cyclePeriod) over sorted `times`.
export function findThrowInterval(t, times, cyclePeriod) {
  const n = times.length;
  // Find largest index i with times[i] <= t
  let lo = 0;
  let hi = n - 1;
  let upIdx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (times[mid] <= t) {
      upIdx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  if (upIdx === -1) {
    return {
      upIdx: n - 1,
      downIdx: 0,
      upTime: times[n - 1] - cyclePeriod,
      downTime: times[0],
    };
  }
  if (upIdx === n - 1) {
    return {
      upIdx: n - 1,
      downIdx: 0,
      upTime: times[n - 1],
      downTime: times[0] + cyclePeriod,
    };
  }
  return {
    upIdx,
    downIdx: upIdx + 1,
    upTime: times[upIdx],
    downTime: times[upIdx + 1],
  };
}

// Builds exact per-ball tracks AND the synchronized hand throw schedule for a single hand
// juggling `numBalls` balls on beat sequence `beats` repeating every `period`.
// Works cleanly for ANY `beats.length >= 1` (including 1-beat presets like 1/3!) and ANY `numBalls >= 1`.
export function buildHandRhythm(beats, period, numBalls = 2) {
  const n = beats.length;
  const k = Math.max(1, numBalls);

  // Compute exact dwell duration for each beat i in [0, n):
  // Ball arriving at beat i was thrown `k` beats earlier; clamp dwell to at most
  // MAX_GAP_DWELL_FRACTION of the gap since beat i-1 so arhythmic double-taps never overlap.
  const handEvents = new Array(n);
  let maxFlightDur = 0;

  for (let i = 0; i < n; i++) {
    const prevBeatIdx = i - 1;
    const prevBeatTime = prevBeatIdx >= 0 ? beats[prevBeatIdx] : beats[n - 1] - period;
    const gapSincePrev = beats[i] - prevBeatTime;

    const srcIdxRaw = i - k;
    const wrapsBack = Math.floor(srcIdxRaw / n); // <= 0
    const srcIdx = mod(srcIdxRaw, n);
    const srcTime = beats[srcIdx] + wrapsBack * period;
    const throwDur = beats[i] - srcTime;

    const dwellDur = Math.min(throwDur * DWELL_FRACTION, gapSincePrev * MAX_GAP_DWELL_FRACTION);
    const flightDur = Math.max(0, throwDur - dwellDur);
    if (flightDur > maxFlightDur) {
      maxFlightDur = flightDur;
    }

    handEvents[i] = {
      time: beats[i],
      throwDur,
      dwellDur,
      flightDur,
      gapSincePrev,
    };
  }

  // Partition the periodic sequence into `k` individual ball tracks over `totalBeats = lcm(n, k)`.
  const totalBeats = lcm(n, k);
  const numMeasures = totalBeats / n;
  const cyclePeriod = numMeasures * period;

  const ballTracks = [];
  for (let b = 0; b < k; b++) {
    const times = [];
    const dwellDurs = [];
    for (let step = b; step < totalBeats; step += k) {
      const measure = Math.floor(step / n);
      const beatIdx = step % n;
      times.push(beats[beatIdx] + measure * period);
      dwellDurs.push(handEvents[beatIdx].dwellDur);
    }
    ballTracks.push({
      times,
      dwellDurs,
      cyclePeriod,
    });
  }

  return {
    beats: Array.from(beats),
    period,
    numBalls: k,
    handEvents,
    ballTracks,
    maxFlightDur,
  };
}

// Evaluates a ball's world-space (x, y) at `time` where y=0 is the hand line,
// y>0 is parabolic flight (peak proportional to flightDur^2), and y<0 is dwell scoop.
export function evaluateBallWorld(track, time, tossX, catchX, maxFlightDur) {
  const t = mod(time, track.cyclePeriod);
  const { downIdx, upTime, downTime } = findThrowInterval(t, track.times, track.cyclePeriod);
  const dwellDur = track.dwellDurs[downIdx];
  const throwDur = downTime - upTime;
  const eps = Math.max(1e-12 * track.cyclePeriod, Number.EPSILON);
  const flightDur = Math.max(eps, throwDur - dwellDur);
  const elapsed = t - upTime;

  if (elapsed < flightDur) {
    // Parabolic flight from tossX to catchX
    const u = elapsed / flightDur;
    const x = tossX + (catchX - tossX) * u;
    const norm = maxFlightDur > 0 ? flightDur / maxFlightDur : 1;
    const peakY = norm * norm; // normalized in (0, 1] for exact physics height ratios
    const y = peakY * 4 * u * (1 - u);
    return { x, y, phase: 'flight' };
  }

  // Dwell scoop from catchX back to tossX (identical to hand trajectory!)
  const u = dwellDur > 0 ? Math.min(1, Math.max(0, (elapsed - flightDur) / dwellDur)) : 1;
  const x = catchX + (tossX - catchX) * u;
  const y = -DWELL_DEPTH * 4 * u * (1 - u);
  return { x, y, phase: 'dwell' };
}

// Evaluates a hand's world-space (x, y) at `time`, locked identically to the ball during
// every dwell and sweeping smoothly along a follow-through oval between release and catch.
export function evaluateHandWorld(handEvents, period, time, tossX, catchX) {
  const restX = (tossX + catchX) / 2;
  if (!handEvents || handEvents.length === 0 || period <= 0) {
    return { x: restX, y: 0, phase: 'idle' };
  }

  const t = mod(time, period);
  const n = handEvents.length;

  // Binary search for first event strictly after t.
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (handEvents[mid].time <= t) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }

  let nextEvent, nextTime, prevTime;
  if (lo < n) {
    nextEvent = handEvents[lo];
    nextTime = nextEvent.time;
    const prevIdx = (lo - 1 + n) % n;
    prevTime = lo === 0 ? handEvents[prevIdx].time - period : handEvents[prevIdx].time;
  } else {
    nextEvent = handEvents[0];
    nextTime = nextEvent.time + period;
    prevTime = handEvents[n - 1].time;
  }

  const timeUntilNext = nextTime - t;
  const eps = Math.max(1e-12 * period, Number.EPSILON);

  // Phase 1: Dwell — matches evaluateBallWorld identically!
  if (timeUntilNext <= nextEvent.dwellDur) {
    const u = nextEvent.dwellDur > 0
      ? Math.min(1, Math.max(0, (nextEvent.dwellDur - timeUntilNext) / nextEvent.dwellDur))
      : 1;
    const x = catchX + (tossX - catchX) * u;
    const y = -DWELL_DEPTH * 4 * u * (1 - u);
    return { x, y, phase: 'dwell' };
  }

  // Phase 2: Empty-hand return from tossX back to catchX
  const nextCatchTime = nextTime - nextEvent.dwellDur;
  const gap = nextCatchTime - prevTime;
  if (gap <= eps) {
    return { x: catchX, y: 0, phase: 'wait' };
  }

  const elapsed = t - prevTime;
  const u = Math.min(1, Math.max(0, elapsed / gap));
  const s = 0.5 - 0.5 * Math.cos(Math.PI * u);
  const x = tossX + (catchX - tossX) * s;
  const arcHeight = 2.6;
  const y = arcHeight * Math.sin(Math.PI * u);
  return { x, y, phase: 'return' };
}
