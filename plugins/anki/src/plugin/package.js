// What's in an Anki package (.apkg, or .colpkg for everything): its decks, how they're set, and its cards as a watch can show them, with
// the scheduling it has. All three kinds are read: docs.ankiweb.net/exporting.html says which Anki writes; proto/anki in its source has
// the fields of the newest.
var bytes = require('./bytes'), fzstd = require('./fzstd'), schedule = require('./schedule'), sqlite = require('./sqlite'), template = require('./template');
var words = require('./words'), zip = require('./zip');

var MIDDAY = 8 * 3600; // after a day starts: far from its ends, wherever the collection was made

function collection(file) {
  var files = zip.open(file), packed = files && files['collection.anki21b'], plain = files && (files['collection.anki21'] || files['collection.anki2']);
  if (!packed && !plain) throw new Error('That isn\'t a deck exported from Anki');
  return sqlite.open(packed ? fzstd.decompress(packed()) : plain());
}

// A deck's settings, over how Anki comes set, in the older form (JSON) and the newer.
function older(c) {
  var lapse = c.lapse || {}, fresh = c.new || {}, rev = c.rev || {}, weights = [c.fsrsParams6, c.fsrsParams5, c.fsrsWeights].filter(function (w) { return w && w.length; })[0];
  return { learn: fresh.delays, relearn: lapse.delays, fresh: fresh.perDay, reviews: rev.perDay, longest: rev.maxIvl, retention: c.desiredRetention,
    older: c.sm2Retention, weights: weights, leech: lapse.leechFails, suspend: lapse.leechAction === 0, buryNew: !!fresh.bury, buryReviews: !!rev.bury };
}
function newer(c) {
  var weights = [6, 5, 3].map(c.floats).filter(function (w) { return w.length; })[0];
  return { learn: c.floats(1), relearn: c.floats(2), fresh: c.number(9), reviews: c.number(10), longest: c.number(16), retention: c.floats(37)[0], older: c.floats(40)[0],
    weights: weights, leech: c.number(22), suspend: c.number(21) === 0, buryNew: !!c.number(27), buryReviews: !!c.number(28) };
}
function preset(own) {
  var out = {};
  for (var i in schedule.PRESET) out[i] = own && own[i] !== undefined && own[i] !== null ? own[i] : schedule.PRESET[i];
  out.longest = out.longest || schedule.PRESET.longest;
  out.retention = out.retention || schedule.PRESET.retention;
  out.older = out.older || schedule.PRESET.older;
  return out;
}

// { decks: { id: { name, preset } }, types: { id: { cloze, fields: [name], templates: [{ front, back }] } } }
function setup(db) {
  var out = { decks: {}, types: {} }, sets = {};
  function deck(id, name, set, own) {
    var p = preset(set);
    for (var i in own) if (own[i] !== undefined && own[i] !== null) p[i] = own[i];
    out.decks[id] = { name: name, preset: p };
  }
  if (!db.has('notetypes')) {
    db.rows('col', function (r) {
      var all = JSON.parse(r.decks()), models = JSON.parse(r.models()), i;
      sets = JSON.parse(r.dconf());
      for (i in all) deck(i, all[i].name, sets[all[i].conf] && older(sets[all[i].conf]), { fresh: all[i].newLimit, reviews: all[i].reviewLimit });
      for (i in models) {
        out.types[i] = { cloze: models[i].type === 1, fields: models[i].flds.map(function (f) { return f.name; }),
          templates: models[i].tmpls.map(function (t) { return { front: t.qfmt, back: t.afmt }; }) };
      }
    });
    return out;
  }
  db.rows('deck_config', function (r) { sets[r.id] = newer(bytes.fields(r.config())); });
  db.rows('decks', function (r) {
    var normal = bytes.fields(r.kind()).message(1);
    deck(r.id, r.name().replace(/\x1f/g, '::'), normal && sets[normal.number(1)], normal ? { fresh: normal.has(7) ? normal.number(7) : null,
      reviews: normal.has(6) ? normal.number(6) : null, retention: normal.floats(10)[0] } : {});
  });
  db.rows('notetypes', function (r) { out.types[r.id] = { cloze: bytes.fields(r.config()).number(1) === 1, fields: [], templates: [] }; });
  // Some are of types that were left out.
  db.rows('fields', function (r) { if (out.types[r.ntid]) out.types[r.ntid].fields[r.ord] = r.name(); });
  db.rows('templates', function (r) {
    var c = bytes.fields(r.config());
    if (out.types[r.ntid]) out.types[r.ntid].templates[r.ord] = { front: c.text(1), back: c.text(2) };
  });
  return out;
}

