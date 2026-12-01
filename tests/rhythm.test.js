import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseBeatList,
  buildRatioPattern,
  generateRandomArhythmic,
  findThrowInterval,
  buildHandRhythm,
  evaluateBallWorld,
  evaluateHandWorld,
} from '../rhythm.js';
import { THROW_X, CATCH_X } from '../juggler.js';
import {
  validateRhythmInputs,
  serializeUrlParams,
  parseUrlPatternParams,
  detectRatioKey,
} from '../state_io.js';
import { collectScheduledClicks } from '../sound.js';

describe('rhythm.js parsing and presets', () => {
  it('validates beat lists cleanly and rejects empty, negative, duplicate, or out-of-range beats', () => {
    assert.deepEqual(parseBeatList('0, 40, 80', 120), { beats: [0, 40, 80] });
    assert.deepEqual(parseBeatList('0 30 60 90', 120), { beats: [0, 30, 60, 90] });
    assert.ok(parseBeatList('', 120).error);
    assert.ok(parseBeatList('0, -5, 40', 120).error);
    assert.ok(parseBeatList('0, 40, 40', 120).error);
    assert.ok(parseBeatList('0, 80, 40', 120).error);
    assert.ok(parseBeatList('0, 120', 120).error);
    assert.ok(parseBeatList('0, abc', 120).error);
  });

  it('builds finite rhythms for all 30 preset ratios including 1:N and N:1', () => {
    for (let l = 1; l <= 6; l++) {
      for (let r = 1; r <= 6; r++) {
        if (l === r) continue;
        const { left, right, period } = buildRatioPattern(l, r);
        assert.equal(left.length, l);
        assert.equal(right.length, r);
        const lr = buildHandRhythm(left, period, 2);
        const rr = buildHandRhythm(right, period, 2);
        assert.ok(Number.isFinite(lr.maxFlightDur) && lr.maxFlightDur > 0, `Bad maxFlightDur for ${l}:${r} left`);
        assert.ok(Number.isFinite(rr.maxFlightDur) && rr.maxFlightDur > 0, `Bad maxFlightDur for ${l}:${r} right`);
        assert.equal(lr.ballTracks.length, 2);
        assert.equal(rr.ballTracks.length, 2);
      }
    }
  });

  it('supports arbitrary ball counts per hand (1..5) and does not mutate input arrays', () => {
    const input = [0, 30, 90];
    const snapshot = input.slice();
    for (let balls = 1; balls <= 5; balls++) {
      const r = buildHandRhythm(input, 120, balls);
      assert.deepEqual(input, snapshot);
      assert.equal(r.ballTracks.length, balls);
      assert.ok(Number.isFinite(r.maxFlightDur) && r.maxFlightDur > 0);
    }
  });

  it('binary-searches throw intervals accurately around wrap boundaries', () => {
    const times = [10, 50, 90];
    const period = 120;
    const beforeFirst = findThrowInterval(5, times, period);
    assert.equal(beforeFirst.upTime, -30);
    assert.equal(beforeFirst.downTime, 10);

    const exactFirst = findThrowInterval(10, times, period);
    assert.equal(exactFirst.upTime, 10);
    assert.equal(exactFirst.downTime, 50);

    const afterLast = findThrowInterval(100, times, period);
    assert.equal(afterLast.upTime, 90);
    assert.equal(afterLast.downTime, 130);
  });

  it('locks hand to ball during every dwell for both polyrhythms and tight arhythmic double-taps', () => {
    const scenarios = [
      { beats: [0, 40, 80], period: 120, numBalls: 2 },          // 3-beat even
      { beats: [0], period: 120, numBalls: 2 },                  // 1:N slow hand
      { beats: [0, 4, 110], period: 120, numBalls: 2 },          // tight arhythmic double-tap
      { beats: [0, 24, 48, 72, 96], period: 120, numBalls: 3 },  // 5-beat 3-in-1-hand
    ];

    for (const sc of scenarios) {
      const r = buildHandRhythm(sc.beats, sc.period, sc.numBalls);
      let checkedDwells = 0;
      const totalDuration = r.ballTracks[0].cyclePeriod;
      for (let step = 0; step < 400; step++) {
        const t = (step / 400) * totalDuration;
        const hand = evaluateHandWorld(r.handEvents, sc.period, t, THROW_X[true], CATCH_X[true]);
        for (const track of r.ballTracks) {
          const ball = evaluateBallWorld(track, t, THROW_X[true], CATCH_X[true], r.maxFlightDur);
          if (ball.phase === 'dwell') {
            assert.ok(Math.abs(hand.x - ball.x) < 1e-6, `x mismatch at t=${t}: hand=${hand.x} ball=${ball.x}`);
            assert.ok(Math.abs(hand.y - ball.y) < 1e-6, `y mismatch at t=${t}: hand=${hand.y} ball=${ball.y}`);
            checkedDwells++;
          }
        }
      }
      assert.ok(checkedDwells > 10, `Expected dwell frames for beats=${sc.beats}`);
    }
  });

  it('always generates valid non-empty arhythmic patterns with wrap-around spacing >= 30', () => {
    for (let i = 0; i < 500; i++) {
      const { left, right, period } = generateRandomArhythmic();
      assert.ok(left.length >= 1 && right.length >= 1);
      assert.equal(parseBeatList(left.join(','), period).error, undefined);
      assert.equal(parseBeatList(right.join(','), period).error, undefined);
      for (const seq of [left, right]) {
        for (let j = 1; j < seq.length; j++) {
          assert.ok(seq[j] - seq[j - 1] >= 30, `Internal gap < 30 in ${seq}`);
        }
        const wrapGap = (seq[0] + period) - seq[seq.length - 1];
        assert.ok(wrapGap >= 30, `Wrap gap ${wrapGap} < 30 for seq=${seq}, period=${period}`);
      }
    }
  });

  it('is scale-invariant across arbitrary measure units (e.g. 0,1,2/3 vs 0,40,80/120)', () => {
    const baseBeats = [0, 40, 80];
    const basePeriod = 120;
    const base = buildHandRhythm(baseBeats, basePeriod, 2);

    for (const scale of [1 / 40, 0.001, 10]) {
      const scaledBeats = baseBeats.map(b => b * scale);
      const scaledPeriod = basePeriod * scale;
      const scaled = buildHandRhythm(scaledBeats, scaledPeriod, 2);

      assert.ok(Math.abs(scaled.maxFlightDur - base.maxFlightDur * scale) < 1e-9 * Math.max(1, scale));

      for (let step = 0; step < 50; step++) {
        const phase = step / 50;
        const baseT = phase * base.ballTracks[0].cyclePeriod;
        const scaledT = phase * scaled.ballTracks[0].cyclePeriod;

        const baseBall = evaluateBallWorld(base.ballTracks[0], baseT, THROW_X[true], CATCH_X[true], base.maxFlightDur);
        const scaledBall = evaluateBallWorld(scaled.ballTracks[0], scaledT, THROW_X[true], CATCH_X[true], scaled.maxFlightDur);
        assert.ok(Math.abs(baseBall.x - scaledBall.x) < 1e-9, `x differed at scale=${scale}, phase=${phase}`);
        assert.ok(Math.abs(baseBall.y - scaledBall.y) < 1e-9, `y differed at scale=${scale}, phase=${phase}`);

        const baseHand = evaluateHandWorld(base.handEvents, basePeriod, baseT, THROW_X[true], CATCH_X[true]);
        const scaledHand = evaluateHandWorld(scaled.handEvents, scaledPeriod, scaledT, THROW_X[true], CATCH_X[true]);
        assert.ok(Math.abs(baseHand.x - scaledHand.x) < 1e-9, `hand x differed at scale=${scale}, phase=${phase}`);
        assert.ok(Math.abs(baseHand.y - scaledHand.y) < 1e-9, `hand y differed at scale=${scale}, phase=${phase}`);
      }
    }
  });
});

