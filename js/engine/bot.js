// How opponents think. Everyone sees the same things you do: both hands, what is on the
// mat and which damage is still to come. Nobody sees your bid, or the order of the deck.
//
// A good fighter works in four steps:
//   1. For every pair of bids, what does the round look like afterwards? (goofspiel.js)
//   2. What does that mean for the fight: knockdowns, taps, health and the scorecards?
//   3. Which mix of cards can't be beaten, whatever you do?
//   4. How do you really bid? The more he has seen of it, the more he leans towards the
//      cards that beat it, without giving up on step 3.
// The less he thinks (iq), the more he goes by feel instead: his style's habits.
import { PATCH, atStake, ending, isBig, restFor, roundNet, stakeRank, stopFor, tapFor, tierOf, toCome, totals, worth } from './bout.js';
import { calculator, solve } from './goofspiel.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, x) => a + (b - a) * x;
const logistic = x => 1 / (1 + Math.exp(-x));
/** Chance that a standard normal falls below x, closely enough. */
const below = x => logistic(1.702 * x);

/* ------------------------------------------------------- what a fight is worth */

/**
 * Chance of winning the fight for `seat`, from 0 to 1, given his and the other's health,
 * the round so far (`net`), what he can expect to win from the rest of it (`edge`) and
 * the damage still to come.
 */
export function chances(t, seat, mine, his, net, edge, left, spread) {
  const me = t.players[seat], foe = t.players[1 - seat];
  const taken = clamp((left - edge) / 2, 0, left), dealt = left - taken, sd = Math.max(0.6, spread * 0.5);
  // Health doesn't have to reach zero: someone this close can be stopped or tapped.
  const doom = w => Math.max(1, (tapFor(w) + stopFor(w)) * 0.3);
  const die = left ? below((taken - (mine - doom(foe))) / sd) : 0, kill = left ? below((dealt - (his - doom(me))) / sd) : 0;
  const round = left ? below((net + edge) / (2 * sd)) : net > 0 ? 1 : net < 0 ? 0 : 0.5;
  const pts = totals(t), lead = pts[seat] - pts[1 - seat], after = t.rounds - t.round;
  let later;
  if (after === 0) {
    const done = t.nets.reduce((s, x) => s + x, 0) * (seat ? -1 : 1);
    const level = x => clamp(0.5 + (done + x) / 16, 0, 1); // points level: damage over the whole fight decides
    const won = lead >= 0 ? 1 : lead === -1 ? level(10) : 0, lost = lead <= 0 ? 0 : lead === 1 ? level(-10) : 1;
    later = round * won + (1 - round) * lost;
  } else {
    const rest = restFor(t.rounds, t.amateur);
    const heal = h => Math.min(100, h + (rest[0] + rest[1]) / 2 + 2 + Math.max(0, 100 - h) / PATCH);
    const gap = (heal(Math.max(1, mine - taken)) + me.corner * after - heal(Math.max(1, his - dealt)) - foe.corner * after) / 100;
    later = logistic(1.5 * (lead + 2 * round - 1) / Math.sqrt(after) + 3 * gap);
  }
  return clamp(kill * (1 - die / 2) + (1 - kill) * (1 - die) * later, 0, 1);
}

const shared = calculator(); // positions come back, within a fight and from one to the next

/** Both fighters' bids against each other, as chances of winning the fight for `seat`. */
export function outlook(t, seat, calc = shared) {
  const me = t.players[seat], foe = t.players[1 - seat], rest = toCome(t).map(v => worth(t, v)), stake = atStake(t);
  const big = t.pile.some(v => isBig(t, v)), sum = rest.reduce((s, v) => s + v, 0), net = roundNet(t, seat);
  const swing = carry => Math.sqrt(rest.reduce((s, v) => s + v * v, 0) + carry * carry) * 0.75;
  const damage = calc.matrix(me.hand, foe.hand, rest, stake), cols = foe.hand.length, m = new Float64Array(damage.length);
  const land = ending(me, foe.stack, stake, big), take = ending(foe, me.stack, stake, big);
  for (let i = 0; i < me.hand.length; i++) for (let j = 0; j < cols; j++) {
    const at = i * cols + j, d = Math.sign(me.hand[i] - foe.hand[j]);
    if (d > 0 && land) m[at] = 1;
    else if (d < 0 && take) m[at] = 0;
    else {
      const edge = damage[at] - d * stake, carry = d ? 0 : stake;
      m[at] = chances(t, seat, me.stack - (d < 0 ? stake : 0), foe.stack - (d > 0 ? stake : 0), net + d * stake, edge, rest.length ? sum + carry : 0, swing(carry));
    }
  }
  return { m, damage };
}

/* --------------------------------------------------------- reading the other */

