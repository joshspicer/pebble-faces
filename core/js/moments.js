// Which scene shows when: the next day and a half, hour by hour, as whatever matters most then. An event whose title has a
// topic (topics.js) comes first, with scenes for the hours before it, the last one, while it's on and just after; then
// weather worth noticing; then the time of day and the season; then wandering. Now and then there's a treat.
//
// Each has a deck (faces/<face>/decks.txt), or a topic one for all its hours, or whatever has none the deck '' if there is one. It's shuffled, and dealt right through before any scene comes round again. What's
// been dealt is remembered, so asking again changes nothing already promised: a scene only changes on the hour, or when
// what matters does. Pure but for the state it's handed, so tests/moments.test.js runs a month of it in node.
var topics = require('./topics');

var HOUR = 3600, AHEAD = 36 * HOUR;
var BEFORE = 3 * HOUR, SOON = HOUR, AFTER = HOUR, LONGEST = 8 * HOUR; // round an event
var ANY = 'evento';                   // the decks for an event with no topic, if there are any; one with a topic comes before it
var TREAT = 30;                       // about one hour in this many
var COLD = 2, HOT = 29, SCARF = 5;    // °C
var RAIN = 1, SNOW = 2, NIGHT = 4, WARM = 8; // layers, as the watch has them
var BASE36 = 36, MOST = 35;           // entries that fit a message

// A number that looks random but is always the same for the same hour.
function chance(n, salt) {
  var x = Math.imul(n ^ salt, 0x45d9f3b);
  x = Math.imul(x ^ x >>> 16, 0x45d9f3b);
  return (x ^ x >>> 16) >>> 0;
}

function shuffled(list, random) {
  var out = list.slice();
  for (var i = out.length - 1; i > 0; i--) {
    var j = Math.floor(random() * (i + 1)), x = out[i];
    out[i] = out[j];
    out[j] = x;
  }
  return out;
}

function place(card) { return card.substring(0, 2); }

// The next card of a deck: not where the cat just was, if there's another, and never the same card twice running.
function deal(state, decks, name, previous, random) {
  var deck = state.decks[name] || (state.decks[name] = { left: [], last: null }), all = decks[name].split(' ');
  deck.left = deck.left.filter(function (c) { return all.indexOf(c) >= 0; }); // the deck itself may be new
  if (!deck.left.length) {
    deck.left = shuffled(all, random);
    if (deck.left.length > 1 && deck.left[0] === deck.last) deck.left.push(deck.left.shift());
  }
  // The last one left is what another deck has just dealt: the next round starts early.
  if (deck.left.length === 1 && deck.left[0] === previous) deck.left = deck.left.concat(shuffled(all.filter(function (c) { return c !== previous; }), random));
  // A place with more than its share of what's left goes now, or it would end up following itself.
  var count = {}, share = (deck.left.length + 1) / 2, crowded = null;
  deck.left.forEach(function (c) { count[place(c)] = (count[place(c)] || 0) + 1; });
  Object.keys(count).forEach(function (p) { if (count[p] >= share) crowded = p; });
  var elsewhere = deck.left.filter(function (c) { return !previous || place(c) !== place(previous); });
  var card = elsewhere.filter(function (c) { return place(c) === crowded; })[0] || elsewhere[0] || deck.left[0], pick = deck.left.indexOf(card);
  deck.last = deck.left.splice(pick, 1)[0];
  return deck.last;
}

// The deck a pack has for a name: its own, its topic's, the same of a topic it's like, or ''.
function named(pack, name) {
  var topic = name.split('.')[0], like = topics.LIKE[topic];
  return pack.decks[name] ? name : pack.decks[topic] ? topic : like ? named(pack, name.replace(topic, like)) : '';
}

// What an event has to say at a time: { deck, key, rank }, the lower the more it matters.
function phase(e, t, pack) {
  var end = Math.min(e.end, e.start + LONGEST), at;
  if (t >= e.start - SOON && t < e.start) at = ['poco', 0];
  else if (t >= e.start && t < end) at = ['durante', 1];
  else if (t >= end && t < end + AFTER) at = ['dopo', 2];
  else if (t >= e.start - BEFORE && t < e.start - SOON) at = ['prima', 3];
  else return null;
  return { deck: named(pack, e.topic + '.' + at[0]), rank: at[1] + (e.topic === ANY ? 4 : 0), key: e.start + e.topic + at[0] };
}

function eventAt(events, t, pack) {
  return events.map(function (e) { return phase(e, t, pack); }).filter(Boolean).sort(function (a, b) { return a.rank - b.rank; })[0] || null;
}

function wet(w) { return w && (w.code >= 51 && w.code <= 67 || w.code >= 80 && w.code <= 82 || w.code >= 95); }
function snowy(w) { return w && (w.code >= 71 && w.code <= 77 || w.code === 85 || w.code === 86); }

function season(local, south) {
  var md = (local.getMonth() + 1) * 100 + local.getDate();
  if (md >= 1208 || md <= 106) return 'natale';
  if (south) md = md > 600 ? md - 600 : md + 600;
  return md >= 922 && md <= 1130 ? 'autunno' : md >= 320 && md <= 615 ? 'primavera' : null;
}

