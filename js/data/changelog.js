// Every release, newest first. The first entry is the version shown in the main menu.
// When releasing, add an entry here and set the same version in package.json (a test checks they match).
export const CHANGELOG = [
  {
    version: '1.0.0', date: '2026-12-30', title: 'Cards up',
    changes: [
      'The career of MMA-Poker, fought with another card game: Goofspiel, also known as GOPS. You both hold the same cards, and the higher bid lands the damage.',
      'Clinches, knockdowns, knockouts, referee stoppages and submissions.',
      '24 kinds of opponents. The good ones work out what every bid is worth, can’t be read, and learn how you bid.',
      'The screen counts the cards for you: what he still holds, and which damage is to come.'
    ]
  }
];

export const VERSION = CHANGELOG[0].version;
