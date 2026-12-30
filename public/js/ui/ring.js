// Fight night on screen: turn up the damage, wait for your card and his, turn them
// over, and show who got hit. The rules themselves are in engine/bout.js.
import { app } from '../app.js';
import { closeBout, foeOf, scoutReport } from '../career/career.js';
import { finishText, fullName, orgShort, placeWord } from '../career/world.js';
import { artOf } from '../data/arts.js';
import { LINES } from '../data/lines.js';
import { decide, thinkTime } from '../engine/bot.js';
import { atStake, bid, cardName, corner, ending, isBig, retire, roundNet, settle, stopFor, tapFor, toCome, totals, turnUp, worth } from '../engine/bout.js';
import { cardBack, cardFace } from './cardView.js';
import { belt, $, ICON, brief, esc, faceOf, moved, plural, setHTML, signed, toast } from './dom.js';
import { confirm, openGym, openRules } from './gym.js';
import { openSettings } from './settings.js';
import { closeSheet, isSheetOpen, openSheet } from './sheet.js';
import { sfx } from './sfx.js';
import { openStart } from './start.js';

let t = null, foe = null;  // the bout, and who is in the other corner
let run = 0;               // bumped to cancel whatever the loop is doing
let skip = null;           // ends the current pause early
let answer = null;         // resolves with your card
let chosen = null;         // the card you have picked out but not put down yet
let ui;

const fresh = () => ({ foeIn: false, open: false, dealing: false });
const cardOf = (v, s) => ({ r: v === 1 ? 14 : v, s }); // the ace is low here
const suitOf = seat => (sideOf(seat) === 'red' ? 'h' : 's');
const c = () => app.career;
const sideOf = seat => (seat === (t.red ?? 0) ? 'red' : 'blue'); // your corner depends on the rankings
const hero = () => t.players[0];
const him = () => t.players[1];
const pick = a => a[Math.floor(Math.random() * a.length)];
const ahead = net => (net > 0 ? `${net} up` : net < 0 ? `${-net} down` : 'level');
const still = () => document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches;

/* --------------------------------------------------------------- lifecycle */

export function bindRing() {
  $('btn-menu').innerHTML = ICON.menu;
  $('btn-menu').onclick = openMenu;
  $('btn-score').onclick = openScore;
  $('btn-sound').onclick = () => { app.set({ sound: !app.cfg.sound }); sfx.crowd(true); drawChrome(); };
  $('dock').onclick = e => { const b = e.target.closest('[data-do]'); if (b) DOCK[b.dataset.do]?.(); };
  $('hero-cards').onclick = e => { const b = e.target.closest('[data-v]'); if (b) choose(Number(b.dataset.v)); };
  $('corner-foe').onclick = openFoe;
  document.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', () => { if (t) sfx.crowd(!document.hidden); });
}

/** @param {boolean} [entrance] coming in from the gym rather than back to a saved fight */
export function openRing(entrance = false) {
  t = c().bout;
  foe = foeOf(c());
  ui = fresh();
  chosen = null;
  for (const [id, seat] of [['corner-you', 0], ['corner-foe', 1]]) for (const x of ['red', 'blue']) $(id).classList.toggle(x, sideOf(seat) === x);
  $('arena').querySelector('.canvas').classList.toggle('swap', sideOf(0) === 'blue');
  $('arena').querySelector('.canvas').style.setProperty('--per', t.size > 10 ? 7 : 5);
  $('start').hidden = $('gym').hidden = true;
  $('ring').hidden = false;
  $('say').hidden = true;
  $('fx').innerHTML = '';
  if ($('toast').matches(':popover-open')) $('toast').hidePopover();
  $('arena').querySelector('.count')?.remove(); // left over if you went out during a knockdown
  sfx.crowd(true);
  draw();
  if (entrance && !t.handNum) return openTape();
  loop();
}

function leave(to = openGym) {
  run++;
  stopClock();
  t = answer = skip = null;
  sfx.crowd(false);
  closeSheet();
  to();
}

