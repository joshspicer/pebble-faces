// Cards imported to the phone: it keeps them and schedules them itself, as Anki would (schedule.js). The same read and grade as Anki on a
// computer (connect.js).
var schedule = require('./schedule'), store = require('./store');

var AHEAD = 20 * 60;  // seconds a card being learned may come early, with nothing else to do, as Anki comes set
var KNOWN_DAYS = 21, DAYS = 91; // as in connect.js

function top(name) { return name.split('::')[0]; }
function learning(c) { return c.type === schedule.LEARNING || c.type === schedule.RELEARNING; }

function path(name) { return name.toLowerCase().replace(/::/g, '\x1f'); } // to sort decks as Anki does, each before those in it

// Which decks a file (package.js) takes the place of: test(name). Anki writes the decks above the one exported too, but with no cards:
// each of those that has a single deck in it is taken as such, as nothing says otherwise.
function replaced(file) {
  var full = Object.create(null), roots = [];
  file.cards.forEach(function (c) { full[file.decks[c.deck].name] = true; });
  function within(name) { return file.decks.map(function (d) { return d.name; }).filter(function (n) { return n.indexOf(name + '::') === 0; }); }
  file.decks.forEach(function (d) {
    var root = top(d.name), next;
    while (!full[root]) {
      next = within(root).map(function (n) { return root + '::' + n.slice(root.length + 2).split('::')[0]; });
      if (!next.length || next.some(function (n) { return n !== next[0]; })) break;
      root = next[0];
    }
    if ((full[root] || within(root).length) && roots.indexOf(root) < 0) roots.push(root);
  });
  return function (name) { return roots.some(function (r) { return name === r || name.indexOf(r + '::') === 0; }); };
}

// Adds a file's cards to those there are. A deck that's in it takes the place of the one before, but a card graded here since the file
// was made keeps what it has. Returns what went as it's not in the file: [[deck, how many cards]].
function add(file) {
  var was = store.deck() || { decks: [], days: {}, done: {}, skipped: 0 }, had = {}, mine = store.cards(), decks = [], places = Object.create(null), gone = {}, goes = replaced(file), all, kept, day;
  // Where a deck is in the new list, with those above it, as their limits count too.
  function place(name) {
    if (!(name in places)) {
      name.split('::').forEach(function (p, i, parts) {
        var one = parts.slice(0, i + 1).join('::'), d = file.decks.concat(was.decks).filter(function (x) { return x.name === one; })[0];
        if (d && !(one in places)) places[one] = decks.push({ name: one, preset: d.preset }) - 1;
      });
    }
    return places[name];
  }
  mine.forEach(function (c) { had[c.id] = c; });
  all = file.cards.map(function (c) {
    var m = had[c.id];
    delete had[c.id];
    c.deck = place(file.decks[c.deck].name);
    if (m && m.last > c.last) ['type', 'due', 'left', 's', 'd', 'last', 'reps', 'lapses', 'ivl', 'off'].forEach(function (f) { c[f] = m[f]; });
    return c;
  });
  kept = mine.map(function (c, n) { return n; }).filter(function (n) {
    var name = was.decks[mine[n].deck].name;
    if (!had[mine[n].id]) return false;
    if (goes(name)) gone[name] = (gone[name] || 0) + 1;
    return !goes(name);
  });
  var words = store.words(kept);
  kept.forEach(function (n, k) {
    var c = mine[n];
    c.deck = place(was.decks[c.deck].name);
    c.front = words[k].front;
    c.back = words[k].back;
    all.push(c);
  });
  for (day in file.days) was.days[day] = Math.max(was.days[day] || 0, file.days[day]);
  store.save({ decks: decks, days: was.days, done: was.done, skipped: file.skipped, at: Math.floor(Date.now() / 1000) }, all);
  return Object.keys(gone).map(function (name) { return [name, gone[name]]; });
}

// How many a deck and those above it may still give today: Anki counts a card for each of them.
function limits(d, today) {
  var left = Object.create(null), done = d.done.day === today ? d.done : {};
  d.decks.forEach(function (one) { left[one.name] = { fresh: one.preset.fresh, reviews: one.preset.reviews }; });
  d.decks.forEach(function (one) {
    var n = done[one.name] || [0, 0];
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
  }), cards.filter(function (c) { return c.type === schedule.NEW; }).sort(function (a, b) {
    var x = path(a.name), y = path(b.name);
    return x < y ? -1 : x > y ? 1 : a.due - b.due || a.id - b.id;
  }).filter(function (c) {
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
  if (!c || c.reps !== g.reviews || taken(d, g)) return false;
  d.days[day] = (d.days[day] || 0) + 1;
  if (d.done.day !== day) d.done = { day: day };
  done = d.done[d.decks[c.deck].name] = d.done[d.decks[c.deck].name] || [0, 0]; // new ones, and all but those being learned
  if (!learning(c)) { done[1]++; if (c.type === schedule.NEW) done[0]++; }
  d.last = { card: g.card, at: g.at, was: c, day: day, name: d.decks[c.deck].name };
  try {
    store.addLog(g);
    store.saveCard(place, schedule.grade(c, g.rating, Math.floor(g.at / 1000), d.decks[c.deck].preset));
    store.saveDeck(d);
  } catch (e) { // there's no room: the watch keeps it and sends it again
    store.dropLog(g);
    store.saveCard(place, c);
    throw e;
  }
  return true;
}

function taken(d, g) { return !!d.back && d.back.card === g.card && d.back.at === g.at; } // whether it was taken back, and is only sent again

// Takes the last grade back: the card, the counts and the log are as before it. Returns whether the card is without that grade.
function undo(g) {
  var d = store.deck(), l = d && d.last, all = store.cards(), place = -1, done;
  all.forEach(function (x, i) { if (String(x.id) === g.card) place = i; });
  if (place < 0) return false;
  if (taken(d, g)) return true;
  if (!l || l.card !== g.card || l.at !== g.at) {
    if (all[place].reps !== g.reviews) return false;
    store.dropLog(g); // it's taken back already, or a file had the card from before it
    return true;
  }
  store.saveCard(place, l.was);
  store.dropLog(g);
  if (!--d.days[l.day]) delete d.days[l.day];
  done = d.done.day === l.day && d.done[l.name];
  if (done && !learning(l.was)) { done[1]--; if (l.was.type === schedule.NEW) done[0]--; }
  delete d.last;
  d.back = { card: g.card, at: g.at };
  store.saveDeck(d);
  return true;
}

module.exports = { add: add, read: read, grade: grade, undo: undo };
