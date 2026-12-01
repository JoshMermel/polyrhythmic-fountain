import { shuffled } from './utils.js';

// 12 curated, colorblind-conscious, high-contrast-on-white colors (Okabe-Ito / Tol inspired).
// Polyrhythmic Fountain supports up to 6 balls per hand (12 max), so 12 colors always suffice.
export const CURATED_PALETTE = Object.freeze([
  '#0072B2', // vivid blue
  '#D55E00', // vermilion orange
  '#009E73', // emerald teal
  '#CC3377', // magenta rose
  '#7B3294', // deep violet
  '#B87A00', // rich ochre
  '#C82829', // crimson red
  '#0088AA', // cerulean
  '#4B8B3B', // forest green
  '#8C4A27', // warm chestnut
  '#3F51B5', // indigo
  '#2F3E4E', // dark slate
]);

export function pickDistinctColors(count, { randomize = true } = {}) {
  if (count <= 0) {
    return [];
  }
  const n = Math.min(count, CURATED_PALETTE.length);
  const poolSize = randomize
    ? Math.min(CURATED_PALETTE.length, Math.max(n, 8))
    : n;
  const pool = CURATED_PALETTE.slice(0, poolSize);
  return (randomize ? shuffled(pool) : pool).slice(0, n);
}

export const LEFT_HAND_COLOR = CURATED_PALETTE[0];  // #0072B2 vivid blue
export const RIGHT_HAND_COLOR = CURATED_PALETTE[1]; // #D55E00 vermilion orange