/** Tale of the tape: who, how long, and what your camp was worth. */
function openTape() {
  const { fight } = c(), side = (f, p) => `<div><p class="corner-name ${sideOf(p.id)}">${sideOf(p.id) === 'red' ? 'Red' : 'Blue'} corner</p><div class="face ${sideOf(p.id)}">${faceOf(f, c().week, { side: sideOf(p.id) })}</div><b>${esc(f.nick ? `“${f.nick}”` : f.first)}</b><b>${esc(f.last)}</b><div class="big tabular">${p.stack}</div><span class="muted">health</span><span class="muted art">${artOf(f.art).name}</span></div>`;
  openSheet({
    title: fight.event, locked: true,
    render: () => `<div class="duel">${side(c().me, hero())}${side(foe, him())}</div>
      <p class="hint" style="text-align:center">${t.rounds} rounds, cards ace to ${t.size === 13 ? 'king' : 'ten'} · ${esc(fight.venue)}</p>
      ${app.cfg.chat ? `<p class="quote" style="text-align:center">${esc(pick(LINES[foe.temper].intro))}</p>` : ''}
      <button class="btn primary" data-do="go">Touch gloves</button>`,
    on: { go: () => { closeSheet(); sfx.bell(1); loop(); } }
  });
}

/* --------------------------------------------------------------- main loop */

function wait(ms, id) {
  return new Promise(resolve => {
    let left = ms * app.pace(), last = performance.now();
    const done = () => { clearInterval(timer); if (skip === done) skip = null; resolve(id === run); };
    const timer = setInterval(() => {
      const now = performance.now();
      if (!isSheetOpen() && !document.hidden) left -= now - last; // a sheet on top stops the clock
      last = now;
      if (left <= 0) done();
    }, 40);
    skip = done;
  });
}

async function loop() {
  const id = ++run;
  while (id === run) {
    if (t.between) return openCorner();
    if (t.phase === 'bid') {
      if (!await exchange(id)) return;
    } else if (t.phase === 'reveal') {
      if (!await land(id)) return;
    } else if (t.outcome) {
      return finish(id);
    } else if (t.phase === 'corner') {
      corner(t);
      t.between = true;
      app.save();
    } else {
      const first = t.hand === 0;
      turnUp(t);
      app.save();
      ui = { ...fresh(), dealing: first };
      sfx.deal();
      feed(danger());
      draw();
      ui.dealing = false;
      if (first && !await wait(420, id)) return;
    }
  }
}

/** Both put a card down. His is chosen before you touch yours, so nobody can peek. */
async function exchange(id) {
  if (him().bid === null) {
    bid(t, 1, decide(t, 1));
    app.save();
  }
  const ready = wait(thinkTime(t, him()), id).then(on => {
    if (on && !ui.foeIn) { ui.foeIn = true; sfx.fold(); draw(); }
    return on;
  });
  if (hero().bid === null) {
    const card = hero().hand.length === 1 ? hero().hand[0] : await heroTurn(id);
    if (id !== run) return false;
    bid(t, 0, card);
    chosen = null;
    app.save();
    sfx.check();
    draw();
  }
  if (!await ready) return false;
  return wait(260, id);
}

/** Both cards over, and somebody gets hit. Returns false if the loop was cancelled. */
async function land(id) {
  ui.open = ui.foeIn = true;
  sfx.deal();
  draw();
  if (!await wait(560, id)) return false;
  ui.open = false; // the next drawing takes them from the result
  const r = settle(t), left = t.deck.length;
  app.save();
  feed(r.clinch ? `Clinch<small>${left ? `${r.stake} stays on the mat for the next one` : 'The horn breaks it up'}</small>` : `${r.winner === 0 ? 'You land' : `${esc(foe.last)} lands`} ${r.damage}<small>${cardName(r.bids[r.winner])} beats ${cardName(r.bids[1 - r.winner])}</small>`);
  if (r.clinch) sfx.check();
  else hit(r.hurt, r.damage);
  draw();
  if (!r.clinch && Math.random() < (r.damage >= 16 ? 0.7 : r.damage >= 10 ? 0.18 : 0.03)) say(LINES[foe.temper][r.hurt === 1 ? 'hurt' : 'hit'], 500);
  const hold = !app.cfg.autoDeal && !t.outcome && !r.bell; // the next exchange waits for you
  if ((!hold || r.down) && !await wait(r.down || r.end ? 1500 : r.stake >= 14 || r.clinch ? 1700 : 1250, id)) return false;
  if (r.end) return stoppage(id, r);
  if (r.down && !await scramble(id, r.hurt)) return false;
  if (r.bell) {
    sfx.bell(t.outcome ? 3 : 1);
    feed(t.outcome ? 'That’s the fight' : `End of round ${t.round}`);
    return wait(1200, id);
  }
  if (hold && !app.cfg.autoDeal) {
    ui.hold = true;
    drawDock();
    await new Promise(resolve => { skip = resolve; });
    ui.hold = false;
    skip = null;
  }
  return id === run;
}