// The number of the day the collection counts from: that of the place it was made in, which newer ones have kept (minutes west of UTC).
function start(db) {
  var at = 0, west;
  db.rows('col', function (r) {
    var conf = db.has('config') ? null : r.conf();
    at = r.crt;
    if (conf) west = JSON.parse(conf).creationOffset;
  });
  if (db.has('config')) db.rows('config', function (r) {
    var v = r.KEY() === 'creationOffset' && r.val();
    if (v) west = JSON.parse(bytes.text(v, 0, v.length));
  });
  return typeof west === 'number' ? Math.floor((at - west * 60) / 24 / 3600) : schedule.day(at + MIDDAY);
}

// A card's scheduling, as schedule.js has it, from its row; `begun` is the number of the day the collection counts from.
function state(r, begun, set, last) {
  var data = {}, own = r.odid ? r.odue : r.due, c = { id: r.id, note: r.nid, type: r.type, due: own, left: r.left % 1000, s: 0, d: 0, last: 0, reps: r.reps,
    lapses: r.lapses, ivl: Math.max(0, r.ivl), off: r.queue === -1 ? 1 : 0 };
  if (!r.type) { c.left = 0; return c; }
  try { data = JSON.parse(r.data()) || {}; } catch (e) { data = {}; }
  c.last = data.lrt || (last ? Math.floor(last / 1000) : 0);
  if (r.type === schedule.REVIEW || own < 1e9) c.due = begun + own; // else a time
  if (own < 1e9 && r.type !== schedule.REVIEW) c.due = c.due * 24 * 3600; // a step of a day or more: any time that day
  if (data.s) { c.s = data.s; c.d = data.d; }
  else if (c.ivl && r.factor) {
    var m = require('./fsrs').model(set.weights).converted(c.ivl, r.factor / 1000, set.older);
    c.s = Math.round(m.s * 1e4) / 1e4;
    c.d = Math.round(m.d * 1e3) / 1e3;
  }
  if (!c.last) c.last = r.type === schedule.REVIEW ? (c.due - c.ivl) * 24 * 3600 + MIDDAY : r.mod;
  return c;
}

// Everything in the file: { decks: [{ name, preset }], with or without cards, cards: [its scheduling, with deck (its place in decks), front and back], days: { day's
// number: reviews }, skipped: how many cards have no words }.
function read(file) {
  var db = collection(file), all = setup(db), out = { decks: [], cards: [], days: {}, skipped: 0 }, notes = {}, places = {}, last = {}, begun = start(db), i;
  for (i in all.decks) places[i] = out.decks.push(all.decks[i]) - 1;
  db.rows('revlog', function (r) {
    var day = schedule.day(r.id / 1000);
    if (!r.ease) return; // moved by hand
    out.days[day] = (out.days[day] || 0) + 1;
    if (!(last[r.cid] > r.id)) last[r.cid] = r.id;
  });
  db.rows('notes', function (r) { notes[r.id] = r; });
  db.rows('cards', function (r) {
    var note = notes[r.nid], type = note && all.types[note.mid], did = r.odid || r.did, deck = all.decks[did] || { name: 'Default', preset: preset() };
    var t = type && type.templates[type.cloze ? 0 : r.ord], fields = {}, two;
    if (!t) return;
    if (!note.fields) note.fields = note.flds().split('\x1f');
    type.fields.forEach(function (name, i) { fields[name] = note.fields[i] || ''; });
    fields.Tags = fields.Tags || note.tags().trim();
    fields.Deck = fields.Deck || deck.name;
    fields.Subdeck = fields.Subdeck || deck.name.split('::').pop();
    two = template.sides(t, fields, { n: r.ord + 1 });
    two = words.sides(two.question, two.answer);
    if (!two) { out.skipped++; return; }
    if (!(did in places)) places[did] = out.decks.push(deck) - 1;
    var c = state(r, begun, deck.preset, last[r.id]);
    c.deck = places[did];
    c.front = two.front;
    c.back = two.back;
    out.cards.push(c);
  });
  if (!out.cards.length && !out.skipped) throw new Error('There are no cards in that file');
  return out;
}

module.exports = { read: read };
