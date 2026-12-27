// Flashcards as Pebble plugin sources, and back (developer.repebble.com/guides/plugins): what's due in each deck, the cards to do
// next, and how it's going. plugins/anki/package.json declares the same names; another plugin could serve them from somewhere else.
var shape = require('./source').shape;

var CATEGORY = 'flashcards', DECK = 'deck', CARD = 'card', PROGRESS = 'progress', GRADE = 'grade';
var DAY = 24 * 3600;

// Each property's name, its shape and what it is of a deck, a card or the progress.
var SHAPES = {
  deck: [['name', 'longText', 'name'], ['due', 'numericValue', 'due'], ['as_of', 'timestamp', 'at']],
  card: [['front', 'longText', 'front'], ['back', 'longText', 'back'], ['deck', 'longText', 'deck'], ['reviews', 'numericValue', 'reviews']],
  progress: [['due', 'numericValue', 'due'], ['reviewed_today', 'numericValue', 'today'], ['known', 'numericValue', 'known'],
    ['total', 'numericValue', 'total'], ['as_of', 'timestamp', 'at'], ['problem', 'longText', 'problem']]
};

function instance(item, id, thing) {
  var p = {};
  SHAPES[item].forEach(function (d) { var v = shape(d[1], thing[d[2]]); if (v) p[d[0]] = v; });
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
// that's all there is.
function instances(item, all) {
  if (!all.at) return item === PROGRESS ? [instance(PROGRESS, 'all', all)] : [];
  if (item === DECK) return all.decks.map(function (d) { return instance(DECK, d.name, { name: d.name, due: d.due, at: all.at }); });
  if (item === CARD) return all.cards.map(function (c) { return instance(CARD, c.id, c); });
  var one = instance(PROGRESS, 'all', { due: due(all.decks), today: all.today, known: all.known, total: all.total, at: all.at, problem: all.problem });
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
var LONG = /[!-\u024f]{27,}/g; // a word no line has room for, like an address
var EMOJI = /(?:[\ud83c-\ud83e][\udc00-\udfff]|[\u2600-\u27bf]\ufe0f)[\u200d\ufe0f]*/g;
function encode(cards, names) {
  var text = '', id = 5381, bytes;
  function utf8(s) { return unescape(encodeURIComponent(s)); }
  function words(s) {
    var plain = s.replace(EMOJI, '').replace(/ +/g, ' ').trim(); // the watch has no emoji: they go, if there's more
    return (plain || s).replace(LONG, function (w) { return w.replace(/(.{8,25}[\/.?&=_-]|.{26})(?=.)/g, '$1 '); }).replace(/\t/g, ' ').replace(/\n/g, '\r');
  }
  cards.forEach(function (c) {
    var line = utf8([c.id, c.reviews, Math.max(0, names.indexOf(c.deck)), words(c.front), words(c.back)].join('\t') + '\n');
    if (text.length + line.length <= MOST) text += line;
  });
  for (var i = 0; i < text.length; i++) id = (id * 33 ^ text.charCodeAt(i)) >>> 0;
  bytes = [id >>> 24, id >>> 16 & 255, id >>> 8 & 255, id & 255];
  for (i = 0; i < text.length; i++) bytes.push(text.charCodeAt(i));
  return { id: id, bytes: bytes };
}

// Follows a plugin's flashcards: changed(item, what read() makes of it), and changed('trouble', why) if there's no such
// plugin ('' once there is). `plugin` is whose; left out, whichever the wearer has.
function follow(items, plugin, changed) {
  items.forEach(function (item) {
    var ask = { category: CATEGORY, item: item,
      onData: function (env) { changed('trouble', ''); changed(item, read(item, env && env.instances)); },
      onError: function (e) { changed('trouble', (e && (e.message || e.code)) || 'No answer'); } };
    if (plugin) ask.plugin = plugin;
    Pebble.subscribeToSource(ask);
  });
}

module.exports = { encode: encode, follow: follow, CATEGORY: CATEGORY, DECK: DECK, CARD: CARD, PROGRESS: PROGRESS, GRADE: GRADE, SHAPES: SHAPES, instances: instances, read: read, due: due };
