// The imported cards, kept on the phone. localStorage takes only text, a value at a time, so they're in chunks: a grade then writes one.
var parse = require('../../../../core/js/config').parse;

var DECK = 'deck', WORDS = 'words', CARDS = 'cards', LOG = 'log';
var EACH = 200;         // to a chunk
var MOST = 3000000;     // bytes of cards; iOS warns an app that keeps 4 MB this way
var FIELDS = ['id', 'note', 'deck', 'type', 'due', 'left', 's', 'd', 'last', 'reps', 'lapses', 'ivl', 'off'];

function put(name, value) { localStorage.setItem(name, typeof value === 'string' ? value : JSON.stringify(value)); }
function chunk(name, i) { return parse(localStorage.getItem(name + i)) || []; }
function drop(name) { for (var i = 0; localStorage.getItem(name + i) !== null; i++) localStorage.removeItem(name + i); }
function chunks(list, make) {
  var out = [];
  for (var i = 0; i < list.length; i += EACH) out.push(JSON.stringify(list.slice(i, i + EACH).map(make)));
  return out;
}

function packed(card) { return FIELDS.map(function (f) { return card[f]; }); }
function card(values) {
  var c = {};
  FIELDS.forEach(function (f, i) { c[f] = values[i]; });
  return c;
}

// What's kept besides the cards: { decks: [{ name, preset }], days, done, skipped, count }, or null with nothing imported.
function deck() { return parse(localStorage.getItem(DECK)); }
function saveDeck(d) { put(DECK, d); }

// Replaces all the cards; each has its words too, as front and back.
function save(d, all) {
  var words = chunks(all, function (c) { return [c.front, c.back]; }), rest = chunks(all, packed);
  var bytes = words.concat(rest).reduce(function (n, s) { return n + unescape(encodeURIComponent(s)).length; }, 0);
  if (bytes > MOST) {
    throw new Error('That\'s ' + all.length + ' cards, more than the phone can keep. In Anki, export fewer decks');
  }
  clear();
  words.forEach(function (s, i) { put(WORDS + i, s); });
  rest.forEach(function (s, i) { put(CARDS + i, s); });
  d.count = all.length;
  saveDeck(d);
}
function clear() {
  drop(WORDS);
  drop(CARDS);
  localStorage.removeItem(DECK);
}

function cards() {
  var out = [], d = deck();
  for (var i = 0; d && i * EACH < d.count; i++) chunk(CARDS, i).forEach(function (c) { out.push(card(c)); });
  return out;
}
// Of the cards at some places, their { front, back }.
function words(places) {
  var had = {};
  return places.map(function (n) {
    var i = Math.floor(n / EACH), w = (had[i] = had[i] || chunk(WORDS, i))[n % EACH];
    return { front: w[0], back: w[1] };
  });
}
function saveCard(place, c) {
  var i = Math.floor(place / EACH), all = chunk(CARDS, i);
  all[place % EACH] = packed(c);
  put(CARDS + i, all);
}

// Every grade given to them, the oldest first, for Anki if it's ever connected.
function log() {
  var out = [];
  for (var i = 0; localStorage.getItem(LOG + i) !== null; i++) out = out.concat(chunk(LOG, i));
  return out;
}
function addLog(grade) {
  var i = 0;
  while (localStorage.getItem(LOG + (i + 1)) !== null) i++;
  if (chunk(LOG, i).length >= EACH) i++;
  put(LOG + i, chunk(LOG, i).concat(grade));
}
function saveLog(all) {
  drop(LOG);
  chunks(all, function (g) { return g; }).forEach(function (s, i) { put(LOG + i, s); });
}

module.exports = { deck: deck, saveDeck: saveDeck, save: save, clear: clear, cards: cards, words: words, saveCard: saveCard, log: log, addLog: addLog, saveLog: saveLog };