/** What this exchange could end, if anything. */
function danger() {
  const stake = atStake(t), big = t.pile.some(v => isBig(t, v)), word = { KO: 'a knockout', TKO: 'a stoppage', Submission: 'a submission' };
  const mine = ending(hero(), him().stack, stake, big), his = ending(him(), hero().stack, stake, big);
  if (mine && his) return 'This one can end it<small>for either of you</small>';
  if (mine) return `You can finish him<small>Win this and it’s ${word[mine]}</small>`;
  if (his) return `He can finish you<small>Lose this and it’s ${word[his]}</small>`;
  return '';
}

/** Big words over the cage, one after another. Each is [text, small print, pause, sound]. */
async function banner(id, steps) {
  const el = document.createElement('div');
  el.className = 'count ko';
  $('arena').append(el);
  for (const [big, small, ms, sound] of steps) {
    el.innerHTML = `<strong class="beat">${big}</strong><b>${small}</b>`;
    sound?.();
    if (!await wait(ms, id)) { el.remove(); return false; }
  }
  el.remove();
  return true;
}

/** Nobody counts in here. Down means the other man follows, and you have to survive it. */
const scramble = (id, seat) => {
  const who = seat === 0 ? 'You’re' : `${esc(foe.last)} is`, on = seat === 0 ? 'He’s on top of you' : 'You’re on top of him', blow = () => { sfx.punch(0.45); if (seat === 0) navigator.vibrate?.(40); };
  return banner(id, [['Down!', `${who} hurt`, 700, sfx.count], ['Down!', on, 520, blow], ['Down!', on, 520, blow], ['Back up', seat === 0 ? 'You’re still in this' : 'He survives', 950]]);
};

/** The end, by whichever way it came. */
function stoppage(id, r) {
  const o = t.outcome, mine = o.winner === 0, end = () => { sfx.bell(3); if (mine) sfx.cheer(); }, round = `Round ${o.round}`;
  if (o.method === 'Submission') return banner(id, [['It’s in!', esc(o.hold), 1100, () => sfx.heartbeat(1)], ['Tap!', mine ? `${esc(foe.last)} gives up` : 'You had to tap', 1000, () => { sfx.check(); }], ['Submission', `${esc(o.hold)}, ${round.toLowerCase()}`, 2200, end]]);
  if (o.method === 'KO') return banner(id, [['Knockout', round, 2500, end]]);
  return banner(id, [...(r.stake >= 17 ? [['Down!', 'The referee is watching closely', 800, () => sfx.punch(0.5)]] : []), ['TKO', `The referee has seen enough, ${round.toLowerCase()}`, 2500, end]]);
}

/* --------------------------------------------------------------- your turn */

async function heroTurn(id) {
  if (!hero().hand.includes(chosen)) chosen = null;
  sfx.turn();
  const card = await new Promise(resolve => { answer = resolve; startClock(id); draw(); });
  stopClock();
  return card;
}

/** One tap picks a card out, a second one (or the button) puts it down. */
function choose(v) {
  if (!t || !hero().hand.includes(v) || hero().bid !== null) return;
  if (chosen === v && answer) return putDown();
  chosen = v;
  sfx.tick();
  draw();
}
function putDown() {
  if (chosen === null || !answer) return;
  const done = answer;
  answer = null;
  done(chosen);
}

const CLOCK = 20;
let ticking = null;
function startClock(id) {
  stopClock();
  if (!app.cfg.shotClock) return;
  ui.clock = CLOCK;
  ticking = setInterval(() => {
    if (id !== run) return stopClock();
    if (isSheetOpen() || document.hidden) return;
    if (--ui.clock <= 0) {
      chosen ??= hero().hand[0];
      toast(`Out of time: you bid the ${cardName(chosen)}`);
      return putDown();
    }
    if (ui.clock <= 5) sfx.tick();
    const el = $('corner-you').querySelector('.clock'); // only this, so nothing around it moves
    if (!el) return;
    el.textContent = ui.clock;
    el.classList.toggle('late', ui.clock <= 5);
  }, 1000);
}
function stopClock() {
  clearInterval(ticking);
  ui.clock = 0;
}

