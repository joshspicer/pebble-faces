// Flashcards as Pebble plugin sources, and back (developer.repebble.com/guides/plugins): what's due in each deck, the cards to do
// next, and how it's going. plugins/anki/package.json declares the same names; another plugin could serve them from somewhere else.
var plugins = require('./follow');
var shape = require('./source').shape;

var CATEGORY = 'flashcards', DECK = 'deck', CARD = 'card', PROGRESS = 'progress', DUE = 'due', GRADE = 'grade', UNDO = 'undo', TOO_LATE = 'TOO_LATE';
var DAY = 24 * 3600;

// Each property's name, its shape, what it is of a deck, a card or the progress, and its unit.
var SHAPES = {
  deck: [['name', 'longText', 'name'], ['due', 'numericValue', 'due'], ['as_of', 'timestamp', 'at']],
  card: [['front', 'longText', 'front'], ['back', 'longText', 'back'], ['deck', 'longText', 'deck'], ['reviews', 'numericValue', 'reviews']],
  progress: [['due', 'numericValue', 'due'], ['reviewed_today', 'numericValue', 'today'], ['known', 'numericValue', 'known'],
    ['total', 'numericValue', 'total'], ['as_of', 'timestamp', 'at'], ['problem', 'longText', 'problem']],
  due: [['due', 'numericValue', 'due', 'due']]
};

function instance(item, id, thing) {
  var p = {};
  SHAPES[item].forEach(function (d) { var v = shape(d[1], thing[d[2]], d[3]); if (v) p[d[0]] = v; });
  return { instanceId: String(id), properties: p };
}
function thing(item, one) {
  var out = { id: one.instanceId }, p = one.properties || {};
  SHAPES[item].forEach(function (d) {
    var v = p[d[0]] && p[d[0]][d[1]];
    out[d[2]] = !v ? (d[1] === 'longText' ? '' : null) : v.text !== undefined ? v.text : v.value;
  });
  return out;
}

// `all` is { at, decks: [{ name, due }], cards: [{ id, front, back, deck, reviews }], today, days, known, total }: days is how many were
// reviewed each day, today last. `problem` is why it can't get any newer; Pebble tells no one of a plugin's own errors. With no `at`
// that's all there is. DUE is only how many, for anyone to read, and nothing when there are none.
function instances(item, all) {
  var n = due(all.decks || []);
  if (item === DUE) return all.at && n ? [instance(DUE, 'all', { due: n })] : [];
  if (!all.at) return item === PROGRESS ? [instance(PROGRESS, 'all', all)] : [];
  if (item === DECK) return all.decks.map(function (d) { return instance(DECK, d.name, { name: d.name, due: d.due, at: all.at }); });
  if (item === CARD) return all.cards.map(function (c) { return instance(CARD, c.id, c); });
  var one = instance(PROGRESS, 'all', { due: n, today: all.today, known: all.known, total: all.total, at: all.at, problem: all.problem });
  one.properties.daily_reviews = { series: { start: all.at - (all.days.length - 1) * DAY, stepSec: DAY, numericValue: { values: all.days, min: 0 } } };
  return [one];
}
function due(decks) { return decks.reduce(function (n, d) { return n + d.due; }, 0); }

// What a face or an app reads from a source's instances: a list, or the progress (null for none).
function read(item, list) {
  var all = (list || []).map(function (one) { return thing(item, one); });
  if (item !== PROGRESS) return all;
  if (!all.length) return null;
  var days = list[0].properties.daily_reviews;
  all[0].days = days ? days.series.numericValue.values : [];
  return all[0];
}

// The cards for the watch (core/c/cards.c), as many as fit: a line each of id, reviews, its deck's place in `names`, front and back. In
// the words a \r is a new line. The four bytes before them tell one lot from another.
var MOST = 2000; // bytes
var SIDE = 199;  // bytes of a side the watch keeps (core/c/cards.h CARD_SIDE)
function utf8(s) { return unescape(encodeURIComponent(s)); }
// A side longer than that ends in \u2026, after a whole word if there's one in its second half. Most letters that aren't English take two bytes or three.
function fit(s) {
  if (utf8(s).length <= SIDE) return s;
  while (utf8(s + '\u2026').length > SIDE) s = s.slice(0, /[\udc00-\udfff]$/.test(s) ? -2 : -1);
  var word = Math.max(s.lastIndexOf(' '), s.lastIndexOf('\n'));
  return (word > s.length / 2 ? s.slice(0, word) : s).trim() + '\u2026';
}
function encode(cards, names) {
  var text = '', id = 5381, bytes;
  function words(s) { return fit(s).replace(/\t/g, ' ').replace(/\n/g, '\r'); }
  cards.forEach(function (c) {
    var line = utf8([c.id, c.reviews, Math.max(0, names.indexOf(c.deck)), words(c.front), words(c.back)].join('\t') + '\n');
    if (text.length + line.length <= MOST) text += line;
  });
  for (var i = 0; i < text.length; i++) id = (id * 33 ^ text.charCodeAt(i)) >>> 0;
  bytes = [id >>> 24, id >>> 16 & 255, id >>> 8 & 255, id & 255];
  for (i = 0; i < text.length; i++) bytes.push(text.charCodeAt(i));
  return { id: id, bytes: bytes };
}

// Follows a plugin's flashcards: changed(item, what read() makes of it), and changed('trouble', { code, text }) when they can't be read,
// null once they can. `plugin` is whose; left out, whichever the wearer has. One that isn't there may be loading still, or being
// updated, so that's said from the second time.
var DENIED = 'PERMISSION_DENIED';
function follow(items, plugin, changed) {
  var said;
  function trouble(code, text) {
    if (said !== code) changed('trouble', code ? { code: code, text: text } : null);
    said = code;
  }
  items.forEach(function (item) {
    var ask = { category: CATEGORY, item: item,
      onData: function (env) { trouble(''); changed(item, read(item, env && env.instances)); },
      onError: function (e, misses) { if (misses !== 1) trouble(e.code, e.message); } };
    if (plugin) ask.plugin = plugin;
    plugins.follow(ask);
  });
}

// That number as text, or '' for none.
function said(one) {
  var p = one && one.properties && one.properties[DUE], n = p && p.numericValue ? Math.floor(p.numericValue.value) : 0;
  return n > 0 ? String(Math.min(n, 9999)) : '';
}

module.exports = { encode: encode, follow: follow, CATEGORY: CATEGORY, DECK: DECK, CARD: CARD, PROGRESS: PROGRESS, DUE: DUE, said: said, GRADE: GRADE, UNDO: UNDO, TOO_LATE: TOO_LATE, MISSING: plugins.MISSING, DENIED: DENIED, SHAPES: SHAPES, instances: instances, read: read, due: due };
