// A fight: Goofspiel (GOPS), where the prize cards are punches.
//
// Each round both fighters hold the same cards, ace to king. The damage cards are turned
// up one at a time, and both bid a card from hand, face down, at the same moment. The
// higher card lands the damage on the other man; both bids are gone for the round. Equal
// bids are a clinch: nobody is hit, and the damage stays on the mat for the next exchange.
//
// Everything lives in one plain-JSON object, so it can be saved after every step.
// The UI drives it by looking at `t.phase`:
//
//   'idle'   -> between exchanges; call turnUp(t)
//   'bid'    -> waiting for both; call bid(t, seat, card) for each
//   'reveal' -> both are in; call settle(t)
//   'corner' -> the horn went; call corner(t) for the minute's rest
//
// Health only goes down, except in the corner. A round is won by whoever did more damage.
// A fight ends early when someone's health is gone, when he goes down with next to nothing
// left, or when he is caught by a big card while hurt and taps. Seat 0 is the player.

export const START_HEALTH = 100;
export const CARDS = 13;           // exchanges in a professional round: ace to king
export const AMATEUR_CARDS = 10;   // amateurs go ace to ten
export const KNOCKDOWN = 20;       // take this much at once and you're down; from a striker, less
export const STOP = 24;            // go down with this much left, or less, and the referee has seen enough
export const TAP = 6;              // hit by one of the three biggest cards with this much left, or less, and you tap
export const GRAPPLER_TAP = 17;    // a grappler finds the hold sooner
export const STRIKER = { knockdown: 17, stop: 30 };
export const OUT = 14;             // go down with this much left, or less, and you're out cold
export const PATCH = 6;            // the corner gives back one more for every so much health lost
export const HOLDS = 3;            // how many of the biggest cards can end in a submission

export const isGrappler = p => p.kind === 'grapple';
export const knockdownFor = p => (p.kind === 'strike' ? STRIKER.knockdown : KNOCKDOWN);
export const stopFor = p => (p.kind === 'strike' ? STRIKER.stop : STOP);
export const tapFor = p => (isGrappler(p) ? GRAPPLER_TAP : TAP);

/** Health your corner gives back between rounds. */
export const restFor = (rounds, amateur) => (amateur ? [0, 4] : rounds > 3 ? [26, 36] : [18, 28]);

/** Heavier men hit harder: this much is added to each of the three biggest damage cards. */
export const extraFor = power => ({ light: 2, middle: 3, heavy: 4 }[power]);

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/* ------------------------------------------------------------------ queries */

/** What a damage card does in this fight. */
export const worth = (t, v) => v + (isBig(t, v) ? t.extra : 0);
/** Whether this damage card is one of the big ones. */
export const isBig = (t, v) => v > t.size - HOLDS;
/** Everything on the mat: the card just turned up, and whatever clinches left there. */
export const atStake = t => t.pile.reduce((s, v) => s + worth(t, v), 0);
/** Damage cards still to come this round, in order of size. Their real order is nobody's business. */
export const toCome = t => t.deck.slice().sort((a, b) => a - b);
/** Points so far as [you, him]. */
export const totals = t => t.cards.reduce(([a, b], r) => [a + r[0], b + r[1]], [0, 0]);
/** Damage done minus damage taken this round. */
export const roundNet = (t, seat) => t.took[1 - seat] - t.took[seat];

/** How a hit of `damage` would end the fight for a man with `left` health, or null. */
export function ending(victor, left, damage, big) {
  const after = left - damage;
  const hard = damage >= knockdownFor(victor);
  if (big && after <= tapFor(victor) && (isGrappler(victor) || !hard)) return 'Submission';
  if (hard && after <= OUT) return 'KO';
  return after <= 0 || (hard && after <= stopFor(victor)) ? 'TKO' : null;
}

/* ------------------------------------------------------------------- habits */

/*
 * How someone bids: for small, middling and big damage, how far above or below its size
 * he goes. Both are ranks from 0 to 1 among what's left, so 0 means he matches it.
 * n counts, s sums and q sums the squares.
 */
