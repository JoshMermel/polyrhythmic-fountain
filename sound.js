// Zero-dependency Web Audio polyrhythm lookahead click scheduler (muted by default).
// Plays a crisp musical fifth (E4 left / B4 right) scheduled directly on the Web Audio
// hardware clock so clicks remain sample-accurate across frame drops and background tabs.

const LOOKAHEAD_SEC = 0.12;
const SCHEDULER_INTERVAL_MS = 25;
const LEFT_FREQ = 330;  // E4
const RIGHT_FREQ = 494; // B4

let audioCtx = null;
let enabled = false;
let schedulerTimer = null;

// Shared audio-clock transport state
let leftBeats = [];
let rightBeats = [];
let period = 120;
let unitsPerSec = 62.5;
let anchorAudioTime = 0;
let anchorBeatTime = 0;
let scheduledUpToBeatTime = 0;

// Pure helper: returns all beat timestamps t in [startBeatTime, endBeatTime) for a sorted
// beat array `beats` in [0, measurePeriod). Works across arbitrary measure wraps.
export function collectScheduledClicks(beats, measurePeriod, startBeatTime, endBeatTime) {
  if (!beats || beats.length === 0 || measurePeriod <= 0 || endBeatTime <= startBeatTime) {
    return [];
  }
  const results = [];
  const startMeasure = Math.floor(startBeatTime / measurePeriod);
  const endMeasure = Math.floor(endBeatTime / measurePeriod);
  for (let m = startMeasure; m <= endMeasure; m++) {
    const base = m * measurePeriod;
    for (let i = 0; i < beats.length; i++) {
      const t = base + beats[i];
      if (t >= startBeatTime && t < endBeatTime) {
        results.push(t);
      }
    }
  }
  return results;
}

function scheduleClickAt(freq, audioTime) {
  if (!audioCtx || audioCtx.state !== 'running') {
    return;
  }
  const when = Math.max(audioCtx.currentTime, audioTime);
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();

  osc.type = 'triangle';
  osc.frequency.setValueAtTime(freq, when);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.65, when + 0.045);

  gain.gain.setValueAtTime(0.001, when);
  gain.gain.linearRampToValueAtTime(0.14, when + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0008, when + 0.055);

  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(when);
  osc.stop(when + 0.06);
}

function runSchedulerTick() {
  if (!enabled || !audioCtx || audioCtx.state !== 'running' || period <= 0 || unitsPerSec <= 0) {
    return;
  }
  const now = audioCtx.currentTime;
  const currentBeat = anchorBeatTime + (now - anchorAudioTime) * unitsPerSec;
  const horizonBeat = anchorBeatTime + (now + LOOKAHEAD_SEC - anchorAudioTime) * unitsPerSec;

  // If the tab slept long enough that scheduledUpToBeatTime fell well behind now, catch up cleanly.
  if (scheduledUpToBeatTime < currentBeat) {
    scheduledUpToBeatTime = currentBeat;
  }
  if (horizonBeat <= scheduledUpToBeatTime) {
    return;
  }

  const leftTimes = collectScheduledClicks(leftBeats, period, scheduledUpToBeatTime, horizonBeat);
  const rightTimes = collectScheduledClicks(rightBeats, period, scheduledUpToBeatTime, horizonBeat);

  for (const bt of leftTimes) {
    scheduleClickAt(LEFT_FREQ, anchorAudioTime + (bt - anchorBeatTime) / unitsPerSec);
  }
  for (const bt of rightTimes) {
    scheduleClickAt(RIGHT_FREQ, anchorAudioTime + (bt - anchorBeatTime) / unitsPerSec);
  }

  scheduledUpToBeatTime = horizonBeat;
}

function startSchedulerLoop() {
  if (schedulerTimer === null && typeof window !== 'undefined') {
    schedulerTimer = window.setInterval(runSchedulerTick, SCHEDULER_INTERVAL_MS);
  }
}

function stopSchedulerLoop() {
  if (schedulerTimer !== null && typeof window !== 'undefined') {
    window.clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}

export function syncAudioClock(currentBeatTime, nextUnitsPerSec, lBeats, rBeats, measurePeriod) {
  leftBeats = lBeats || [];
  rightBeats = rBeats || [];
  period = measurePeriod;
  unitsPerSec = nextUnitsPerSec;
  anchorBeatTime = currentBeatTime;
  if (audioCtx) {
    anchorAudioTime = audioCtx.currentTime;
  }
  scheduledUpToBeatTime = currentBeatTime;

  if (enabled) {
    startSchedulerLoop();
    runSchedulerTick();
  } else {
    stopSchedulerLoop();
  }
}

export function setSoundEnabled(on, currentBeatTime = anchorBeatTime) {
  enabled = Boolean(on);
  if (enabled && typeof window !== 'undefined') {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (AudioCtor && !audioCtx) {
      audioCtx = new AudioCtor();
    }
    if (audioCtx) {
      anchorBeatTime = currentBeatTime;
      anchorAudioTime = audioCtx.currentTime;
      scheduledUpToBeatTime = currentBeatTime;
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().then(() => {
          if (enabled && audioCtx) {
            anchorAudioTime = audioCtx.currentTime;
            scheduledUpToBeatTime = anchorBeatTime;
            runSchedulerTick();
          }
        }).catch(() => {});
      }
    }
    startSchedulerLoop();
    runSchedulerTick();
  } else {
    stopSchedulerLoop();
  }
}

// Returns the authoritative beat time driven by the Web Audio hardware clock when sound
// is active, or `null` when muted so requestAnimationFrame drives time.
export function getSyncedBeatTime() {
  if (!enabled || !audioCtx || audioCtx.state !== 'running' || unitsPerSec <= 0) {
    return null;
  }
  return anchorBeatTime + (audioCtx.currentTime - anchorAudioTime) * unitsPerSec;
}
