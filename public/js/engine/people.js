// Turns a playing style and a temperament into one particular person, the way
// Poker Noir does: everything finer follows from the seed, so nothing else needs saving.
import { PERSONALITIES, TEMPERS } from '../data/styles.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Stable pseudo-random number in [0,1) for a string. */
export function hash(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export const weighted = (entries, r) => {
  let left = r * entries.reduce((s, [, w]) => s + w, 0);
  for (const [v, w] of entries) if ((left -= w) <= 0) return v;
  return entries[0][0];
};

export const styleOf = id => PERSONALITIES.find(x => x.id === id);
export const temperOf = id => TEMPERS.find(x => x.id === id);

/** How well someone reads people: their style's, give or take. */
export const iqOf = (style, seed) => clamp(styleOf(style).iq + (hash(`skill:${seed}`) - 0.5) * 0.24, 0.04, 1);

export function traitOf(style, temper, seed) {
  const h = salt => hash(`${salt}:${seed}`);
  const around = (v, range, salt, lo, hi) => clamp(v + (h(salt) - 0.5) * range, lo, hi);
  const base = styleOf(style), mood = temperOf(temper);
  return {
    ...base, iq: iqOf(style, seed), temper, reads: base.reads ?? 1,
    over: around(base.over, 0.08, 'over', -0.35, 0.35), greed: around(base.greed, 0.1, 'greed', -0.5, 0.5),
    save: around(base.save, 0.1, 'save', -0.5, 0.5), wild: around(base.wild, 0.05, 'wild', 0.03, 0.5),
    tempo: around(base.tempo, 0.24, 'tempo', 0.58, 1.65), tiltSens: clamp(around(base.tiltSens, 0.5, 'tilt', 0.1, 2) * (mood.tilt ?? 1), 0.1, 2.2),
    // What happens when he loses his cool: he overbids, goes after you whatever it costs, or hides.
    onTilt: mood.onTilt && h('mood') < 0.6 ? mood.onTilt : weighted([['spew', 4], ['stubborn', 3], ['scared', 2]], h('ontilt'))
  };
}

/** The holds fights end with, the common ones more than once. */
const HOLDS = ['Rear-naked choke', 'Rear-naked choke', 'Rear-naked choke', 'Guillotine', 'Guillotine', 'Armbar', 'Armbar', 'Triangle choke', 'Triangle choke', 'Arm triangle', 'Kimura', 'D’Arce choke', 'Heel hook', 'Kneebar', 'Anaconda choke', 'Ezekiel choke'];
/** How a bout was finished follows from the bout itself, so the log needn't say. */
export const holdFor = (week, a, b) => HOLDS[Math.floor(hash(`hold:${week}${[a, b].sort().join()}`) * HOLDS.length)];