export const emptyHabit = () => ({ n0: 0, s0: 0, q0: 0, n1: 0, s1: 0, q1: 0, n2: 0, s2: 0, q2: 0 });
export const tierOf = rank => (rank < 0.34 ? 0 : rank < 0.67 ? 1 : 2);
/** How big this damage is among everything still to be fought for: 0 the smallest, 1 the biggest. */
export function stakeRank(t) {
  const k = t.deck.length;
  if (!k) return 0.5;
  const s = atStake(t);
  return t.deck.filter(v => worth(t, v) < s).length / k;
}
function remember(habit, tier, off) {
  habit[`n${tier}`]++;
  habit[`s${tier}`] += off;
  habit[`q${tier}`] += off * off;
}

/* ----------------------------------------------------------------- creation */

const fighter = (id, f) => ({
  id, isHero: !!f.isHero, name: f.name, kind: f.kind || null, ref: f.ref ?? null, trait: f.trait || null,
  stack: f.health ?? START_HEALTH, startStack: f.health ?? START_HEALTH, corner: f.corner || 0, met: f.met || 0,
  hand: [], bid: null, last: null, confidence: 55, tilt: 0, won: 0, habit: emptyHabit()
});

const fullHand = n => Array.from({ length: n }, (_, i) => i + 1);

/**
 * @param {object} o
 * @param {{name, health?, corner?, isHero?, trait?, met?, kind?}[]} o.fighters the player, the opponent.
 *   `corner` is extra health per rest; `met` is how many exchanges they have studied the player for.
 * @param {string} [o.hold] what a submission will be called, should there be one
 * @param {object} [o.history] the player's long-run habits, which prepared opponents know
 */
export function createBout({ fighters, rounds, power = 'light', amateur = false, size = amateur ? AMATEUR_CARDS : CARDS, history = null, hold = 'Rear-naked choke' }) {
  return {
    v: 1, rounds, size, power, amateur, extra: extraFor(power), history, hold,
    round: 1, hand: 0, handNum: 0, cards: [], nets: [], downs: [0, 0], knockdowns: [0, 0], took: [0, 0], rest: null,
    phase: 'idle', deck: [], pile: [], result: null, outcome: null, log: [], read: emptyHabit(),
    players: fighters.map((f, i) => fighter(i, f))
  };
}

export function pushLog(t, msg) {
  t.log.push(msg);
  if (t.log.length > 140) t.log.shift();
}

const NAMES = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' };
export const cardName = v => NAMES[v] || String(v);

/* ---------------------------------------------------------------- exchanges */

/** Turn up the next damage card. A new round starts with full hands and a shuffled deck. */
export function turnUp(t, { deck, random = Math.random } = {}) {
  if (t.phase !== 'idle' || t.outcome) throw new Error('not ready for the next exchange');
  if (t.hand === 0) {
    for (const p of t.players) p.hand = fullHand(t.size);
    t.pile = [];
    t.deck = deck ? deck.slice() : fullHand(t.size);
    if (!deck) for (let i = t.deck.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [t.deck[i], t.deck[j]] = [t.deck[j], t.deck[i]];
    }
    pushLog(t, `— Round ${t.round} —`);
  }
  t.hand++;
  t.handNum++;
  t.result = null;
  for (const p of t.players) p.bid = null;
  t.pile.push(t.deck.pop());
  t.phase = 'bid';
}

/** Put a card down. Nobody sees it until both are in. */
export function bid(t, seat, card) {
  const p = t.players[seat];
  if (t.phase !== 'bid' || p.bid !== null) throw new Error('no bid expected');
  if (!p.hand.includes(card)) throw new Error('that card is gone');
  p.bid = card;
  if (t.players.every(x => x.bid !== null)) t.phase = 'reveal';
}

