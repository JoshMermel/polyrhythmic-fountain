const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

const PAD_LEFT = 26;
const PAD_RIGHT = 14;
const WIDTH = 350;
const HEIGHT = 64;
const TRACK_W = WIDTH - PAD_LEFT - PAD_RIGHT;
const LEFT_Y = 20;
const RIGHT_Y = 44;

let playheadLine = null;

// Renders a clean one-measure SVG rhythm timeline showing Left & Right beat dots
// and a live sweeping playhead line.
export function renderBeatTimeline(container, leftBeats, rightBeats, period, leftColor, rightColor) {
  if (!container) {
    return;
  }
  playheadLine = null;
  if (!period || period <= 0) {
    container.replaceChildren();
    return;
  }

  const svg = svgEl('svg', {
    viewBox: `0 0 ${WIDTH} ${HEIGHT}`,
    width: WIDTH,
    height: HEIGHT,
    class: 'timeline-svg',
    role: 'img',
    'aria-label': 'Measure beat timeline for left and right hands',
  });

  // Measure guide lines & boundary ticks
  for (const [label, y] of [['L', LEFT_Y], ['R', RIGHT_Y]]) {
    const text = svgEl('text', {
      x: 11,
      y: y + 4,
      'text-anchor': 'middle',
      class: 'timeline-label',
    });
    text.textContent = label;
    svg.appendChild(text);

    svg.appendChild(svgEl('line', {
      x1: PAD_LEFT,
      y1: y,
      x2: PAD_LEFT + TRACK_W,
      y2: y,
      stroke: '#ddd',
      'stroke-width': 1.5,
    }));
  }

  // Start & end barlines
  for (const x of [PAD_LEFT, PAD_LEFT + TRACK_W]) {
    svg.appendChild(svgEl('line', {
      x1: x,
      y1: 10,
      x2: x,
      y2: HEIGHT - 10,
      stroke: '#bbb',
      'stroke-width': 1,
    }));
  }

  // Beat markers
  const drawDots = (beats, y, color) => {
    for (const beat of beats) {
      const x = PAD_LEFT + (beat / period) * TRACK_W;
      svg.appendChild(svgEl('circle', {
        cx: x.toFixed(2),
        cy: y,
        r: 4.5,
        fill: color,
      }));
    }
  };

  drawDots(leftBeats, LEFT_Y, leftColor);
  drawDots(rightBeats, RIGHT_Y, rightColor);

  // Live playhead
  playheadLine = svgEl('line', {
    x1: PAD_LEFT,
    y1: 7,
    x2: PAD_LEFT,
    y2: HEIGHT - 7,
    stroke: '#222',
    'stroke-width': 1.5,
    'stroke-linecap': 'round',
  });
  svg.appendChild(playheadLine);

  container.replaceChildren(svg);
}

export function updateTimelinePlayhead(phase, period) {
  if (!playheadLine || !period || period <= 0) {
    return;
  }
  const x = (PAD_LEFT + (phase / period) * TRACK_W).toFixed(2);
  playheadLine.setAttribute('x1', x);
  playheadLine.setAttribute('x2', x);
}
