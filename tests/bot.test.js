import test from 'node:test';
import assert from 'node:assert/strict';
import { bid, createBout, settle, turnUp } from '../public/js/engine/bout.js';
import { chances, decide, feel, outlook, read, think } from '../public/js/engine/bot.js';
import { calculator, estimate, solve } from '../public/js/engine/goofspiel.js';
import { playBout, someone } from '../tools/balance.js';
import { position } from '../tools/train.js';

const order = first => [...Array.from({ length: 13 }, (_, i) => i + 1).filter(v => v !== first), first];
const duel = (a, b, o = {}) => createBout({ fighters: [someone(a), someone(b)], rounds: 3, ...o });
const draw = (mix, hand) => { let r = Math.random(); for (let i = 0; i < hand.length; i++) if ((r -= mix[i]) <= 0) return hand[i]; return hand.at(-1); };

test('the solver finds the known answers', () => {
  const rps = solve([0, -1, 1, 1, 0, -1, -1, 1, 0], 3, 3, 400);
  assert.ok(Math.abs(rps.value) < 0.01 && rps.x.every(p => Math.abs(p - 1 / 3) < 0.03));
  assert.ok(Math.abs(solve([2, -1, -1, 1], 2, 2, 600).value - 0.2) < 0.01); // matching pennies, uneven
  assert.equal(solve([3, 5, 1, 2], 2, 2).value, 3);
});

test('exact values: even hands are worth nothing, and swapping them turns the sign', () => {
  const { value } = calculator();
  assert.equal(value([1, 2, 3, 4], [1, 2, 3, 4], [2, 5, 6, 9], 3), 0);
  assert.equal(value([5, 6, 7], [1, 2, 3], [2, 5, 6], 3), 16, 'every card beats every card');
  assert.equal(value([2, 5, 9], [3, 4, 8], [1, 2, 3], 0), -value([3, 4, 8], [2, 5, 9], [1, 2, 3], 0));
});

test('what was learnt agrees with working it all out', () => {
  const exact = calculator({ exact: 5 });
  let off = 0, all = 0;
  for (let i = 0; i < 60; i++) {
    const { a, b, prizes, carry } = position(5), v = exact.value(a, b, prizes, carry);
    off += (v - estimate(a, b, prizes, carry)) ** 2;
    all += v * v;
  }
  assert.ok(off / all < 0.06, `${(100 * off / all).toFixed(1)}% unexplained`);
});

test('a bot never uses what it cannot see: the order of the deck, or your bid', () => {
  const seed = () => { let x = 7; return () => (x = (x * 16807) % 2147483647) / 2147483647; }, t = duel('surgeon', 'surgeon');
  turnUp(t, { deck: order(9) });
  const before = [1, 2, 3].map(() => decide(t, 1, seed()));
  t.deck.reverse();
  bid(t, 0, 13);
  assert.deepEqual([1, 2, 3].map(() => decide(t, 1, seed())), before);
});

test('a clear head goes for the finish and spends nothing on crumbs', () => {
  const t = duel('machine', 'machine');
  turnUp(t, { deck: order(1) });
  const small = think(t, 0).reduce((s, p, i) => s + p * (i + 1), 0);
  assert.ok(small < 4, `bids ${small} on one damage`);
  t.phase = 'idle'; t.hand = 0;
  t.players[1].stack = 12;
  turnUp(t, { deck: order(13) });
  t.players[0].hand = t.players[0].hand.slice(1); // his king is gone, yours isn't
  t.players[1].hand = t.players[1].hand.slice(0, -1);
  assert.ok(think(t, 0).at(-1) > 0.9, 'the king finishes him, whatever he does');
});

test('chances follow health, the scorecards and the round', () => {
  const t = duel('machine', 'machine'), at = (mine, his, net = 0) => chances(t, 0, mine, his, net, 0, 40, 25);
  assert.ok(Math.abs(at(80, 80) - 0.5) < 0.02);
  assert.ok(at(80, 30) > 0.7 && at(30, 80) < 0.3);
  assert.ok(at(80, 80, 20) > at(80, 80));
  t.cards = [[10, 9]];
  assert.ok(at(80, 80) > 0.55);
});

test('he learns how you bid', () => {
  const t = duel('mirror', 'reader');
  turnUp(t, { deck: order(12) });
  assert.equal(read(t, 1).trust, 0);
  Object.assign(t.players[0].habit, { n2: 12, s2: -9.6, q2: 7.8 }); // twelve times next to nothing on a big one
  const { p, trust } = read(t, 1);
  assert.ok(trust > 0.6 && p[0] + p[1] + p[2] + p[3] > 0.7);
  const cost = think(t, 1).reduce((s, x, i) => s + x * (i + 1), 0), blind = think(t, 1, 0).reduce((s, x, i) => s + x * (i + 1), 0);
  assert.ok(cost < blind, 'so he wins it for less');
  assert.equal(outlook(t, 1).m.length, 169);
});

const score = (a, b, brains, n) => { let w = 0; for (let i = 0; i < n; i++) { const { winner } = playBout({ fighters: [someone(a), someone(b)], rounds: 3 }, brains).outcome; w += winner === 0 ? 1 : winner < 0 ? 0.5 : 0; } return w / n; };
test('thinking beats going by feel, clearly', () => {
  const clear = (t, s) => draw(think(t, s), t.players[s].hand), habit = (t, s) => draw(feel(t, s), t.players[s].hand);
  const won = score('machine', 'mirror', [clear, habit], 100);
  assert.ok(won > 0.65, `won ${won}`);
});
test('smart fighters beat dull ones', () => {
  const won = (score('surgeon', 'gambler', [], 60) + score('reader', 'brawler', [], 60)) / 2;
  assert.ok(won > 0.6, `won ${won}`);
});