describe('state_io.js URL load/save & validation', () => {
  it('round-trips high-precision fractional beats through URL params without rounding errors', () => {
    const left = [0, 119.996];
    const right = [0, 0.333333, 60.004];
    const period = 120;
    const params = serializeUrlParams(left, right, period, 3, 2);
    assert.equal(params.get('lb'), '3');
    assert.equal(params.get('rb'), null);

    const parsed = parseUrlPatternParams('?' + params.toString());
    assert.equal(parsed.present, true);
    assert.equal(parsed.error, undefined);
    assert.deepEqual(parsed.leftBeats, left);
    assert.deepEqual(parsed.rightBeats, right);
    assert.equal(parsed.period, period);
    assert.equal(parsed.leftBalls, 3);
    assert.equal(parsed.rightBalls, 2);
  });

  it('reports parse errors on invalid shared URLs instead of ignoring them', () => {
    const bad = parseUrlPatternParams('?l=0,50,200&r=0,60&p=120');
    assert.equal(bad.present, true);
    assert.ok(bad.error);
    assert.equal(bad.raw.leftRaw, '0,50,200');

    const absent = parseUrlPatternParams('');
    assert.equal(absent.present, false);

    assert.equal(detectRatioKey([0, 1, 2], [0, 1.5], 3), '3:2');
    assert.ok(validateRhythmInputs({ leftRaw: '0, 40', rightRaw: '0, 60', periodRaw: '120', leftBallsRaw: '7' }).error);
  });
});

describe('sound.js lookahead beat scheduler', () => {
  it('collects exact beat clicks across measure wraps and multi-measure windows', () => {
    const beats = [0, 40, 80];
    const clicks = collectScheduledClicks(beats, 120, 75, 250);
    assert.deepEqual(clicks, [80, 120, 160, 200, 240]);

    // Boundary inclusivity: [start, end)
    assert.deepEqual(collectScheduledClicks([0, 60], 120, 60, 120), [60]);
    assert.deepEqual(collectScheduledClicks([0, 60], 120, 61, 120), []);
  });
});
