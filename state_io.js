import { parseBeatList } from './rhythm.js';

export function formatUrlNumber(n) {
  return String(Number(n.toPrecision(12)));
}

export function detectRatioKey(leftBeats, rightBeats, period) {
  const l = leftBeats.length;
  const r = rightBeats.length;
  if (l < 1 || l > 6 || r < 1 || r > 6 || l === r) {
    return null;
  }
  const matchesEvenly = (beats, count) =>
    beats.every((b, i) => Math.abs(b - (period * i) / count) < 1e-3 * Math.max(1, period / 120));
  return matchesEvenly(leftBeats, l) && matchesEvenly(rightBeats, r) ? `${l}:${r}` : null;
}

export function parseHandBallCountValue(raw, label) {
  const trimmed = String(raw ?? '').trim();
  if (!/^\d+$/.test(trimmed)) {
    return { error: `${label} objects must be a whole number from 1 to 6.` };
  }
  const n = parseInt(trimmed, 10);
  if (n < 1 || n > 6) {
    return { error: `${label} objects must be between 1 and 6.` };
  }
  return { count: n };
}

export function validateRhythmInputs({ leftRaw, rightRaw, periodRaw, leftBallsRaw = '2', rightBallsRaw = '2' }) {
  const pTrimmed = String(periodRaw ?? '').trim();
  const period = Number(pTrimmed);
  if (!pTrimmed || !Number.isFinite(period)) {
    return { error: `Failed to parse measure length '${periodRaw ?? ''}' as a number.` };
  }
  if (period <= 0) {
    return { error: 'Measure length must be greater than 0.' };
  }

  const lp = parseBeatList(leftRaw, period, 'Left hand');
  if (lp.error) {
    return { error: lp.error };
  }
  const rp = parseBeatList(rightRaw, period, 'Right hand');
  if (rp.error) {
    return { error: rp.error };
  }

  const lb = parseHandBallCountValue(leftBallsRaw, 'Left hand');
  if (lb.error) {
    return { error: lb.error };
  }
  const rb = parseHandBallCountValue(rightBallsRaw, 'Right hand');
  if (rb.error) {
    return { error: rb.error };
  }

  return {
    leftBeats: lp.beats,
    rightBeats: rp.beats,
    period,
    leftBalls: lb.count,
    rightBalls: rb.count,
    ratioKey: detectRatioKey(lp.beats, rp.beats, period),
  };
}

export function serializeUrlParams(leftBeats, rightBeats, period, leftBalls, rightBalls) {
  const params = new URLSearchParams();
  params.set('l', leftBeats.map(formatUrlNumber).join(','));
  params.set('r', rightBeats.map(formatUrlNumber).join(','));
  params.set('p', formatUrlNumber(period));
  if (leftBalls !== 2) {
    params.set('lb', String(leftBalls));
  }
  if (rightBalls !== 2) {
    params.set('rb', String(rightBalls));
  }
  return params;
}

export function parseUrlPatternParams(search) {
  const params = new URLSearchParams(search);
  const hasUrlPattern = params.has('l') || params.has('r') || params.has('p');
  if (!hasUrlPattern) {
    return { present: false };
  }

  const raw = {
    leftRaw: params.get('l') ?? '',
    rightRaw: params.get('r') ?? '',
    periodRaw: params.get('p') ?? '',
    leftBallsRaw: params.has('lb') ? params.get('lb') : '2',
    rightBallsRaw: params.has('rb') ? params.get('rb') : '2',
    hasLb: params.has('lb'),
    hasRb: params.has('rb'),
  };
  const parsed = validateRhythmInputs(raw);
  return { present: true, raw, ...parsed };
}
