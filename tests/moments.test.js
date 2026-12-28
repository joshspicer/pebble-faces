// node tests/moments.test.js [list] — a month of Il gatto with the same events every week, asked every half hour as the watch
// does, its state kept as text between. `list` prints the scene of each hour.
var assert = require('assert');
var moments = require('../core/js/moments'), pack = require('../faces/gatto/src/pkjs/scenes');
var HOUR = 3600, DAY = 24 * HOUR, failed = 0;
process.env.TZ = 'America/Los_Angeles';
var FROM = new Date(2026, 9, 5).getTime() / 1000, DAYS = 30; // a Monday
function test(name, fn) { try { fn(); console.log('ok ' + name); } catch (e) { failed++; console.log('not ok ' + name + '\n  ' + e.message); } }
function random(seed) { return function () { seed = Math.imul(seed ^ seed >>> 15, 0x2c1b3c6d) + 0x6d2b79f5 | 0; return ((seed ^ seed >>> 14) >>> 0) / 4294967296; }; }

// A flight lesson on Saturdays, dinner on Wednesdays, a stand-up each weekday; it rains for some of most days.
function events(day) {
  var d = new Date((FROM + day * DAY + HOUR) * 1000), w = d.getDay(), at = function (h) { return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h).getTime() / 1000; }, out = [];
  if (w === 6) out.push({ start: at(14), end: at(16), title: 'Flight lesson' });
  if (w === 3) out.push({ start: at(19), end: at(21), title: 'Dinner with Sam' });
  if (w > 0 && w < 6) out.push({ start: at(10), end: at(10) + 900, title: 'Standup' });
  return out;
}
function weather(t) {
  var local = new Date(t * 1000), h = local.getHours(), day = local.getDate();
  return { start: t, code: day % 3 && (h + day) % 9 < 4 ? 61 : 2, temp: 11 - Math.abs(h - 14) / 2 + day % 4, day: h >= 7 && h < 19 };
}
function context(now) {
  var day = Math.floor((now - FROM) / DAY), e = [], w = [];
  for (var d = Math.max(0, day - 1); d < day + 3; d++) e = e.concat(events(d));
  for (var h = Math.floor(now / HOUR) * HOUR; h < now + moments.AHEAD; h += HOUR) w.push(weather(h));
  return { now: now, events: e, weather: w, south: false };
}

var shown = [], text = '', changes = 0, promised = 0, r = random(7);
for (var now = FROM; now < FROM + DAYS * DAY; now += HOUR / 2) {
  var p = moments.plan(context(now), pack, text ? JSON.parse(text) : null, r);
  text = JSON.stringify(p.state);
  if (shown.length) { // what's on the watch now is what it was told half an hour ago
    var was = shown[shown.length - 1].next.filter(function (s) { return s.at <= now; }).pop(), is = p.scenes.filter(function (s) { return s.at <= now; }).pop();
    promised++;
    if (was.card !== is.card) changes++;
  }
  var current = p.scenes.filter(function (s) { return s.at <= now; }).pop();
  shown.push({ now: now, at: current.at, card: current.card, deck: current.deck, layers: current.layers, next: p.scenes });
}
var turns = shown.filter(function (s, i) { return !i || s.at !== shown[i - 1].at; });

