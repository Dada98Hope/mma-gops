import test from 'node:test';
import assert from 'node:assert/strict';
import { AMATEUR_CARDS, CARDS, atStake, bid, corner, createBout, emptyHabit, ending, extraFor, restFor, scoreRound, settle, toCome, totals, turnUp, worth } from '../public/js/engine/bout.js';
import { isEarly } from '../public/js/career/world.js';
import { playBout, someone } from '../tools/balance.js';

const two = (o = {}) => createBout({ fighters: [{ name: 'A', isHero: true }, { name: 'B' }], rounds: 3, ...o });
/** One exchange. The deck is only used at the start of a round; cards come off its end. */
const clash = (t, a, b, deck) => { turnUp(t, { deck }); bid(t, 0, a); bid(t, 1, b); return settle(t); };
const order = (...first) => [...Array.from({ length: 13 }, (_, i) => i + 1).filter(v => !first.includes(v)), ...first.slice().reverse()];

test('the higher card lands the damage, and both cards are gone', () => {
  const t = two(), r = clash(t, 9, 4, order(8, 13));
  assert.deepEqual([r.winner, r.damage, r.clinch], [0, 8, false]);
  assert.deepEqual(t.players.map(p => p.stack), [100, 92]);
  assert.ok(!t.players[0].hand.includes(9) && !t.players[1].hand.includes(4));
  assert.throws(() => { turnUp(t); bid(t, 0, 9); });
});

test('equal cards are a clinch: the damage stays for the next one', () => {
  const t = two(), first = clash(t, 7, 7, order(9, 8, 2));
  assert.deepEqual([first.clinch, first.damage, atStake(t)], [true, 0, 9]);
  const r = clash(t, 1, 2);
  assert.deepEqual([r.winner, r.damage, t.players[0].stack], [1, 17, 83]);
  assert.equal(clash(t, 3, 4).damage, 2, 'and it is gone after that');
});

test('a round is thirteen exchanges, ten for amateurs, and a clinch at the horn is nothing', () => {
  for (const amateur of [false, true]) {
    const t = two({ amateur }), n = amateur ? AMATEUR_CARDS : CARDS;
    for (let v = 1; v <= n; v++) clash(t, v, v);
    assert.deepEqual([t.hand, t.phase, t.cards, t.players.map(p => p.stack)], [n, 'corner', [[10, 10]], [100, 100]]);
    corner(t);
    turnUp(t);
    assert.deepEqual([t.pile.length, t.players[0].hand.length, t.round], [1, n, 2]);
  }
});

test('health only goes down, except in the corner, and nobody plays a card twice', () => {
  for (let i = 0; i < 12; i++) {
    let was = [100, 100], used = [new Set(), new Set()], t;
    const watch = (b, s) => { assert.deepEqual(b.players.map(p => p.stack >= was[p.id]), [true, true]); const h = b.players[s].hand, v = h[Math.floor(Math.random() * h.length)]; const key = `${b.round}:${v}`; assert.ok(!used[s].has(key)); used[s].add(key); was = b.players.map(p => Math.min(p.stack, 0)); return v; };
    t = playBout({ fighters: [someone(), someone()], rounds: 3 }, [watch, watch]);
    assert.ok(t.players.every(p => p.stack >= 0 && p.stack <= 100));
    assert.ok(t.outcome);
  }
});

test('whoever does more damage wins the round, and knockdowns cost points', () => {
  assert.deepEqual([scoreRound(12, [0, 0]), scoreRound(-1, [0, 0]), scoreRound(-60, [1, 0]), scoreRound(5, [1, 0]), scoreRound(0, [0, 0])], [[10, 9], [9, 10], [8, 10], [10, 9], [10, 10]]);
});

test('knockouts, stoppages and submissions', () => {
  const s = { kind: 'strike' }, g = { kind: 'grapple' };
  assert.deepEqual([ending(g, 34, 20, false), ending(g, 44, 20, false), ending(g, 45, 20, false)], ['KO', 'TKO', null]);
  assert.deepEqual([ending(s, 47, 17, false), ending(s, 48, 17, false), ending(s, 40, 16, false)], ['TKO', null, null]);
  assert.deepEqual([ending(g, 30, 13, true), ending(g, 31, 13, true), ending(s, 19, 13, true), ending(s, 20, 13, true)], ['Submission', null, 'Submission', null]);
  assert.equal(ending(g, 5, 6, false), 'TKO', 'worn down without one big shot');
  assert.equal(ending(g, 20, 9, false), null, 'a small shot does not end it');
});

test('a finish is written down with its hold', () => {
  const t = createBout({ fighters: [{ name: 'A', kind: 'grapple' }, { name: 'B', health: 25 }], rounds: 3, hold: 'Armbar' });
  assert.equal(clash(t, 13, 2, order(12)).end, 'Submission');
  assert.deepEqual([t.outcome.winner, t.outcome.hold, t.outcome.round], [0, 'Armbar', 1]);
});

test('heavy men hit harder with the three biggest cards only', () => {
  const t = two({ power: 'heavy' }), x = extraFor('heavy');
  assert.ok(extraFor('light') < extraFor('middle') && extraFor('middle') < x);
  assert.deepEqual([1, 10, 11, 13].map(v => worth(t, v)), [1, 10, 11 + x, 13 + x]);
});

test('the corner helps, more when badly hurt, never above the start', () => {
  const rest = stack => { const t = two(); t.phase = 'corner'; t.players[1].stack = stack; return corner(t, () => 0)[1]; };
  assert.deepEqual([rest(40), rest(100), rest(95)], [restFor(3)[0] + 10, 0, 5]);
});

test('level cards go to whoever did more damage; only a perfectly even fight is a draw', () => {
  const even = o => { const t = two({ rounds: 1, ...o }); while (!t.outcome) { turnUp(t); const v = t.players[0].hand[0]; bid(t, 0, v); bid(t, 1, v); settle(t); } return t; };
  assert.equal(even().outcome.method, 'Draw');
  assert.ok(even({ amateur: true }).outcome.winner >= 0);
  const t = two({ rounds: 2 });
  t.round = 2; t.cards = [[9, 10]]; t.nets = [-3];
  clash(t, 13, 1, order(13)); clash(t, 1, 13);
  while (!t.outcome) { const v = t.players[0].hand[0]; clash(t, v, v); }
  assert.deepEqual([totals(t), t.outcome.method], [[19, 19], 'Decision']);
});

test('what is still to come is known, the order is not', () => {
  const t = two();
  turnUp(t, { deck: order(5) });
  assert.deepEqual(toCome(t), [1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13]);
});

test('your habits are remembered', () => {
  const t = two();
  clash(t, 13, 1, order(1)); // a king for one damage
  assert.deepEqual(t.read, { ...emptyHabit(), n0: 1, s0: 1, q0: 1 });
});

for (const [power, lo, hi] of [['light', 0.25, 0.65], ['heavy', 0.45, 0.88]]) test(`fights end before the final horn often enough: ${power}`, () => {
  const n = 160;
  let early = 0;
  for (let i = 0; i < n; i++) if (isEarly(playBout({ fighters: [{ ...someone(), corner: 4 }, { ...someone(), corner: 4 }], rounds: 3, power }).outcome.method)) early++;
  assert.ok(early / n > lo && early / n < hi, `${early} of ${n}`);
});
