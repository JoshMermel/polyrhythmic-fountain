import {
  parseBeatList,
  formatBeatList,
  buildRatioPattern,
  generateRandomNiceRatio,
  generateRandomArhythmic,
} from './rhythm.js';
import {
  startAnimation,
  setPattern,
  applyColors,
  setPace,
  setOnFrame,
  getHandColors,
} from './anim.js';
import {
  renderBeatTimeline,
  updateTimelinePlayhead,
} from './timeline.js';
import {
  setSoundEnabled,
  triggerBeatSounds,
} from './sound.js';

let currentLeftBeats = [];
let currentRightBeats = [];
let currentPeriod = 120;
let activeRatioKey = null;

function showError(message) {
  const box = document.getElementById('error');
  document.getElementById('error-text').textContent = message;
  box.hidden = false;
}

function hideError() {
  document.getElementById('error').hidden = true;
}

function setActiveRatioButton(key) {
  activeRatioKey = key;
  for (const btn of document.querySelectorAll('.btn-ratio')) {
    const isMatch = key !== null && btn.dataset.ratio === key;
    btn.classList.toggle('is-active', isMatch);
    btn.setAttribute('aria-pressed', String(isMatch));
  }
}

function formatUrlNumber(n) {
  return String(Number(n.toPrecision(12)));
}

function syncUrlState(leftBeats, rightBeats, period, leftBalls, rightBalls) {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('l', leftBeats.map(formatUrlNumber).join(','));
    url.searchParams.set('r', rightBeats.map(formatUrlNumber).join(','));
    url.searchParams.set('p', formatUrlNumber(period));
    if (leftBalls !== 2) {
      url.searchParams.set('lb', String(leftBalls));
    } else {
      url.searchParams.delete('lb');
    }
    if (rightBalls !== 2) {
      url.searchParams.set('rb', String(rightBalls));
    } else {
      url.searchParams.delete('rb');
    }
    const next = url.pathname + url.search + url.hash;
    const cur = window.location.pathname + window.location.search + window.location.hash;
    if (next !== cur) {
      window.history.replaceState(null, '', next);
    }
  } catch {
    // Ignore history errors in restricted origins.
  }
}

function getColorMode() {
  return document.getElementById('by_hand').checked ? 'by_hand' : 'per_ball';
}

function parseHandBallCount(id, label) {
  const raw = document.getElementById(id).value.trim();
  if (!/^\d+$/.test(raw)) {
    return { error: `${label} objects must be a whole number from 1 to 6.` };
  }
  const n = parseInt(raw, 10);
  if (n < 1 || n > 6) {
    return { error: `${label} objects must be between 1 and 6.` };
  }
  return { count: n };
}

function refreshTimeline() {
  const { left, right } = getHandColors();
  renderBeatTimeline(
    document.getElementById('beat-timeline'),
    currentLeftBeats,
    currentRightBeats,
    currentPeriod,
    left,
    right
  );
}

function applyParsedPattern(leftBeats, rightBeats, period, ratioKey = null) {
  const lb = parseHandBallCount('left_balls', 'Left hand');
  if (lb.error) {
    showError(lb.error);
    return;
  }
  const rb = parseHandBallCount('right_balls', 'Right hand');
  if (rb.error) {
    showError(rb.error);
    return;
  }

  hideError();
  currentLeftBeats = leftBeats;
  currentRightBeats = rightBeats;
  currentPeriod = period;

  setPattern(leftBeats, rightBeats, period, lb.count, rb.count, getColorMode());
  setActiveRatioButton(ratioKey);
  refreshTimeline();
  syncUrlState(leftBeats, rightBeats, period, lb.count, rb.count);
}

function detectRatioKey(leftBeats, rightBeats, period) {
  const l = leftBeats.length;
  const r = rightBeats.length;
  if (l < 1 || l > 6 || r < 1 || r > 6 || l === r) {
    return null;
  }
  const matchesEvenly = (beats, count) => beats.every((b, i) => Math.abs(b - (period * i) / count) < 1e-3);
  return matchesEvenly(leftBeats, l) && matchesEvenly(rightBeats, r) ? `${l}:${r}` : null;
}

function updateFromInputs({ preserveRatio = false } = {}) {
  const periodRaw = document.getElementById('period').value.trim();
  const period = Number(periodRaw);
  if (!periodRaw || !Number.isFinite(period)) {
    showError(`Failed to parse measure length '${periodRaw}' as a number.`);
    return;
  }
  if (period <= 0) {
    showError('Measure length must be greater than 0.');
    return;
  }

  const leftParsed = parseBeatList(document.getElementById('left').value, period, 'Left hand');
  if (leftParsed.error) {
    showError(leftParsed.error);
    return;
  }

  const rightParsed = parseBeatList(document.getElementById('right').value, period, 'Right hand');
  if (rightParsed.error) {
    showError(rightParsed.error);
    return;
  }

  const ratioKey = preserveRatio
    ? activeRatioKey
    : detectRatioKey(leftParsed.beats, rightParsed.beats, period);
  applyParsedPattern(leftParsed.beats, rightParsed.beats, period, ratioKey);
}