/** What `seat` knows of the other man's bidding: this fight, and films of the ones before. */
function known(t, seat) {
  const foe = t.players[1 - seat], h = { ...foe.habit }, old = foe.isHero && t.history;
  if (old) {
    const n = old.n0 + old.n1 + old.n2, share = n ? Math.min(1, t.players[seat].met / n) : 0;
    for (const k of Object.keys(h)) h[k] += (old[k] || 0) * share;
  }
  return h;
}

/** Where the other man's bid probably falls, and how much to trust that (0 to 1). */
export function read(t, seat) {
  const hand = t.players[1 - seat].hand, h = known(t, seat), rank = stakeRank(t), tier = tierOf(rank), k = Math.max(1, hand.length - 1);
  const n = h[`n${tier}`], mean = h[`s${tier}`] / (n + 1.5), sd = Math.sqrt(clamp((h[`q${tier}`] - (n ? h[`s${tier}`] ** 2 / n : 0) + 0.1) / (n + 1.5), 0.005, 0.2)), at = clamp(rank + mean, 0, 1);
  const p = hand.map((_, i) => Math.exp(-((i / k - at) ** 2) / (2 * sd * sd)) + 0.004), sum = p.reduce((s, x) => s + x, 0);
  return { p: p.map(x => x / sum), trust: n / (n + 5) };
}

/* ------------------------------------------------------------------ by feel */

/** How likely each card is when he goes by his habits. */
export function feel(t, seat) {
  const p = t.players[seat], tr = p.trait, foe = t.players[1 - seat], k = p.hand.length - 1, rank = stakeRank(t), gone = (t.hand - 1) / t.size;
  if (!k) return [1];
  const upset = clamp((p.tilt - 35) / 45, 0, 1);
  let at = rank + tr.over + tr.greed * (rank - 0.5) * 2 + tr.save * (gone - 0.35), wild = tr.wild;
  if (tr.steps === 'dodge' && rank > 0.75) at = 0;
  if (tr.steps === 'echo' && foe.last) at = lerp(at, p.hand.filter(v => v < foe.last).length / k, 0.75);
  if (tr.steps === 'answer' && p.last && foe.last > p.last) at += 0.25;
  if (tr.steps === 'front') at += roundNet(t, seat) > 0 ? 0.1 : roundNet(t, seat) < 0 ? -0.18 : 0;
  if (tr.steps === 'clinch' && t.pile.length > 1) at = 1;
  if (upset) {
    if (tr.onTilt === 'spew') { at += 0.3 * upset; wild += 0.12 * upset; }
    if (tr.onTilt === 'stubborn') at = lerp(at, Math.max(at, 0.8), 0.7 * upset);
    if (tr.onTilt === 'scared') at -= 0.28 * upset;
  }
  at = clamp(at, 0, 1);
  const out = p.hand.map((_, i) => Math.exp(-((i / k - at) ** 2) / (2 * wild * wild)) + 1e-6), sum = out.reduce((s, x) => s + x, 0);
  return out.map(x => x / sum);
}

/* ----------------------------------------------------------------- deciding */

/** How much of him is thinking right now, rather than going by feel. */
export const clarity = p => clamp(p.trait.iq * (1 - 0.6 * clamp((p.tilt - 35) / 45, 0, 1)), 0, 1);

/** The mix a clear head plays: safe against anyone, leaning towards what beats this man. */
export function think(t, seat, reads = 1) {
  const me = t.players[seat], foe = t.players[1 - seat], rows = me.hand.length, cols = foe.hand.length;
  const { m } = outlook(t, seat), safe = solve(m, rows, cols, 220), guess = read(t, seat), lean = clamp(guess.trust * reads, 0, 0.9);
  const expect = foe.hand.map((_, j) => lerp(safe.y[j], guess.p[j], lean));
  const worthOf = me.hand.map((_, i) => expect.reduce((s, q, j) => s + q * m[i * cols + j], 0)), best = Math.max(...worthOf);
  // Close calls stay mixed, so he can't be read back.
  const punish = worthOf.map(v => Math.exp((v - best) / 0.012)), sum = punish.reduce((s, x) => s + x, 0);
  return me.hand.map((_, i) => lerp(safe.x[i], punish[i] / sum, lean));
}

/** The card he puts down. */
export function decide(t, seat, random = Math.random) {
  const p = t.players[seat], { hand, trait } = p;
  if (hand.length === 1) return hand[0];
  const mix = random() < clarity(p) ? think(t, seat, trait.reads) : feel(t, seat);
  let r = random() * mix.reduce((s, x) => s + x, 0);
  for (let i = 0; i < hand.length; i++) if ((r -= mix[i]) <= 0) return hand[i];
  return hand[hand.length - 1];
}

/** How long he looks at his cards, in milliseconds at normal speed. */
export function thinkTime(t, p, random = Math.random) {
  const weight = 0.5 + stakeRank(t) * 0.7 + (t.pile.length > 1 ? 0.4 : 0);
  return p.hand.length === 1 ? 250 : (350 + 1100 * weight * (0.5 + random())) * p.trait.tempo;
}
