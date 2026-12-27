// The grades given on the watch, kept until Anki has them: it may be on a computer at home. And what's known of the cards meanwhile.
var parse = require('../../../../core/js/config').parse, store = require('./store');

var UNDO = 'undo'; // the rating of what takes a card's last grade back
var TOLD = 'told';  // in localStorage, as these: what was told Anki in the last day, and what it said (`got`), and what was taken back before
var GRADES = 'grades', SENDING = 'sending', KEPT = 'kept', MISSED = 'missed', BRING = 'bring';
var SENDING_FOR = 20000; // ms before another go at it, if one was cut off
var MISSED_FOR = 60000;  // ms in which, after no answer, one more grade doesn't wait for another
var DAY = 24 * 3600000;  // ms
var TOOK = ['graded', 'logged', 'had']; // what Anki says of a grade it has (connect.js)
var OVER = 'over';       // and of one it had, but has the card back from before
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
function has(g) { return TOOK.indexOf(g.got) >= 0; }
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
// Keeps what was read of Anki, `began` ms: a card graded since is done, though it may not say so. One graded before that it still has as
// it was had its grade undone there, so it can have another.
function keep(all, began) {
  var list = told(), had = kept();
  list.forEach(function (g) {
    if (g.told < began && has(g) && all.cards.some(function (c) { return c.id === g.card && c.reviews === g.reviews; })) g.got = OVER;
  });
  saveTold(list);
  // Read between a grade and its undo, a card has a review it no longer has.
  list.filter(function (g) { return g.got === 'back' && g.told >= began; }).concat(waiting()).forEach(function (g) {
    if (g.rating === UNDO) all.cards.forEach(function (c) { if (c.id === g.card && c.reviews === g.reviews + 1) { c.reviews = g.reviews; c.wait = 0; } });
  });
  if (had) all.last = had.last;
  localStorage.setItem(KEPT, JSON.stringify(without(all, standing(list.filter(function (g) { return g.told >= began; }).concat(waiting())), true)));
}
function saveTold(list) {
  var now = Date.now();
  localStorage.setItem(TOLD, JSON.stringify(list.filter(function (g) { return now - g.told < DAY; })));
}
// For when the cards come from somewhere else.
function forget() { [KEPT, TOLD, BRING].forEach(function (k) { localStorage.removeItem(k); }); }

// Once, however often it's sent, though it was taken back since; and one to a review: the watch may have shown a card that was done.
function add(g) {
  var list = waiting(), all = kept(), before = told().filter(function (x) { return x.rating === UNDO || x.got === OVER || has(x); }).concat(list), c;
  if (before.some(function (x) { return once(x, g); })) return;
  if (standing(before.filter(function (x) { return x.got !== OVER; })).some(function (x) { return same(x, g); })) return;
  localStorage.setItem(GRADES, JSON.stringify(list.concat(g)));
  if (!all) return;
  c = all.cards.filter(function (x) { return same({ card: x.id, reviews: x.reviews }, g); })[0];
  all.last = c && { at: g.at, again: g.rating === 'again', card: JSON.parse(JSON.stringify(c)) };
  localStorage.setItem(KEPT, JSON.stringify(without(all, [g])));
}

// Takes back the last grade: here, if it hasn't gone to Anki. Returns whether it's done; if not, Anki is yet to be told, if `able`.
function undo(g, able, now) {
  var list = waiting(), here = list.some(function (x) { return x.rating !== UNDO && once(x, g); }) && !busy(now), all = kept(), l = all && all.last;
  function done(x) { return x.rating === UNDO && once(x, g); }
  if (told().some(done)) return true;
  if (list.some(done)) return false;
  if (!here && !able) return false;
  localStorage.setItem(GRADES, JSON.stringify(here ? list.filter(function (x) { return !once(x, g); }) : list.concat({ card: g.card, reviews: g.reviews, rating: UNDO, at: g.at, took: 0 })));
  if (here) saveTold(told().concat({ card: g.card, reviews: g.reviews, rating: UNDO, at: g.at, told: now }));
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
        g.got = done[i];
      });
      saveTold(told().concat(some.filter(function (g) { return g.rating !== UNDO || g.got === 'back'; })));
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

module.exports = { UNDO: UNDO, add: add, undo: undo, going: going, missed: missed, send: send, waiting: waiting, keep: keep, kept: kept, forget: forget, bring: bring, brought: brought };
