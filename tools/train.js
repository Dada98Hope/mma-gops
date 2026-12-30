// Teaches the opponents what a Goofspiel position is worth: node tools/train.js [positions per size]
//
// Works backwards from the end of a round. Positions with a few cards are solved exactly.
// For each size after that it takes random positions, solves them one exchange deep with
// what it learnt for the size below, and fits the weights that explain the answers best.
import { writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { EXACT, FEATURES, calculator, estimate, features, solve } from '../public/js/engine/goofspiel.js';

const TOP = 13, WORKERS = 6;
const draw = (k, from, random = Math.random) => { const all = Array.from({ length: from }, (_, i) => i + 1); while (all.length > k) all.splice(Math.floor(random() * all.length), 1); return all; };
/** Positions as they come up in play: hands that started out the same and have drifted apart. */
export function position(k, random = Math.random) {
  const from = Math.max(k + 1, random() < 0.3 ? 9 : TOP), a = draw(k, from, random), extra = Math.floor(random() * 3);
  let b = draw(k, from, random);
  if (random() < 0.6) { // a hand close to the other: swap a few cards
    b = a.slice();
    for (let s = 1 + Math.floor(random() * Math.min(4, from - k)); s > 0; s--) {
      const free = Array.from({ length: from }, (_, i) => i + 1).filter(v => !b.includes(v));
      b[Math.floor(random() * k)] = free[Math.floor(random() * free.length)];
    }
    b.sort((x, y) => x - y);
  }
  return { a, b, prizes: draw(k, from, random).map(v => v + extra), carry: random() < 0.25 ? 1 + Math.floor(random() * 14) : 0 };
}

/** Least squares, with a touch of ridge so that features that say the same don't fight. */
function fit(X, y) {
  const d = FEATURES, A = Array.from({ length: d }, (_, i) => { const row = new Array(d + 1).fill(0); row[i] = X.length * 0.02; return row; });
  X.forEach((f, r) => { for (let i = 0; i < d; i++) { for (let j = 0; j < d; j++) A[i][j] += f[i] * f[j]; A[i][d] += f[i] * y[r]; } });
  for (let i = 0; i < d; i++) for (let r = 0; r < d; r++) if (r !== i) { const q = A[r][i] / A[i][i]; for (let j = i; j <= d; j++) A[r][j] -= q * A[i][j]; }
  return A.map((row, i) => row[d] / row[i]);
}

/** What a position is worth, solved one exchange deep for each prize that could come up. */
export function one(calc, { a, b, prizes, carry }) {
  let v = 0;
  for (let p = 0; p < prizes.length; p++) v += solve(calc.matrix(a, b, prizes.filter((_, i) => i !== p), prizes[p] + carry), a.length, b.length, 80).value;
  return v / prizes.length;
}

if (!isMainThread) parentPort.on('message', ({ k, n, weights }) => {
  const calc = calculator({ weights });
  parentPort.postMessage(Array.from({ length: n }, () => { const q = position(k); return { q, v: one(calc, q) }; }));
});
else if (process.argv[1].endsWith('train.js')) {
  const n = Number(process.argv[2]) || 900, weights = [], pool = Array.from({ length: WORKERS }, () => new Worker(new URL(import.meta.url)));
  const ask = (w, job) => new Promise(resolve => { w.once('message', resolve); w.postMessage(job); });
  for (let k = EXACT + 1; k < TOP; k++) {
    const all = (await Promise.all(pool.map(w => ask(w, { k, n: Math.ceil(n * 1.2 / WORKERS), weights })))).flat(), test = all.splice(0, Math.floor(all.length / 6));
    weights[k] = fit(all.map(({ q }) => features(q.a, q.b, q.prizes, q.carry).slice()), all.map(x => x.v)).map(w => Number(w.toFixed(4)));
    let err = 0, sum = 0;
    for (const { q, v } of test) { err += (v - estimate(q.a, q.b, q.prizes, q.carry, weights)) ** 2; sum += v * v; }
    console.log(`${k} cards: explains ${(100 * (1 - err / sum)).toFixed(1)}%, typically ${Math.sqrt(err / test.length).toFixed(2)} off, where positions are worth ${Math.sqrt(sum / test.length).toFixed(1)}`);
  }
  await Promise.all(pool.map(w => w.terminate()));
  writeFileSync(new URL('../public/js/data/values.js', import.meta.url), `// What the estimate in engine/goofspiel.js gives each feature, by cards left. Learnt by tools/train.js; don't edit.\nexport const WEIGHTS = [\n${Array.from({ length: TOP }, (_, k) => `  ${weights[k] ? `[${weights[k].join(', ')}]` : 'null'}`).join(',\n')}\n];\n`);
}
