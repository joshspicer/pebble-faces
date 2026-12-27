// The grades given on the watch, kept until Anki has them: it may be on a computer at home. And what's known of the cards meanwhile.
var parse = require('../../../../core/js/config').parse, store = require('./store');

var UNDO = 'undo'; // the rating of what takes a card's last grade back
var TOLD = 'told';  // in localStorage, as these: what Anki took lately, as what's read of it meanwhile may not show it
var READING = 'reading'; // when each read of Anki that's still going began: two can be at once
var GRADES = 'grades', SENDING = 'sending', KEPT = 'kept', MISSED = 'missed', BRING = 'bring';
var SENDING_FOR = 20000; // ms before another go at it, if one was cut off
var MISSED_FOR = 60000;  // ms in which, after no answer, one more grade doesn't wait for another
var READ_FOR = 120000;   // ms after which one was cut off: anki.js gives none longer
var MANY = 25;           // to send at once
var AGAIN = 60;          // seconds until one that wasn't known comes back

function waiting() { return parse(localStorage.getItem(GRADES)) || []; }
function told() { return parse(localStorage.getItem(TOLD)) || []; }
function same(a, b) { return a.card === b.card && a.reviews === b.reviews; }
function once(a, b) { return same(a, b) && a.at === b.at; } // a grade, and what takes it back
function very(a, b) { return once(a, b) && a.rating === b.rating; }
// Those of a list, the oldest first, that weren't taken back.
function standing(list) {
  return list.reduce(function (out, g) { return g.rating === UNDO ? out.filter(function (x) { return !once(x, g); }) : out.concat(g); }, []);
}
function kept() { return parse(localStorage.getItem(KEPT)); }

// A card with a grade waiting is done, whatever Anki still says; one that wasn't known comes again. If the cards were read `meanwhile`,
// Anki may have counted the review already, with the card still among those due.
function without(all, list, meanwhile) {
  list.forEach(function (g) {
    var c = all.cards.filter(function (x) { return x.id === g.card && (meanwhile || x.reviews === g.reviews); })[0];
    if (!c) return;
    all.today++;
    all.days[all.days.length - 1]++;
    if (g.rating === 'again') {
      c.reviews = Math.max(c.reviews, g.reviews + 1);
      c.wait = Math.max(c.wait || 0, Math.floor(g.at / 1000) + AGAIN);
      return;
    }
    all.decks.forEach(function (d) { if (d.name === c.deck && d.due) d.due--; });
    all.cards.splice(all.cards.indexOf(c), 1);
  });
  return all;
}
function reading(now) { return (parse(localStorage.getItem(READING)) || []).filter(function (began) { return now - began < READ_FOR; }); }
// A read of Anki begins, and is over.
function begin(now) { localStorage.setItem(READING, JSON.stringify(reading(now).concat(now))); }
function end(began) {
  var going = reading(Date.now()), i = going.indexOf(began);
  if (i >= 0) going.splice(i, 1);
  localStorage.setItem(READING, JSON.stringify(going));
}
// Keeps what was read of Anki, `began` ms: a card graded since is done, though it may not say so. What Anki took since the oldest read
// still going is for that one to know too.
function keep(all, began) {
  var list = told(), had = kept(), oldest = Math.min.apply(null, reading(Date.now()).concat(began));
  function since(ms) { return list.filter(function (g) { return g.told >= ms; }); }
  localStorage.setItem(TOLD, JSON.stringify(since(oldest)));
  if (had) all.last = had.last;
  localStorage.setItem(KEPT, JSON.stringify(without(all, standing(since(began).concat(waiting())), true)));
}
// For when the cards come from somewhere else.
function forget() { [KEPT, TOLD, READING, BRING].forEach(function (k) { localStorage.removeItem(k); }); }

// Once, however often it's sent.
function add(g) {
  var list = waiting(), all = kept(), c;
  if (standing(told().concat(list)).some(function (x) { return same(x, g); })) return;
  localStorage.setItem(GRADES, JSON.stringify(list.concat(g)));
  if (!all) return;
  c = all.cards.filter(function (x) { return same({ card: x.id, reviews: x.reviews }, g); })[0];
  all.last = c && { at: g.at, again: g.rating === 'again', card: JSON.parse(JSON.stringify(c)) };
  localStorage.setItem(KEPT, JSON.stringify(without(all, [g])));
}