/** Something changed in Settings while the fight was on. */
function changed() {
  sfx.crowd(true);
  if (answer && !app.cfg.shotClock) stopClock();
  else if (answer && !ui.clock) startClock(run);
  if (ui.hold && app.cfg.autoDeal) skip?.();
  draw();
}

/* ----------------------------------------------------------------- drawing */

const feed = html => setHTML($('feed'), html);

function drawChrome() {
  setHTML($('btn-sound'), app.cfg.sound ? ICON.sound : ICON.mute);
  const done = t.phase === 'idle' || t.phase === 'corner' ? t.hand : t.hand - 1;
  setHTML($('bar-info'), `<b>Round ${t.round} of ${t.rounds}</b><div class="pips" role="img" aria-label="Exchange ${t.hand} of ${t.size}">${Array.from({ length: t.size }, (_, i) => `<i class="${i < done ? 'done' : i === done ? 'now' : ''}"></i>`).join('')}</div>`);
  const [a, b] = totals(t);
  setHTML($('btn-score'), `<b class="tabular">${t.cards.length ? `${a}–${b}` : '0–0'}</b>Cards`);
}

function draw() {
  if (!t) return;
  drawChrome();
  drawFighter($('corner-you'), hero(), c().me);
  drawFighter($('corner-foe'), him(), foe);
  const r = t.phase === 'idle' || t.phase === 'corner' ? t.result : null, pile = r ? r.pile : t.pile, stake = r ? r.stake : atStake(t);
  setHTML($('pot'), pile.length ? `${r && !r.clinch ? 'Landed' : 'At stake'}<b class="tabular">${stake}</b>` : '');
  const face = seat => {
    const v = r ? r.bids[seat] : t.players[seat].bid, s = suitOf(seat), name = `<small>${seat ? esc(foe.last) : 'You'}</small>`;
    const down = v !== null && !r && !ui.open && (seat === 0 || ui.foeIn);
    const card = r || (ui.open && v !== null) ? cardFace(cardOf(v, s), r ? (r.winner === seat ? 'win' : r.clinch ? '' : 'dim') : 'flip', undefined, '--n:0') : down ? cardBack('deal') : '<div class="card slot"></div>';
    return `<div class="bid">${card}${name}</div>`;
  };
  setHTML($('board'), pile.length ? `${face(0)}<div class="pile" style="--c:${pile.length}">${pile.map((v, i) => `<div class="prize" style="--i:${i}">${cardFace(cardOf(v, 'd'), i === pile.length - 1 && !r ? 'deal' : '')}${pile.length === 1 && worth(t, v) > v ? `<em title="The three biggest cards hit harder">+${worth(t, v) - v}</em>` : ''}</div>`).join('')}</div>${face(1)}` : '');
  // What he still holds, and what is still to come: anyone could count it, so the game does it for you.
  const row = (label, all, have, s) => `<span>${label}</span><span class="minis s-${s}">${all.map(v => `<i class="${have.includes(v) ? '' : 'gone'}">${cardName(v)}</i>`).join('')}</span>`;
  const all = Array.from({ length: t.size }, (_, i) => i + 1), started = t.hand > 0, count = app.cfg.counts && started;
  setHTML($('foe-left'), count ? row('He holds', all, him().hand.filter(v => !ui.open || v !== him().bid), suitOf(1)) : '');
  setHTML($('to-come'), count ? row('To come', all, toCome(t), 'd') : '');
  drawHand(all);
  drawDock();
}

/** Your cards keep their places, so the one you want is always where it was. */
function drawHand(all) {
  const h = hero(), s = suitOf(0), can = h.bid === null && t.phase !== 'corner' && !t.outcome;
  setHTML($('hero-cards'), t.hand ? all.map(v => (h.hand.includes(v) && v !== h.bid
    ? `<button class="own ${chosen === v ? 'chosen' : ''}" data-v="${v}" aria-pressed="${chosen === v}" aria-label="${cardName(v)}" ${can ? '' : 'disabled'}>${cardFace(cardOf(v, s), ui.dealing ? 'deal' : '')}</button>`
    : '<span class="own"><div class="card slot"></div></span>')).join('') : '');
}