// The deck for an hour with nothing on.
function idle(t, w, ctx, salt) {
  var local = new Date(t * 1000), h = local.getHours(), n = chance(Math.floor(t / HOUR), salt), now = season(local, ctx.south);
  if (n % TREAT === 7) return 'sorpresa';
  if (h >= 22 || h < 6) return 'notte';
  var weather = wet(w) ? 'pioggia' : snowy(w) ? 'neve' : w && w.temp <= COLD ? 'freddo' : w && w.temp >= HOT ? 'caldo' : null;
  if (weather && Math.floor(t / HOUR) % 2) return weather; // every other hour, or a wet week would be nothing else
  if (h >= 7 && h < 9 && n % 2) return 'mattina';
  if (now && (n >>> 8) % 5 === 0) return now;
  var fine = !weather && (!w || w.day && w.temp > 8);
  return fine && (n >>> 12) % 2 ? 'fuori' : 'casa';
}

// A phone's forecast by the hour, as `weather` below; [] without one.
function hours(w) {
  var h = w && w.hourly;
  return h ? h.time.map(function (t, i) { return { start: t, code: h.weather_code[i], temp: h.temperature_2m[i], day: !!h.is_day[i] }; }) : [];
}

// The scenes from now on: [{ at, card, deck }]. `events` are [{ start, end, title }], `weather` [{ start, code, temp, day }]
// by the hour, `pack` { decks, outdoors: places with weather (layers), hourly: a scene only ever changes on the hour }, `state` what this returned last time in its `state` ({} at first).
function plan(ctx, pack, state, random) {
  random = random || Math.random;
  state = state && state.decks ? state : { salt: Math.floor(random() * 0x7fffffff), decks: {}, dealt: [] };
  var from = Math.floor(ctx.now / HOUR) * HOUR, to = from + AHEAD, cuts = [], events = [];
  (ctx.events || []).forEach(function (e) {
    var topic = topics.topic(e.title) || ANY;
    if (!named(pack, topic + '.prima')) return;
    var end = Math.max(e.end || e.start, e.start + HOUR / 2);
    events.push({ start: e.start, end: end, topic: topic });
    end = Math.min(end, e.start + LONGEST);
    if (!pack.hourly) cuts.push(e.start - BEFORE, e.start - SOON, e.start, end, end + AFTER);
  });
  for (var t = from; t < to; t += HOUR) cuts.push(t);
  cuts = cuts.filter(function (c, i, all) { return c >= from && c < to && all.indexOf(c) === i; }).sort(function (a, b) { return a - b; });

  var before = {}, out = [], previous = null;
  state.dealt.forEach(function (d) { before[d.key] = d; if (d.at < from) previous = d.card; });
  cuts.forEach(function (at) {
    var w = (ctx.weather || []).filter(function (x) { return x.start <= at && at < x.start + HOUR; })[0], on = eventAt(events, at, pack);
    var deck = on ? on.deck : named(pack, idle(at, w, ctx, state.salt)), key = (on ? on.key : deck) + '@' + at;
    var last = out[out.length - 1], had = before[key];
    // A cut that changes nothing isn't one: only the hour and what matters move the cat.
    if (last && last.on === (on ? on.key : deck) && at % HOUR) return;
    if (had) delete before[key];
    var card = had ? had.card : deal(state, pack.decks, deck, previous, random);
    previous = card;
    out.push({ at: at, card: card, deck: deck, key: key, on: on ? on.key : deck, layers: layers(card, w, pack) });
  });
  // What was promised and isn't wanted now goes back on top of its deck.
  Object.keys(before).forEach(function (k) {
    var d = before[k];
    if (d.at > ctx.now && state.decks[d.deck]) state.decks[d.deck].left.unshift(d.card);
  });
  state.dealt = out.map(function (o) { return { key: o.key, at: o.at, card: o.card, deck: o.deck }; });
  return { scenes: out, state: state };
}

// What the real weather adds to a scene that's outdoors.
function layers(card, w, pack) {
  if (!w || !pack.outdoors || pack.outdoors.indexOf(parseInt(place(card), BASE36)) < 0) return 0;
  return (wet(w) ? RAIN : 0) | (snowy(w) ? SNOW : 0) | (w.day ? 0 : NIGHT) | (w.temp < SCARF ? WARM : 0);
}

// For the watch: the first one's minute in base 36, a colon, then seven characters each: minutes after that (three), the
// card, and its layers.
function encode(scenes) {
  if (!scenes.length) return '';
  var base = Math.floor(scenes[0].at / 60);
  return base.toString(BASE36) + ':' + scenes.slice(0, MOST - 1).map(function (s) {
    return ('00' + (Math.floor(s.at / 60) - base).toString(BASE36)).slice(-3) + s.card + s.layers.toString(BASE36);
  }).join('');
}

module.exports = { plan: plan, encode: encode, hours: hours, AHEAD: AHEAD };
