// The word of each hour for a style that chooses its own: a verb, a card or a food that goes with the next event, the weather or the
// season, from shuffled decks (core/js/moments.js; decks.txt has them). Going back to a style goes on with its decks.
var config = require('./core/config');
var moments = require('./core/moments');
var decks = require('./decks');

var KEPT = 'words'; // localStorage: which words are dealt, for each style

function has(style) { return style in decks; }

// DATA for src/c/words.c: the style and the unix time of the first hour, a tab, then an hour every two characters,
// the word's place in its list in base 36.
function plan(style, weather, events, now, near) {
  var kept = config.parse(localStorage.getItem(KEPT)) || {};
  var made = moments.plan({ now: now, near: near, weather: moments.hours(weather), south: !!weather && weather.latitude < 0,
    events: events.map(function (e) { return { start: e[0], title: e[1], end: e[2] || e[0] }; }) }, { decks: decks[style], hourly: true }, kept[style]);
  kept[style] = made.state;
  localStorage.setItem(KEPT, JSON.stringify(kept));
  return style + made.scenes[0].at + '\t' + made.scenes.map(function (s) { return s.card; }).join('');
}

module.exports = { has: has, plan: plan };