function drawFighter(el, p, f) {
  const thinking = t.phase === 'bid' && (p.id ? !ui.foeIn : p.bid === null), net = roundNet(t, p.id), hp = p.stack;
  el.classList.toggle('turn', thinking);
  setHTML(el.querySelector('.face'), faceOf(f, c().week, { side: sideOf(p.id), health: hp }));
  el.querySelector('.who-name').textContent = p.id ? f.last : 'You';
  const num = el.querySelector('.health');
  num.textContent = hp;
  num.classList.toggle('low', hp <= 30);
  // Up to 100 fills the bar; anything above shows as gold on top.
  const w = `${Math.min(100, hp)}%`;
  for (const k of ['.lag', '.now']) el.querySelector(k).style.setProperty('--w', w);
  el.querySelector('.extra').style.setProperty('--w', `${Math.max(0, Math.min(100, hp - 100))}%`);
  const state = t.phase !== 'bid' ? '' : p.id ? (ui.foeIn ? '<span class="badge">Card down</span>' : '<span class="thinking" aria-label="Thinking"><i></i><i></i><i></i></span>') : p.bid !== null ? '<span class="badge">Card down</span>' : '';
  setHTML(el.querySelector('.who-foot'), `${!p.id && ui.clock ? `<span class="clock tabular ${ui.clock <= 5 ? 'late' : ''}" aria-label="${ui.clock} seconds left">${ui.clock}</span>` : ''}${state}${net ? `<span class="tagline tabular ${net > 0 ? 'up' : 'down'}">${ahead(net)} this round</span>` : ''}`);
}

function drawDock() {
  const btn = (d, label, cls = '', attrs = '') => `<button class="btn ${cls}" data-do="${d}" ${attrs}>${label}</button>`;
  setHTML($('dock'), t.phase === 'bid' && hero().bid === null && hero().hand.length > 1
    ? btn('bid', chosen === null ? 'Choose a card' : `Bid the ${cardName(chosen)}`, 'primary', chosen === null ? 'disabled' : '')
    : btn('skip', ui.hold ? 'Next exchange' : `${ICON.skip} Continue`, ui.hold ? 'primary' : ''));
}

const DOCK = { bid: putDown, skip: () => skip?.() };