function loadPatternIntoInputs(leftBeats, rightBeats, period, ratioKey = null) {
  document.getElementById('left').value = formatBeatList(leftBeats);
  document.getElementById('right').value = formatBeatList(rightBeats);
  document.getElementById('period').value = String(period);
  applyParsedPattern(leftBeats, rightBeats, period, ratioKey);
}

function loadRatio(l, r) {
  const { left, right, period } = buildRatioPattern(l, r);
  loadPatternIntoInputs(left, right, period, `${l}:${r}`);
}

function loadRandomNice() {
  const { l, r, left, right, period } = generateRandomNiceRatio();
  loadPatternIntoInputs(left, right, period, `${l}:${r}`);
}

function loadRandomArhythmic() {
  const { left, right, period } = generateRandomArhythmic();
  loadPatternIntoInputs(left, right, period, null);
}

function buildRatioGrid() {
  const grid = document.getElementById('ratio-grid');
  grid.replaceChildren();
  for (let l = 1; l <= 6; l++) {
    for (let r = 1; r <= 6; r++) {
      if (l === r) {
        const empty = document.createElement('span');
        empty.className = 'ratio-cell-empty';
        empty.textContent = '\u00b7';
        empty.setAttribute('aria-hidden', 'true');
        grid.appendChild(empty);
      } else {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-ratio';
        btn.dataset.ratio = `${l}:${r}`;
        btn.textContent = `${l}:${r}`;
        btn.setAttribute('aria-pressed', 'false');
        btn.addEventListener('click', () => loadRatio(l, r));
        grid.appendChild(btn);
      }
    }
  }
}

function tryLoadFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const hasUrlPattern = params.has('l') || params.has('r') || params.has('p');
  if (!hasUrlPattern) {
    return false;
  }

  const lRaw = params.get('l') ?? '';
  const rRaw = params.get('r') ?? '';
  const pRaw = params.get('p') ?? '';
  document.getElementById('left').value = lRaw;
  document.getElementById('right').value = rRaw;
  document.getElementById('period').value = pRaw;
  if (params.has('lb')) {
    document.getElementById('left_balls').value = params.get('lb');
  }
  if (params.has('rb')) {
    document.getElementById('right_balls').value = params.get('rb');
  }

  const period = Number(pRaw.trim());
  if (!pRaw.trim() || !Number.isFinite(period)) {
    showError(`Failed to parse measure length '${pRaw}' from URL as a number.`);
    return true;
  }
  if (period <= 0) {
    showError('Measure length in URL must be greater than 0.');
    return true;
  }
  const lp = parseBeatList(lRaw, period, 'Left hand');
  if (lp.error) {
    showError(lp.error);
    return true;
  }
  const rp = parseBeatList(rRaw, period, 'Right hand');
  if (rp.error) {
    showError(rp.error);
    return true;
  }
  applyParsedPattern(lp.beats, rp.beats, period, detectRatioKey(lp.beats, rp.beats, period));
  return true;
}

function initApp() {
  buildRatioGrid();

  document.getElementById('random-nice').addEventListener('click', loadRandomNice);
  document.getElementById('random-arhythmic').addEventListener('click', loadRandomArhythmic);

  for (const id of ['left', 'right', 'period']) {
    document.getElementById(id).addEventListener('change', () => updateFromInputs());
  }
  for (const id of ['left_balls', 'right_balls']) {
    document.getElementById(id).addEventListener('change', () => updateFromInputs({ preserveRatio: true }));
  }

  for (const radio of document.querySelectorAll('input[name="colors"]')) {
    radio.addEventListener('change', () => {
      applyColors(getColorMode());
      refreshTimeline();
    });
  }

  const soundToggle = document.getElementById('sound_toggle');
  soundToggle.addEventListener('change', () => {
    setSoundEnabled(soundToggle.checked);
  });

  const speedSlider = document.getElementById('animation_speed');
  const speedValue = document.getElementById('speed-value');
  const syncSpeed = () => {
    const val = Number(speedSlider.value);
    speedValue.textContent = String(val);
    setPace(val / 10);
  };
  speedSlider.addEventListener('input', syncSpeed);
  syncSpeed();

  setOnFrame((prevPhase, curPhase, period) => {
    updateTimelinePlayhead(curPhase, period);
    triggerBeatSounds(currentLeftBeats, currentRightBeats, prevPhase, curPhase);
  });

  if (!tryLoadFromUrl()) {
    loadRandomNice();
  }

  startAnimation(document.getElementById('canvas'));

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
