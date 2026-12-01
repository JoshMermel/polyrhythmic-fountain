import {
  formatBeatList,
  buildRatioPattern,
  generateRandomNiceRatio,
  generateRandomArhythmic,
} from './rhythm.js';
import {
  validateRhythmInputs,
  serializeUrlParams,
  parseUrlPatternParams,
} from './state_io.js';
import {
  startAnimation,
  setPattern,
  applyColors,
  setPace,
  setOnFrame,
  getHandColors,
  getBeatTime,
} from './anim.js';
import {
  renderBeatTimeline,
  updateTimelinePlayhead,
} from './timeline.js';
import { setSoundEnabled } from './sound.js';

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

function syncUrlState(leftBeats, rightBeats, period, leftBalls, rightBalls) {
  try {
    const url = new URL(window.location.href);
    const params = serializeUrlParams(leftBeats, rightBeats, period, leftBalls, rightBalls);
    url.search = params.toString();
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

function applyParsedPattern(leftBeats, rightBeats, period, leftBalls, rightBalls, ratioKey = null) {
  hideError();
  currentLeftBeats = leftBeats;
  currentRightBeats = rightBeats;
  currentPeriod = period;

  setPattern(leftBeats, rightBeats, period, leftBalls, rightBalls, getColorMode());
  setActiveRatioButton(ratioKey);
  refreshTimeline();
  syncUrlState(leftBeats, rightBeats, period, leftBalls, rightBalls);
}

function updateFromInputs({ preserveRatio = false } = {}) {
  const validated = validateRhythmInputs({
    leftRaw: document.getElementById('left').value,
    rightRaw: document.getElementById('right').value,
    periodRaw: document.getElementById('period').value,
    leftBallsRaw: document.getElementById('left_balls').value,
    rightBallsRaw: document.getElementById('right_balls').value,
  });
  if (validated.error) {
    showError(validated.error);
    return;
  }

  const ratioKey = preserveRatio ? activeRatioKey : validated.ratioKey;
  applyParsedPattern(
    validated.leftBeats,
    validated.rightBeats,
    validated.period,
    validated.leftBalls,
    validated.rightBalls,
    ratioKey
  );
}

function loadPatternIntoInputs(leftBeats, rightBeats, period, ratioKey = null) {
  document.getElementById('left').value = formatBeatList(leftBeats);
  document.getElementById('right').value = formatBeatList(rightBeats);
  document.getElementById('period').value = String(period);
  const validated = validateRhythmInputs({
    leftRaw: document.getElementById('left').value,
    rightRaw: document.getElementById('right').value,
    periodRaw: document.getElementById('period').value,
    leftBallsRaw: document.getElementById('left_balls').value,
    rightBallsRaw: document.getElementById('right_balls').value,
  });
  if (validated.error) {
    showError(validated.error);
    return;
  }
  applyParsedPattern(leftBeats, rightBeats, period, validated.leftBalls, validated.rightBalls, ratioKey);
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
  const result = parseUrlPatternParams(window.location.search);
  if (!result.present) {
    return false;
  }

  document.getElementById('left').value = result.raw.leftRaw;
  document.getElementById('right').value = result.raw.rightRaw;
  document.getElementById('period').value = result.raw.periodRaw;
  if (result.raw.hasLb) {
    document.getElementById('left_balls').value = result.raw.leftBallsRaw;
  }
  if (result.raw.hasRb) {
    document.getElementById('right_balls').value = result.raw.rightBallsRaw;
  }

  if (result.error) {
    showError(result.error);
    return true;
  }

  applyParsedPattern(
    result.leftBeats,
    result.rightBeats,
    result.period,
    result.leftBalls,
    result.rightBalls,
    result.ratioKey
  );
  return true;
}

function initApp() {
  buildRatioGrid();

  // Keep preset grid collapsed by default on narrow phone screens so controls stay compact.
  const presetsDetails = document.getElementById('presets-details');
  if (presetsDetails && window.innerWidth <= 760) {
    presetsDetails.open = false;
  }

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
    setSoundEnabled(soundToggle.checked, getBeatTime());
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

  setOnFrame((curPhase, period) => {
    updateTimelinePlayhead(curPhase, period);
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