function onKey(e) {
  if (!t || $('ring').hidden || isSheetOpen() || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  if (e.key === ' ' || e.key === 'Enter') {
    if (e.target.closest('button') && !e.target.closest('.own')) return;
    e.preventDefault();
    return void $('dock').querySelector('button:not(:disabled)')?.click();
  }
  const { hand } = hero(), step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (step && hand.length) {
    e.preventDefault();
    const at = hand.indexOf(chosen);
    return pickOut(hand[at < 0 ? (step > 0 ? 0 : hand.length - 1) : Math.max(0, Math.min(hand.length - 1, at + step))]);
  }
  const v = { a: 1, 0: 10, j: 11, q: 12, k: 13 }[e.key.toLowerCase()] ?? (Number(e.key) || 0);
  if (v) pickOut(v);
}
const pickOut = v => { if (v !== chosen) choose(v); };

/* ----------------------------------------------------------------- effects */

const point = el => { const a = $('fx').getBoundingClientRect(), r = el.getBoundingClientRect(); return { x: r.left - a.left + r.width / 2, y: r.top - a.top + r.height / 2 }; };
const cornerOf = seat => $(seat === 0 ? 'corner-you' : 'corner-foe');

/** Damage lands: the face rocks back, and the number says how badly. */
function hit(seat, damage) {
  const x = Math.min(1, damage / 26);
  sfx.punch(x);
  if (seat === 0) navigator.vibrate?.(30 + x * 150);
  if (still()) return;
  const box = cornerOf(seat).querySelector('.face'), p = point(box), dir = seat === 0 ? 1 : -1, far = 5 + x * 20;
  box.animate([{ transform: 'none' }, { transform: `translate(${far * 0.5}px, ${dir * far}px) rotate(${dir * (4 + x * 14)}deg)`, filter: 'brightness(2.2)', offset: 0.14 }, { transform: `translate(${-far * 0.3}px, ${dir * far * 0.3}px) rotate(${-dir * x * 6}deg)`, offset: 0.45 }, { transform: 'none' }], { duration: 420 + x * 350, easing: 'ease-out' });
  if (x > 0.3) $('arena').querySelector('.canvas').animate([0, -x * 9, x * 7, -x * 4, 0].map((d, i) => ({ transform: `translate(${i % 2 ? d : -d}px, ${d}px)` })), { duration: 340 });
  const burst = document.createElement('div');
  burst.className = 'burst';
  burst.innerHTML = '<svg viewBox="0 0 100 100"><path d="M50 2L59 32L88 14L70 42L98 50L70 58L88 86L59 68L50 98L41 68L12 86L30 58L2 50L30 42L12 14L41 32Z" fill="#fff"/><path d="M50 22L56 40L72 30L62 46L78 50L62 54L72 70L56 60L50 78L44 60L28 70L38 54L22 50L38 46L28 30L44 40Z" fill="#E9BE5A"/></svg>';
  $('fx').append(burst);
  const s = 0.45 + x * 1.1, at = k => `translate(${p.x - 55}px, ${p.y - 55}px) scale(${k})`;
  burst.animate([{ transform: at(s * 0.3), opacity: 1 }, { transform: at(s), opacity: 1, offset: 0.4 }, { transform: at(s * 1.15), opacity: 0 }], { duration: 330, easing: 'ease-out', fill: 'both' }).finished.catch(() => {}).finally(() => burst.remove());
  float(seat, `−${damage}`, damage >= 15 ? 'big' : '');
}

function float(seat, text, cls) {
  const el = document.createElement('div'), p = point(cornerOf(seat).querySelector('.face'));
  el.className = `damage ${cls}`;
  el.textContent = text;
  $('fx').append(el);
  const at = y => `translate(${p.x - el.offsetWidth / 2 + 6}px, ${p.y - el.offsetHeight / 2 + y}px)`, up = seat === 0 ? -1 : 1;
  el.animate([{ transform: at(0), opacity: 0 }, { transform: at(up * 26), opacity: 1, offset: 0.15 }, { transform: at(up * 46), opacity: 1, offset: 0.75 }, { transform: at(up * 56), opacity: 0 }], { duration: 1500, easing: 'ease-out', fill: 'both' }).finished.catch(() => {}).finally(() => el.remove());
}

let sayTimer;
function say(lines, delay = 0) {
  if (!app.cfg.chat) return;
  clearTimeout(sayTimer);
  sayTimer = setTimeout(() => {
    if (!t) return;
    $('say').hidden = true;
    $('say').textContent = pick(lines);
    void $('say').offsetWidth;
    $('say').hidden = false;
    sayTimer = setTimeout(() => { $('say').hidden = true; }, 2600);
  }, delay);
}

/* ------------------------------------------------------------------ sheets */

const scorecard = () => {
  const [a, b] = totals(t);
  return `<div class="scroll-x"><table class="cards-table"><tr><th>Round</th><th>You</th><th>${esc(foe.last)}</th><th>Damage</th></tr>${t.cards.map(([x, y], i) => `<tr><td>${i + 1}</td><td class="${x >= y ? 'won' : 'lost'}">${x}</td><td class="${y >= x ? 'won' : 'lost'}">${y}</td><td>${signed(t.nets[i])}</td></tr>`).join('')}<tr><td>Total</td><td>${a}</td><td>${b}</td><td></td></tr></table></div>`;
};

/** What a good trainer would have noticed. */
function advice() {
  const [a, b] = totals(t), p = him(), left = t.rounds - t.round + 1, out = [];
  if (left === 1 && a - b <= -2) out.push('You’re behind. The judges won’t save you now: go and finish him.');
  else if (left === 1 && a - b >= 2) out.push('It’s yours if you stay on your feet. No heroics.');
  else if (left === 1) out.push('It comes down to this round. Take it.');
  else if (hero().stack <= 45) out.push(p.kind === 'grapple' ? `You’re hurt, and he’s a grappler. Lose one of the three big cards with ${tapFor(p)} or less left after it, and you tap.` : 'You’re hurt. Keep a high card back for the kings and queens.');
  else if (p.stack <= 45) out.push('He’s hurt! Win one of the big ones and you can finish him.');
  const h = p.habit, off = k => (h[`n${k}`] >= 3 ? h[`s${k}`] / h[`n${k}`] : 0);
  if (off(2) > 0.1) out.push('He pays too much for the big ones. Throw him your ace there and take the rest.');
  else if (off(2) < -0.16) out.push('He lets the big ones go. You don’t need your king to win them.');
  if (off(0) > 0.16) out.push('He overpays for small damage. Let him have it.');
  else if (off(0) < -0.1) out.push('He gives the small ones away. A low card is enough there.');
  if (off(1) > 0.14) out.push('He bids high in the middle. Make him waste those cards.');
  if (!out.length) out.push('Good. Nice and steady, same again.');
  return out.slice(0, 2).join(' ');
}

function openCorner() {
  const i = t.cards.length - 1, [x, y] = t.cards[i];
  draw();
  const col = (f, p) => `<div><div class="face ${sideOf(p.id)}">${faceOf(f, c().week, { health: p.stack, side: sideOf(p.id) })}</div><b>${p.id ? esc(foe.last) : 'You'}</b><div class="big tabular">${p.stack}</div><b class="up tabular">+${t.rest[p.id]}</b></div>`;
  openSheet({
    title: `Round ${i + 1}: ${x > y ? 'yours' : x < y ? 'his' : 'even'}, ${x}–${y}`, locked: true,
    render: () => `<div class="duel">${col(c().me, hero())}${col(foe, him())}</div>
      <div class="message">${esc(advice())}</div>
      ${scorecard()}
      <button class="btn primary pinned" data-do="go">Go: round ${t.round}</button>`,
    on: {
      go: () => {
        delete t.between;
        app.save();
        closeSheet();
        sfx.bell();
        if (Math.random() < 0.6) say(LINES[foe.temper].bell, 300);
        loop();
      }
    }
  });
}

async function finish(id) {
  const o = t.outcome, card = scorecard(), last = hero().stack, theirs = him().stack, points = o.method === 'Decision' || o.method === 'Draw';
  if (points && !await wait(500, id)) return;
  const f = foe, week = c().week, out = closeBout(c());
  app.save();
  if (out.result === 'W') { sfx.win(); if (points) sfx.cheer(); }
  const how = out.towel ? `You gave up in round ${out.round}` : out.method === 'KO' ? `Knockout, round ${out.round}` : out.method === 'TKO' ? `TKO, round ${out.round}` : out.method === 'Submission' ? `${out.hold}, round ${out.round}` : `${out.method === 'Draw' ? 'Draw' : 'Decision'}, ${out.totals.join('–')}`;
  const w = c().world, name = org => esc(orgShort(w, org)), pay = out.purse + (out.winPay || 0) + out.bonus;
  const trial = { stay: ['up', 'They liked what they saw. You have a UFC contract.'], again: ['', 'Close. The UFC wants to see more: you get one more fight.'], out: ['down', 'Not enough. The UFC sends you back to the WFA. Win your way up again.'] }[out.trial];
  const medal = { gold: '🥇 Gold', silver: '🥈 Silver', bronze: '🥉 Bronze' }[out.medal];
  openSheet({
    title: out.result === 'W' ? 'You won' : out.result === 'L' ? 'You lost' : 'A draw', locked: true,
    render: () => `<div class="duel"><div><div class="face ${sideOf(0)}">${faceOf(c().me, week, { health: last, side: sideOf(0) })}</div><b>You</b><span class="muted tabular">${last} left</span></div><div><div class="face ${sideOf(1)}">${faceOf(f, week, { health: theirs, side: sideOf(1) })}</div><b>${esc(f.last)}</b><span class="muted tabular">${theirs} left</span></div></div>
      <div class="verdict">${how}</div>
      ${out.won.length ? `<div class="new-belt ${out.won[0]}"><div class="pics">${belt(out.won[0], 'big')}</div><b>New ${name(out.won[0])} champion</b></div>` : ''}
      ${out.lost.length ? `<div class="message">${belt(out.lost[0])}You lost the ${name(out.lost[0])} title.</div>` : ''}
      ${trial ? `<div class="message ${trial[0]}"><b>${trial[1]}</b></div>` : out.down ? `<div class="message down"><b>Three defeats in a row.</b> The ${name(out.org)} lets you go. You’re back in the ${name(out.down)}.</div>` : ''}
      ${out.next === 'title' ? `<div class="message gold"><b>You’re next for the ${name(out.org)} title.</b></div>` : ''}
      ${out.invite ? `<div class="message gold"><b>Your phone rings: it’s the ${out.invite.toUpperCase()}.</b> The offer is waiting in the gym.</div>` : ''}
      ${medal ? `<div class="message">${medal} at the ${out.cup}</div>` : out.cupNext ? `<div class="message">Through to the ${out.cupNext.toLowerCase()}, next week.</div>` : out.cup ? `<div class="message">Out of the ${out.cup}.</div>` : ''}
      ${out.banned ? `<div class="message">Doctor’s orders: no fights for ${plural(out.layoff, 'week')}, and no sparring for ${plural(out.banned, 'week')}.</div>` : out.layoff ? `<p class="hint">You’re off for ${plural(out.layoff, 'week')}. You can sign the next fight and train for it meanwhile.</p>` : ''}
      <div class="facts"><div><b>${c().me.w}–${c().me.l}${c().me.d ? `–${c().me.d}` : ''}</b><span>${finishText(c().me)}</span></div><div><b>${pay ? brief(pay) : '–'}</b><span>${out.bonus ? `With a ${brief(out.bonus)} bonus` : out.winPay ? 'Purse and win bonus' : 'Purse'}</span></div><div><b>${c().pro ? `${placeWord(out.rank)} ${out.rankBefore ? moved(out.rankBefore - out.rank) : ''}` : signed(out.pts - out.ptsBefore)}</b><span>${c().pro ? (out.rankBefore !== out.rank ? `${name(out.org)}, was ${placeWord(out.rankBefore)}` : `${name(out.org)} ranking`) : 'Rating'}</span></div></div>
      ${t.cards.length ? card : ''}
      <button class="btn primary pinned" data-do="home">Back to the gym</button>`,
    on: { home: () => leave() }
  });
}

function openScore() {
  openSheet({ title: 'Scorecard', render: () => `${t.cards.length ? scorecard() : '<p class="muted">Nothing on the cards until the end of round one.</p>'}<p class="hint">This round so far: ${ahead(roundNet(t, 0))}. Knockdowns: you ${t.knockdowns[0]}, ${esc(foe.last)} ${t.knockdowns[1]}.</p>` });
}

function openFoe() {
  const p = him(), h = p.habit, known = scoutReport(foe, c().scouted[foe.id] || 0);
  const bids = k => { const n = h[`n${k}`], off = h[`s${k}`] / n; return n < 2 ? '–' : off > 0.12 ? 'Bids high' : off < -0.12 ? 'Bids low' : 'Matches it'; };
  const mood = p.tilt >= 55 ? 'Rattled' : p.confidence >= 72 ? 'Confident' : p.confidence <= 32 ? 'Doubting himself' : 'Composed';
  openSheet({
    title: fullName(foe),
    render: () => `<div class="facts"><div><b>${mood}</b><span>Mood</span></div><div><b>${bids(0)}</b><span>Small damage</span></div><div><b>${bids(1)}</b><span>Middle damage</span></div><div><b>${bids(2)}</b><span>Big damage</span></div></div>
      <div class="film stack">${known.map(x => `<div><b>${x.title}</b>${x.text ? `<p>${esc(x.text)}</p>` : `<div class="facts">${x.stats.map(([k, v]) => `<div><b class="tabular">${v}</b><span>${k}</span></div>`).join('')}</div>`}</div>`).join('') || '<p class="hint">You didn’t study any film of him.</p>'}</div>`
  });
}

function openMenu() {
  openSheet({
    title: 'Fight menu',
    render: () => `<button class="btn" data-do="settings">Settings</button><button class="btn" data-do="log">Fight log</button><button class="btn" data-do="rules">The rules</button><button class="btn" data-do="out">Back to main menu</button><p class="hint" style="text-align:center">The fight is saved. You can go on from here later.</p><button class="btn danger" data-do="towel">Throw in the towel</button>`,
    on: {
      settings: () => openSettings({ back: openMenu, changed }), rules: openRules, out: () => leave(openStart),
      log: () => openSheet({ title: 'Fight log', render: () => `<div class="list">${t.log.slice().reverse().map(l => `<div class="${l.startsWith('—') ? 'hand-rule' : ''}">${esc(l)}</div>`).join('')}</div>` }),
      towel: () => confirm('Throw in the towel?', 'It counts as a stoppage loss.', 'Give up', () => { retire(t); app.save(); answer = null; finish(++run); })
    }
  });
}