// Takes back the last grade: here, if it hasn't gone to Anki, which this returns; else Anki is yet to be told, if `able`.
function undo(g, able, now) {
  var list = waiting(), here = list.some(function (x) { return x.rating !== UNDO && once(x, g); }) && !busy(now), all = kept(), l = all && all.last;
  if (!here && !able) return false;
  localStorage.setItem(GRADES, JSON.stringify(here ? list.filter(function (x) { return !once(x, g); }) : list.concat({ card: g.card, reviews: g.reviews, rating: UNDO, at: g.at, took: 0 })));
  if (l && l.card.id === g.card && l.at === g.at) {
    all.cards = [l.card].concat(all.cards.filter(function (c) { return c.id !== g.card; }));
    all.today--;
    all.days[all.days.length - 1]--;
    if (!l.again) all.decks.forEach(function (d) { if (d.name === l.card.deck) d.due++; });
    delete all.last;
    localStorage.setItem(KEPT, JSON.stringify(all));
  }
  return here;
}

// Whether a grade may be on its way to Anki just now.
function going(g, now) { return busy(now) && waiting().some(function (x) { return x.rating !== UNDO && once(x, g); }); }
function busy(now) { return now - Number(localStorage.getItem(SENDING)) < SENDING_FOR; }
// Gives Anki those waiting, never from two places at once. Those it didn't answer about stay. Resolves to what it said of each it took;
// rejects if it can't be reached.
function send(anki, now) {
  var sent = [];
  if (busy(now)) return Promise.resolve(sent);
  localStorage.setItem(SENDING, String(now));
  function next() {
    var some = waiting().slice(0, MANY);
    if (!some.length) return Promise.resolve(sent);
    return anki.grade(some).then(function (done) {
      some.forEach(function (g, i) {
        if (done[i] !== 'graded') console.log(g.card + ': ' + done[i]);
        sent.push(done[i]);
        g.told = Date.now();
      });
      localStorage.setItem(TOLD, JSON.stringify(told().concat(some)));
      localStorage.setItem(GRADES, JSON.stringify(waiting().filter(function (x) { return !some.some(function (g) { return very(x, g); }); })));
      return next();
    });
  }
  function over(missed) {
    localStorage.removeItem(SENDING);
    localStorage.setItem(MISSED, missed);
  }
  return next().then(function (n) { over(0); return n; }, function (e) { over(now); throw e; });
}

function missed(now) { return now - Number(localStorage.getItem(MISSED)) < MISSED_FOR; }

// Brings Anki the grades from when the phone kept the cards itself (store.js). Only with our add-on, as they're from other days. Those of
// cards Anki doesn't have stay. Resolves to how many it took and how many are left, and why.
function bring(anki) {
  var all = store.log(), left = [], many = all.length;
  function over(why) {
    var how = { sent: many - left.length, left: left.length, why: why };
    localStorage.setItem(BRING, JSON.stringify(how));
    return how;
  }
  if (!all.length) return Promise.resolve(over(''));
  function next() {
    var some = all.slice(0, MANY);
    if (!some.length) return over(left.length ? 'gone' : '');
    return anki.grade(some).then(function (done) {
      left = left.concat(some.filter(function (g, i) { return done[i] === 'gone'; }));
      all = all.slice(MANY);
      store.saveLog(left.concat(all));
      return next();
    });
  }
  return anki.helped().then(function (yes) {
    if (yes) return next();
    left = all;
    return over('helper');
  });
}
// What came of that last, or null if it's yet to be done.
function brought() { return parse(localStorage.getItem(BRING)); }

module.exports = { UNDO: UNDO, add: add, undo: undo, going: going, begin: begin, end: end, missed: missed, send: send, waiting: waiting, keep: keep, kept: kept, forget: forget, bring: bring, brought: brought };
