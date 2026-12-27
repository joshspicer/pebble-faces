// Cards imported to the phone: it keeps them and schedules them itself, as Anki would (schedule.js). The same read and grade as Anki on a
// computer (connect.js).
var schedule = require('./schedule'), store = require('./store');

var AHEAD = 20 * 60;  // seconds a card being learned may come early, with nothing else to do, as Anki comes set
var KNOWN_DAYS = 21, DAYS = 91; // as in connect.js

function top(name) { return name.split('::')[0]; }
function learning(c) { return c.type === schedule.LEARNING || c.type === schedule.RELEARNING; }

// Adds a file's cards (package.js) to those there are. A deck that's in it takes the place of the one before, but a card graded here
// since the file was made keeps what it has.
function add(file) {
  var was = store.deck() || { decks: [], days: {}, done: {}, skipped: 0 }, had = {}, mine = store.cards(), decks = file.decks.slice(), all, kept, day;
  var fresh = file.decks.map(function (d) { return top(d.name); }), i;
  mine.forEach(function (c) { had[c.id] = c; });
  all = file.cards.map(function (c) {
    var m = had[c.id];
    delete had[c.id];
    if (m && m.last > c.last) ['type', 'due', 'left', 's', 'd', 'last', 'reps', 'lapses', 'ivl', 'off'].forEach(function (f) { c[f] = m[f]; });
    return c;
  });
  kept = mine.map(function (c, n) { return n; }).filter(function (n) { return had[mine[n].id] && fresh.indexOf(top(was.decks[mine[n].deck].name)) < 0; });
  var words = store.words(kept);
  kept.forEach(function (n, k) {
    var c = mine[n], d = was.decks[c.deck];
    i = decks.map(function (x) { return x.name; }).indexOf(d.name);
    c.deck = i < 0 ? decks.push(d) - 1 : i;
    c.front = words[k].front;
    c.back = words[k].back;
    all.push(c);
  });
  for (day in file.days) was.days[day] = Math.max(was.days[day] || 0, file.days[day]);
  store.save({ decks: decks, days: was.days, done: was.done, skipped: file.skipped, at: Math.floor(Date.now() / 1000) }, all);
}

// How many a deck and those above it may still give today: Anki counts a card for each of them.
function limits(d, today) {
  var left = {}, done = d.done.day === today ? d.done : {};
  d.decks.forEach(function (one) {
    var n = done[one.name] || [0, 0];
    left[one.name] = { fresh: one.preset.fresh, reviews: one.preset.reviews };
    one.name.split('::').forEach(function (p, i, all) {
      var above = all.slice(0, i + 1).join('::');
      if (left[above]) { left[above].fresh -= n[0]; left[above].reviews -= n[1]; }
    });
  });
  return function (name, fresh) { // whether there's room for one more, which then takes it
    var above = name.split('::').map(function (p, i, all) { return left[all.slice(0, i + 1).join('::')]; }).filter(Boolean);
    if (above.some(function (l) { return l.reviews <= 0 || (fresh && l.fresh <= 0); })) return false;
    above.forEach(function (l) { l.reviews--; if (fresh) l.fresh--; });
    return true;
  };
}

// Everything (core/js/cards.js), of the decks chosen, or all if none is; and the names there are to choose from.
function read(chosen, now, most) {
  var d = store.deck(), today = schedule.day(now), out = { at: Math.floor(now), names: [], decks: [], cards: [], days: [], known: 0, total: 0 };
  if (!d) throw new Error('Choose a deck in the settings of Cards for Anki');
  d.decks.forEach(function (x) { if (out.names.indexOf(top(x.name)) < 0) out.names.push(top(x.name)); });
  out.names.sort();
  var names = out.names.filter(function (n) { return chosen.indexOf(n) >= 0; }), due = {}, seen = {}, room = limits(d, today), queue;
  if (!names.length) names = out.names;
  names.forEach(function (n) { due[n] = 0; });
  var cards = store.cards().map(function (c, place) { c.place = place; c.name = d.decks[c.deck].name; return c; }).filter(function (c) { return !c.off && top(c.name) in due; });
  cards.forEach(function (c) {
    out.total++;
    if (c.type === schedule.REVIEW && c.ivl >= KNOWN_DAYS) out.known++;
    if (c.last && schedule.day(c.last) === today) seen[c.note] = c.id;
  });
  // One of a note that's been graded today waits for tomorrow, if its deck says so.
  function waits(c, set) { return set && seen[c.note] && seen[c.note] !== c.id; }
  function sorted(list) { return list.sort(function (a, b) { return a.due - b.due || a.id - b.id; }); }
  queue = sorted(cards.filter(function (c) { return learning(c) && c.due <= now + AHEAD; }));
  queue = queue.concat(sorted(cards.filter(function (c) { return c.type === schedule.REVIEW && c.due <= today; })).filter(function (c) {
    return !waits(c, d.decks[c.deck].preset.buryReviews) && room(c.name, false);
  }), sorted(cards.filter(function (c) { return c.type === schedule.NEW; })).filter(function (c) {
    return !waits(c, d.decks[c.deck].preset.buryNew) && room(c.name, true);
  }));
  queue.forEach(function (c) { due[top(c.name)]++; });
  out.decks = names.map(function (n) { return { name: n, due: due[n] }; });
  var notes = {}, next = queue.filter(function (c) { // a note's other cards wait, or one would give the next away
    var first = !notes[c.note];
    notes[c.note] = 1;
    return first;
  }).slice(0, most);
  store.words(next.map(function (c) { return c.place; })).forEach(function (w, i) {
    var c = next[i];
    out.cards.push({ id: String(c.id), front: w.front, back: w.back, deck: top(c.name), reviews: c.reps, wait: learning(c) && c.due > now ? c.due : 0 });
  });
  for (var i = DAYS - 1; i >= 0; i--) out.days.push(d.days[today - i] || 0);
  out.today = out.days[DAYS - 1];
  return out;
}

// Gives a card its grade: once, however often it's sent.
function grade(g) {
  var d = store.deck(), all = store.cards(), day = schedule.day(g.at / 1000), place = -1, c, done;
  all.forEach(function (x, i) { if (String(x.id) === g.card) place = i; });
  c = all[place];
  if (!c || c.reps !== g.reviews) return false;
  store.saveCard(place, schedule.grade(c, g.rating, Math.floor(g.at / 1000), d.decks[c.deck].preset));
  store.addLog(g);
  d.days[day] = (d.days[day] || 0) + 1;
  if (d.done.day !== day) d.done = { day: day };
  done = d.done[d.decks[c.deck].name] = d.done[d.decks[c.deck].name] || [0, 0]; // new ones, and all but those being learned
  if (!learning(c)) { done[1]++; if (c.type === schedule.NEW) done[0]++; }
  store.saveDeck(d);
  return true;
}

module.exports = { add: add, read: read, grade: grade };