test('asking again never changes the scene', function () { assert.strictEqual(changes, 0); assert.ok(promised > 1400); });
test('a scene changes on the hour, or when something starts or ends', function () {
  turns.forEach(function (s) { assert.ok(s.at % HOUR === 0 || /standup|riunione/i.test(s.deck) || s.at % 900 === 0, new Date(s.at * 1000).toString()); });
});
test('hardly ever the same place twice running: only when a deck has nothing else left', function () {
  var twice = turns.filter(function (s, i) {
    var only = new Set(pack.decks[s.deck].split(' ').map(function (c) { return c.substring(0, 2); })).size === 1;
    return i && !only && s.card.substring(0, 2) === turns[i - 1].card.substring(0, 2);
  });
  assert.ok(twice.length <= 3, twice.map(function (s) { return s.deck; }).join());
});
test('every scene of a deck shows before one comes round again', function () {
  var decks = {};
  turns.forEach(function (s) { (decks[s.deck] = decks[s.deck] || []).push(s.card); });
  Object.keys(decks).forEach(function (d) {
    var size = pack.decks[d].split(' ').length, cards = decks[d];
    for (var i = 0; i + size <= cards.length; i += size) assert.strictEqual(new Set(cards.slice(i, i + size)).size, size, d + ' ' + i);
  });
});
test('the weekly events look different each week', function () {
  ['volo.durante', 'cena.durante', 'riunione.poco'].forEach(function (d) {
    var cards = turns.filter(function (s) { return s.deck === d; }).map(function (s) { return s.card; });
    assert.ok(cards.length >= 4 && new Set(cards).size >= Math.min(cards.length, pack.decks[d].split(' ').length), d + ': ' + cards);
  });
});
test('an event says what it is, before, during and after', function () {
  var sat = FROM + 5 * DAY, at = function (h) { return turns.filter(function (s) { return s.at <= sat + h * HOUR; }).pop().deck; };
  assert.deepStrictEqual([11, 13, 14, 15, 16].map(at), ['volo.prima', 'volo.poco', 'volo.durante', 'volo.durante', 'volo.dopo']);
  assert.ok(!/volo/.test(at(10)) && !/volo/.test(at(17)));
});
test('rain, night and a scarf only outdoors, and only when so', function () {
  turns.forEach(function (s) {
    var w = weather(Math.floor(s.at / HOUR) * HOUR), out = pack.outdoors.indexOf(parseInt(s.card.substring(0, 2), 36)) >= 0;
    assert.strictEqual(!!(s.layers & 1), out && w.code === 61);
    assert.strictEqual(!!(s.layers & 4), out && !w.day);
  });
});
test('an event with no topic isn\'t nothing on; one with a topic comes first', function () {
  var at = FROM + 5 * HOUR, hold = { start: at, end: at + 2 * HOUR, title: 'Hold' };
  function decks(events, from) { return moments.plan({ now: FROM, events: events }, from || pack, null, r).scenes.slice(2, 8).map(function (s) { return s.deck; }); }
  assert.deepStrictEqual(decks([hold]), ['evento.prima', 'evento.prima', 'evento.poco', 'evento.durante', 'evento.durante', 'evento.dopo']);
  assert.deepStrictEqual(decks([hold, { start: at + 3 * HOUR, end: at + 4 * HOUR, title: 'Dinner' }]), ['evento.prima', 'evento.prima', 'evento.poco', 'cena.prima', 'cena.prima', 'cena.poco']);
  var few = { outdoors: pack.outdoors, decks: {} };
  Object.keys(pack.decks).forEach(function (d) { if (!/^(evento|aereo)/.test(d)) few.decks[d] = pack.decks[d]; });
  assert.ok(decks([hold], few).every(function (d) { return d.indexOf('.') < 0; }), 'a face without scenes for it');
  assert.strictEqual(decks([{ start: at, title: 'BOS-SEA' }], few)[2], 'viaggio.poco');
});
test('a message holds a day and more', function () {
  var m = moments.encode(shown[0].next);
  assert.ok(m.length <= 255 && shown[0].next[33].at - FROM > 24 * HOUR, m.length);
});
test('no events, no weather, no memory: still a cat', function () {
  assert.ok(moments.plan({ now: FROM }, pack, null, r).scenes.length === 36);
  assert.ok(moments.plan({ now: FROM }, pack, { nonsense: 1 }, r).scenes.length === 36);
});
test('it can move every half hour or every two, and by the hour it\'s as without a pace', function () {
  [1800, 3600, 7200].forEach(function (every) {
    var state = null, plain = null, paced = { decks: pack.decks, outdoors: pack.outdoors, every: every }, rnd = random(9), same = random(9), last = null;
    for (var t = FROM; t < FROM + 4 * DAY; t += 900) {
      var ctx = { now: t }, p = moments.plan(ctx, paced, state, rnd);
      state = JSON.parse(JSON.stringify(p.state));
      p.scenes.forEach(function (s, n) { assert.ok(s.at % every === 0 && (!n || s.at - p.scenes[n - 1].at === every)); });
      assert.ok(p.scenes[0].at <= t && t < p.scenes[0].at + every && moments.encode(p.scenes).length < 256);
      if (last) assert.strictEqual(p.scenes[0].card === last.card, p.scenes[0].at === last.at);
      last = p.scenes[0];
      if (every === 3600) assert.strictEqual(moments.encode((plain = moments.plan(ctx, pack, plain && plain.state, same)).scenes), moments.encode(p.scenes));
    }
  });
});

var places = new Set(turns.map(function (s) { return s.card.substring(0, 2); })), cards = {};
turns.forEach(function (s) { cards[s.card] = (cards[s.card] || 0) + 1; });
var counts = Object.keys(cards).map(function (c) { return cards[c]; });
console.log('a month: ' + turns.length + ' scenes shown, ' + counts.length + ' different, in ' + places.size + ' places; the most any one came round: ' + Math.max.apply(null, counts));
if (process.argv[2] === 'list') turns.forEach(function (s) { console.log([s.at, s.deck, s.card, s.layers].join(' ')); });
process.exit(failed ? 1 : 0);
