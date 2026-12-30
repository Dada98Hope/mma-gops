// Playing styles and temperaments. A style is how someone bids when he goes by feel:
//   over   how far above (or below) the size of the damage he bids, over the whole round
//   greed  extra for the big ones, taken from the small ones; below zero he does the opposite
//   save   how much he keeps his best cards for later
//   wild   how much his bids jump around
//   steps  a habit of its own, handled in engine/bot.js
// iq is how much he thinks instead: the better ones work out what a bid is worth, mix
// their cards so they can't be read, and learn how you bid.
export const PERSONALITIES = [
  { id: 'mirror', name: 'The Mirror', desc: 'Bids the size of the damage, almost to the card. Solid, and easy to read once you know.', over: 0, greed: 0, save: 0, wild: 0.05, tempo: 0.9, tiltSens: 0.4, iq: 0.18 },
  { id: 'headhunter', name: 'Headhunter', desc: 'Lives for the big shots. Throws his best cards at kings and queens and gives the rest away.', over: 0, greed: 0.35, save: 0, wild: 0.09, tempo: 0.85, tiltSens: 1.0, iq: 0.30 },
  { id: 'jabber', name: 'The Jabber', desc: 'Happy to take the small ones all night. Goes missing when it gets expensive.', over: 0.06, greed: -0.35, save: 0, wild: 0.10, tempo: 0.95, tiltSens: 0.5, iq: 0.34 },
  { id: 'brawler', name: 'The Brawler', desc: 'Bids too much for everything and has nothing left at the end of the round.', over: 0.24, greed: 0, save: -0.1, wild: 0.12, tempo: 0.72, tiltSens: 1.4, iq: 0.10 },
  { id: 'sleeper', name: 'The Sleeper', desc: 'Lets you win early and keeps his high cards for the end of the round.', over: -0.14, greed: 0, save: 0.35, wild: 0.08, tempo: 1.2, tiltSens: 0.3, iq: 0.52 },
  { id: 'sprinter', name: 'The Sprinter', desc: 'Starts every round with his best cards. Weather the storm and he is empty.', over: 0.1, greed: 0.05, save: -0.35, wild: 0.08, tempo: 0.7, tiltSens: 0.8, iq: 0.26 },
  { id: 'gambler', name: 'The Gambler', desc: 'Nobody knows what comes next, himself included.', over: 0, greed: 0, save: 0, wild: 0.42, tempo: 0.8, tiltSens: 1.1, iq: 0.08 },
  { id: 'sniper', name: 'The Sniper', desc: 'Goes just one card above the damage, again and again, to beat you by a hair.', over: 0.09, greed: 0, save: 0, wild: 0.04, tempo: 1.0, tiltSens: 0.3, iq: 0.48 },
  { id: 'miser', name: 'The Miser', desc: 'Hates paying for anything. Dumps low cards and hopes you waste your high ones.', over: -0.2, greed: 0.05, save: 0.15, wild: 0.08, tempo: 1.2, tiltSens: 0.6, iq: 0.40 },
  { id: 'dumper', name: 'The Dodger', steps: 'dodge', desc: 'Throws his lowest card at your biggest shots and wins what comes after.', over: 0.06, greed: 0.05, save: 0, wild: 0.08, tempo: 1.05, tiltSens: 0.4, iq: 0.62 },
  { id: 'echo', name: 'Copycat', steps: 'echo', desc: 'Bids what you bid last time, or close to it.', over: 0, greed: 0, save: 0, wild: 0.08, tempo: 0.85, tiltSens: 0.6, iq: 0.22 },
  { id: 'answer', name: 'Counter Puncher', steps: 'answer', desc: 'Hit him, and the next bid is a big one.', over: 0, greed: 0.08, save: 0.05, wild: 0.09, tempo: 0.95, tiltSens: 0.7, iq: 0.56 },
  { id: 'front', name: 'Front-Runner', steps: 'front', desc: 'Fearless while he is winning. Shrinks as soon as he falls behind.', over: 0.06, greed: 0.05, save: 0, wild: 0.09, tempo: 0.9, tiltSens: 0.9, iq: 0.42 },
  { id: 'clincher', name: 'The Clincher', steps: 'clinch', desc: 'Loves a clinch. When there is more on the mat, he goes all in for it.', over: 0, greed: 0.1, save: 0.05, wild: 0.08, tempo: 1.1, tiltSens: 0.4, iq: 0.58 },
  { id: 'grinder', name: 'The Grinder', desc: 'Takes the middle of the deck and lets others fight over the kings.', over: 0.05, greed: -0.18, save: 0.05, wild: 0.08, tempo: 1.0, tiltSens: 0.2, iq: 0.66 },
  { id: 'pressure', name: 'Pressure Fighter', desc: 'Always a little more than you expect, from the first bell.', over: 0.13, greed: 0.05, save: -0.08, wild: 0.08, tempo: 0.85, tiltSens: 0.6, iq: 0.68 },
  { id: 'reader', name: 'The Reader', reads: 1.35, desc: 'Watches how you bid and has an answer ready by the second round.', over: 0.02, greed: 0.02, save: 0.05, wild: 0.10, tempo: 1.2, tiltSens: 0.3, iq: 0.88 },
  { id: 'veteran', name: 'The Veteran', desc: 'Seen it all. Few mistakes and no hurry.', over: 0, greed: 0.05, save: 0.08, wild: 0.08, tempo: 1.15, tiltSens: 0.2, iq: 0.80 },
  { id: 'fox', name: 'The Fox', reads: 1.15, desc: 'Mixes his bids so well that patterns you find are the ones he wants you to find.', over: 0.03, greed: -0.05, save: 0.05, wild: 0.14, tempo: 1.05, tiltSens: 0.4, iq: 0.92 },
  { id: 'closer', name: 'The Closer', desc: 'Patient until you are hurt, then relentless.', over: 0, greed: 0.12, save: 0.12, wild: 0.08, tempo: 1.0, tiltSens: 0.4, iq: 0.84 },
  { id: 'surgeon', name: 'The Surgeon', desc: 'Never a card too many. Counts everything you have left.', over: 0.02, greed: 0, save: 0.05, wild: 0.06, tempo: 1.25, tiltSens: 0.2, iq: 0.96 },
  { id: 'machine', name: 'The Machine', reads: 0.6, desc: 'Plays the numbers, and only the numbers. Almost impossible to exploit.', over: 0, greed: 0, save: 0, wild: 0.1, tempo: 1.1, tiltSens: 0.1, iq: 1.00 },
  { id: 'nerves', name: 'Bag of Nerves', desc: 'Panics when the damage gets big and wastes a high card on nothing after.', over: 0.03, greed: -0.22, save: 0, wild: 0.2, tempo: 1.3, tiltSens: 1.3, iq: 0.16 },
  { id: 'showman', name: 'The Showman', desc: 'Wants a knockout for the highlight reel and pays whatever it costs.', over: 0.1, greed: 0.26, save: -0.05, wild: 0.13, tempo: 0.8, tiltSens: 0.9, iq: 0.36 }
];

/**
 * 10 temperaments. They decide how someone chats, and a little of how he copes:
 * tilt multiplies how hard losses hit him.
 */
export const TEMPERS = [
  { id: 'friendly', name: 'Friendly' }, { id: 'dry', name: 'Dry' }, { id: 'cocky', name: 'Cocky' }, { id: 'grumpy', name: 'Grumpy' },
  { id: 'chill', name: 'Chill', tilt: 0.5, onTilt: 'stubborn' },
  { id: 'joker', name: 'Joker' },
  { id: 'nervous', name: 'Nervous', tilt: 1.15, onTilt: 'scared' },
  { id: 'superstitious', name: 'Superstitious', tilt: 1.25 },
  { id: 'polite', name: 'Polite', tilt: 0.7 },
  { id: 'dramatic', name: 'Dramatic', tilt: 1.4 }
];
