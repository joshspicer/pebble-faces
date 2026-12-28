// What the watch gets of the studying (src/c/study.h): when it was read, how much was reviewed that day and on each day, on one line; then
// a line for each deck. Or only why there's nothing. And the cards, those about what's next first.
var cards = require('./core/cards');
var topics = require('./core/topics');

var DECKS = 5, NAME = 18, PROBLEM = 60; // the watch's room, in bytes
var ALIKE = 5;                          // letters: "Italiano" is about an "Italian lesson"

// The decks as the watch has them: the last one stands for all that don't fit.
function decks(all) {
  if (all.length <= DECKS) return all;
  return all.slice(0, DECKS - 1).concat({ name: 'Others', due: all.slice(DECKS - 1).reduce(function (n, d) { return n + d.due; }, 0) });
}

// Decks that say what they're about another way than events do.
var SUBJECTS = { volo: /\b(faa|pilot|ppl|ifr|vfr|aviation|flying|instrument rating|checkride)\b/i };

// Each day's reviews as 0 to 3, by what the wearer usually does.
function levels(days) {
  var some = days.filter(Boolean).sort(function (a, b) { return a - b; }), usual = some[some.length >> 1];
  return days.map(function (n) { return !n ? 0 : n < usual * 0.6 ? 1 : n <= usual * 1.4 ? 2 : 3; }).join('');
}

function clean(s, most) {
  var out = '', bytes = 0;
  Array.from(String(s || '').replace(/[\t\n]/g, ' ')).every(function (c) {
    bytes += unescape(encodeURIComponent(c)).length;
    if (bytes <= most) out += c;
    return bytes <= most;
  });
  return out.trim();
}

// Why there are no cards, for the watch (`face`) and on top of the settings.
function help(trouble) {
  if (trouble.code === cards.MISSING) return { face: 'Add the Card Review plugin in the Pebble app', title: 'First add Card Review',
    text: 'Your cards come from the plugin Card Review, which isn\u2019t on this phone yet. Search for it in the Pebble app\u2019s store and add it. They show within a minute or so.' };
  if (trouble.code === cards.DENIED) return { face: 'Allow your cards in the Pebble app', title: 'Allow your cards',
    text: 'Card Stack may not read your flashcards. Allow it on its page in the Pebble app, under Permissions.' };
  return { face: 'No answer from Card Review', title: 'No answer', text: 'The plugin Card Review isn\u2019t answering. Its own settings may say why.' };
}

// undefined while there's no answer yet: the watch keeps what it has. But without the plugin, or its leave, there's nothing to show.
function data(got) {
  var p = got.progress, t = got.trouble, gone = t && (t.code === cards.MISSING || t.code === cards.DENIED);
  if (t && (gone || !p)) return ['', '', '', help(t).face].join('\t');
  if (!p || !got.deck) return undefined;
  if (!p.at) return ['', '', '', clean(p.problem, PROBLEM)].join('\t');
  return [[p.at, p.today, levels(p.days)].join('\t')].concat(decks(got.deck).map(function (d) { return d.due + '\t' + clean(d.name, NAME); })).join('\n');
}

function words(s) { return String(s).toLowerCase().split(/[^a-zà-ú0-9]+/).filter(function (w) { return w.length >= ALIKE; }); }
function about(card, title) {
  var topic = topics.topic(title), names = words(card.deck);
  return !!topic && (topics.topic(card.deck) === topic || !!SUBJECTS[topic] && SUBJECTS[topic].test(card.deck)) ||
    words(title).some(function (w) { return names.some(function (n) { return n.substring(0, ALIKE) === w.substring(0, ALIKE); }); });
}

// All of them are due, and in the order Anki has them: this only picks which of them to see first.
function order(cards, next) {
  if (!next) return cards;
  return cards.filter(function (c) { return about(c, next); }).concat(cards.filter(function (c) { return !about(c, next); }));
}

module.exports = { data: data, help: help, decks: decks, levels: levels, order: order };
