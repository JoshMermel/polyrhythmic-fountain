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

  it('always generates valid non-empty arhythmic patterns', () => {
    for (let i = 0; i < 200; i++) {
      const { left, right, period } = generateRandomArhythmic();
      assert.ok(left.length >= 1 && right.length >= 1);
      assert.equal(parseBeatList(left.join(','), period).error, undefined);
      assert.equal(parseBeatList(right.join(','), period).error, undefined);
    }
  });
});
