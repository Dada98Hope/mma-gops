// The mathematics of Goofspiel, with no fight in it: what a position is worth when both
// play perfectly. `value` is the damage the first player can expect to do beyond what he
// takes, from here to the end of the round.
//
// Both bid at once, so there is no single best card: perfect play is a mix of cards that
// can't be read. Each position is a small matrix game whose entries are the positions
// after it. Up to EXACT cards each, all of them are worked out. Above that an estimate
// takes over, learnt backwards from the end of the round by tools/train.js.
import { WEIGHTS } from '../data/values.js';

export const EXACT = 4;

/**
 * Solve a matrix game by regret matching. Returns both players' mixes and its value to the row player.
 * @param {Float64Array|number[]} m row-major payoffs
 */
export function solve(m, rows, cols, steps = 160) {
  // A pure answer first: a cell that is the least in its row and the most in its column.
  const colMax = new Float64Array(cols).fill(-Infinity);
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) if (m[i * cols + j] > colMax[j]) colMax[j] = m[i * cols + j];
  for (let i = 0; i < rows; i++) {
    let low = Infinity, at = 0;
    for (let j = 0; j < cols; j++) if (m[i * cols + j] < low) { low = m[i * cols + j]; at = j; }
    if (low >= colMax[at] - 1e-12) {
      const x = new Float64Array(rows), y = new Float64Array(cols);
      x[i] = y[at] = 1;
      return { x, y, value: low };
    }
  }
  const x = new Float64Array(rows).fill(1 / rows), y = new Float64Array(cols).fill(1 / cols);
  const rx = new Float64Array(rows), ry = new Float64Array(cols), sx = new Float64Array(rows), sy = new Float64Array(cols), u = new Float64Array(Math.max(rows, cols));
  const match = (r, p, n) => {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += r[i];
    for (let i = 0; i < n; i++) p[i] = sum > 0 ? r[i] / sum : 1 / n;
  };
  for (let s = 1; s <= steps; s++) {
    let v = 0;
    for (let i = 0; i < rows; i++) { let e = 0; for (let j = 0; j < cols; j++) e += m[i * cols + j] * y[j]; u[i] = e; v += e * x[i]; }
    for (let i = 0; i < rows; i++) rx[i] = Math.max(0, rx[i] + u[i] - v);
    match(rx, x, rows);
    v = 0;
    for (let j = 0; j < cols; j++) { let e = 0; for (let i = 0; i < rows; i++) e -= m[i * cols + j] * x[i]; u[j] = e; v += e * y[j]; }
    for (let j = 0; j < cols; j++) ry[j] = Math.max(0, ry[j] + u[j] - v);
    match(ry, y, cols);
    const w = s * s; // later rounds count for more
    for (let i = 0; i < rows; i++) sx[i] += w * x[i];
    for (let j = 0; j < cols; j++) sy[j] += w * y[j];
  }
  match(sx, x, rows);
  match(sy, y, cols);
  let value = 0;
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) value += x[i] * y[j] * m[i * cols + j];
  return { x, y, value };
}

/* ----------------------------------------------------------------- estimate */

export const FEATURES = 11;
/**
 * What the estimate looks at. Hands and prizes are sorted from low to high; every feature
 * changes sign when the hands swap, so equal hands are always worth nothing.
 */
export function features(a, b, prizes, carry, out = new Float64Array(FEATURES)) {
  const k = a.length;
  out.fill(0);
  if (!k) return out;
  let sum = 0, diff = 0, wins = 0;
  for (let i = 0; i < k; i++) {
    const d = a[i] - b[i], p = prizes[i];
    sum += p;
    diff += d;
    out[0] += Math.sign(d) * p;                              // card for card, matched with the prizes
    out[1] += Math.max(-2, Math.min(2, d)) * p;
    if (i) {                                                 // the same, giving away the lowest card
      out[2] += ((a[i] > b[i - 1]) - (b[i] > a[i - 1])) * p;
      out[3] += (Math.sign(a[i - 1] - b[i]) + Math.sign(a[i] - b[i - 1])) * p;
    }
    if (i > 1) out[4] += (Math.sign(a[i - 2] - b[i]) + Math.sign(a[i] - b[i - 2])) * p;
    for (let j = 0; j < k; j++) wins += Math.sign(a[i] - b[j]);
  }
  const mean = sum / k;
  out[5] = (diff / k) * mean;
  out[6] = (wins / k) * mean;                                // any card against any other
  out[7] = Math.sign(a[k - 1] - b[k - 1]) * prizes[k - 1];   // who holds the highest card
  out[8] = Math.sign(a[0] - b[0]) * mean;
  out[9] = (wins / (k * k)) * carry;                         // a clinch waiting to be settled
  out[10] = Math.sign(a[k - 1] - b[k - 1]) * carry;
  return out;
}

const scratch = new Float64Array(FEATURES);
export function estimate(a, b, prizes, carry, weights = WEIGHTS) {
  const w = weights[a.length];
  if (!w) return 0;
  const f = features(a, b, prizes, carry, scratch);
  let v = 0;
  for (let i = 0; i < FEATURES; i++) v += w[i] * f[i];
  const most = carry + prizes.reduce((s, p) => s + p, 0);
  return Math.max(-most, Math.min(most, v));
}

/* -------------------------------------------------------------------- exact */

const bits = list => { let m = 0; for (const v of list) m |= 1 << v; return m; };
const without = (list, i) => { const out = list.slice(); out.splice(i, 1); return out; };

/**
 * A calculator for one round. `value(a, b, prizes, carry)` remembers what it has worked out.
 * Prizes are what they're worth, sorted; carry is what clinches have left on the mat.
 */
export function calculator({ exact = EXACT, weights = WEIGHTS } = {}) {
  const memo = new Map();
  function value(a, b, prizes, carry) {
    const k = a.length;
    if (!k) return 0;
    if (k === 1) return Math.sign(a[0] - b[0]) * (prizes[0] + carry);
    if (k > exact) return estimate(a, b, prizes, carry, weights);
    const A = bits(a), B = bits(b);
    if (A === B) return 0;
    if (A < B) return -value(b, a, prizes, carry);
    const key = `${A},${B},${bits(prizes)},${carry}`;
    let v = memo.get(key);
    if (v === undefined) {
      v = 0;
      for (let p = 0; p < k; p++) v += solve(matrix(a, b, without(prizes, p), prizes[p] + carry), k, k, 60).value;
      if (memo.size > 150000) memo.clear();
      memo.set(key, v /= k);
    }
    return v;
  }
  /** Damage expected for every pair of bids, with `stake` on the mat and `rest` still to come. */
  function matrix(a, b, rest, stake) {
    const m = new Float64Array(a.length * b.length);
    for (let i = 0; i < a.length; i++) {
      const left = without(a, i);
      for (let j = 0; j < b.length; j++) {
        const d = Math.sign(a[i] - b[j]);
        m[i * b.length + j] = d * stake + value(left, without(b, j), rest, d ? 0 : stake);
      }
    }
    return m;
  }
  return { value, matrix };
}