/** Turn both bids over, land the damage, and see whether that ends the round or the fight. */
export function settle(t) {
  if (t.phase !== 'reveal') throw new Error('both must bid first');
  const [a, b] = t.players, bids = [a.bid, b.bid], pile = t.pile.slice(), stake = atStake(t), big = pile.some(v => isBig(t, v));
  const rank = stakeRank(t), tier = tierOf(rank);
  for (const p of t.players) {
    const k = p.hand.length - 1;
    if (k > 1) { // with one or two cards left there's hardly a choice to learn from
      const off = p.hand.indexOf(p.bid) / k - rank;
      remember(p.habit, tier, off);
      if (p.isHero) remember(t.read, tier, off);
    }
    p.hand = p.hand.filter(v => v !== p.bid);
    p.last = p.bid;
  }
  const winner = bids[0] > bids[1] ? 0 : bids[1] > bids[0] ? 1 : -1, clinch = winner < 0;
  let method = null, down = false;
  const damage = clinch ? 0 : Math.min(stake, t.players[1 - winner].stack);
  if (clinch) pushLog(t, `${cardName(bids[0])} against ${cardName(bids[1])}: they clinch${t.deck.length ? `, ${stake} still to land` : ''}.`);
  else {
    const w = t.players[winner], l = t.players[1 - winner];
    method = ending(w, l.stack, stake, big);
    const hard = stake >= knockdownFor(w);
    l.stack -= damage;
    t.took[l.id] += damage;
    w.won++;
    if (hard) { t.downs[l.id]++; t.knockdowns[l.id]++; }
    down = hard && !method;
    t.pile = [];
    const hurt = Math.min(1, stake / 20);
    w.confidence = Math.min(100, w.confidence + 3 + hurt * 7);
    w.tilt = Math.max(0, w.tilt - 6);
    l.confidence = Math.max(10, l.confidence - 2 - hurt * 8);
    l.tilt = Math.min(100, l.tilt + hurt * 20 * (l.trait?.tiltSens ?? 0));
    pushLog(t, `${w.name} lands ${damage} with ${cardName(w.bid)} over ${cardName(l.bid)}.`);
    if (down) pushLog(t, `${l.name} goes down!`);
  }
  for (const p of t.players) p.tilt = Math.max(0, p.tilt - 2); // it wears off
  t.result = { winner, hurt: clinch ? -1 : 1 - winner, clinch, bids, pile, stake, damage, big, down, end: method, bell: false };
  t.phase = 'idle';
  if (method) {
    const l = t.players[1 - winner];
    pushLog(t, method === 'Submission' ? `${l.name} taps out: ${t.hold.toLowerCase()}.` : method === 'KO' ? `${l.name} is knocked out.` : `The referee saves ${l.name}.`);
    t.outcome = { winner, method, round: t.round, hand: t.hand, totals: totals(t) };
    if (method === 'Submission') t.outcome.hold = t.hold;
  } else if (t.hand >= t.size) {
    t.result.bell = true;
    endRound(t);
  }
  return t.result;
}

/** Ten points to whoever did more damage; the other gets nine, less one per knockdown. */
export function scoreRound(net, downs) {
  if (net === 0) return [10, 10];
  const w = net > 0 ? 0 : 1, card = [10, 10];
  card[1 - w] = Math.max(7, 9 - downs[1 - w]);
  return card;
}

function endRound(t) {
  const net = roundNet(t, 0);
  t.nets.push(net);
  t.cards.push(scoreRound(net, t.downs));
  t.pile = []; // a clinch at the horn comes to nothing
  if (t.round < t.rounds) {
    t.phase = 'corner';
    return;
  }
  const [a, b] = totals(t);
  let winner = a > b ? 0 : b > a ? 1 : -1;
  // Level cards go to whoever did more damage over the whole fight, so a draw is rare. Amateurs never draw.
  const done = t.nets.reduce((x, y) => x + y, 0);
  if (winner < 0 && done) winner = done > 0 ? 0 : 1;
  if (winner < 0 && t.amateur) winner = t.players[0].stack >= t.players[1].stack ? 0 : 1;
  t.outcome = { winner, method: winner < 0 ? 'Draw' : 'Decision', round: t.round, hand: t.hand, totals: [a, b] };
}

/** A badly hurt fighter gives the cutman more to work with. */
export const patch = health => Math.max(0, Math.floor((START_HEALTH - health) / PATCH));

/** The minute between rounds: each corner patches its fighter up. Returns what each got back. */
export function corner(t, random = Math.random) {
  if (t.phase !== 'corner') throw new Error('not between rounds');
  const [lo, hi] = restFor(t.rounds, t.amateur);
  t.rest = t.players.map(p => clamp(lo + Math.floor(random() * (hi - lo + 1)) + p.corner + patch(p.stack), 0, Math.max(0, p.startStack - p.stack)));
  t.players.forEach((p, i) => {
    p.stack += t.rest[i];
    p.tilt = Math.max(0, p.tilt - 12);
    p.bid = p.last = null;
  });
  t.round++;
  t.hand = 0;
  t.downs = [0, 0];
  t.took = [0, 0];
  t.phase = 'idle';
  t.result = null;
  return t.rest;
}

/** The player's towel comes in: a stoppage. */
export function retire(t) {
  t.outcome = { winner: 1, method: 'TKO', towel: true, round: t.round, hand: t.hand, totals: totals(t) };
}
