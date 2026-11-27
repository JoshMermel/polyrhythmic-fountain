// Zero-dependency Web Audio polyrhythm click synthesizer (muted by default).
// Plays a crisp musical fifth (E4 left / B4 right) in exact sync with throws.
let audioCtx = null;
let enabled = false;

export function setSoundEnabled(on) {
  enabled = Boolean(on);
  if (enabled && typeof window !== 'undefined') {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (AudioCtor && !audioCtx) {
      audioCtx = new AudioCtor();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  }
}

export function isSoundEnabled() {
  return enabled;
}

function playClick(freq) {
  if (!enabled || !audioCtx || audioCtx.state !== 'running') {
    return;
  }
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();

  osc.type = 'triangle';
  osc.frequency.setValueAtTime(freq, now);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.65, now + 0.045);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.14, now + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.055);

  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + 0.06);
}

// Checks if any beat in `beats` (sorted in [0, period)) fell in (prevPhase, curPhase].
function crossedBeat(beats, prevPhase, curPhase) {
  if (!beats || beats.length === 0) {
    return false;
  }
  if (curPhase >= prevPhase) {
    for (let i = 0; i < beats.length; i++) {
      if (beats[i] > prevPhase && beats[i] <= curPhase) {
        return true;
      }
    }
    return false;
  }
  // Wrapped around period boundary
  for (let i = 0; i < beats.length; i++) {
    if (beats[i] > prevPhase || beats[i] <= curPhase) {
      return true;
    }
  }
  return false;
}

export function triggerBeatSounds(leftBeats, rightBeats, prevPhase, curPhase) {
  if (!enabled || prevPhase === null) {
    return;
  }
  if (crossedBeat(leftBeats, prevPhase, curPhase)) {
    playClick(330); // E4 for left hand
  }
  if (crossedBeat(rightBeats, prevPhase, curPhase)) {
    playClick(494); // B4 for right hand (musical fifth)
  }
}
