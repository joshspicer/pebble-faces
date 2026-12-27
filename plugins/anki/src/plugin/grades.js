// The grades given on the watch, kept until Anki has them: it may be on a computer at home. And what's known of the cards meanwhile.
var parse = require('../../../../core/js/config').parse, store = require('./store');

var GRADES = 'grades', SENDING = 'sending', KEPT = 'kept', MISSED = 'missed', BRING = 'bring';
var SENDING_FOR = 20000; // ms before another go at it, if one was cut off
var MISSED_FOR = 60000;  // ms in which, after no answer, one more grade doesn't wait for another
var MANY = 25;           // to send at once
var AGAIN = 60;          // seconds until one that wasn't known comes back

function waiting() { return parse(localStorage.getItem(GRADES)) || []; }
function same(a, b) { return a.card === b.card && a.reviews === b.reviews; }
function kept() { return parse(localStorage.getItem(KEPT)); }

// A card with a grade waiting is done, whatever Anki still says; one that wasn't known comes again.
function without(all, list) {
  list.forEach(function (g) {
    var c = all.cards.filter(function (x) { return x.id === g.card && x.reviews === g.reviews; })[0];
    if (!c) return;
    all.today++;
    all.days[all.days.length - 1]++;
    if (g.rating === 'again') {
      c.reviews++;
      c.wait = Math.floor(g.at / 1000) + AGAIN;
      return;
    }
    all.decks.forEach(function (d) { if (d.name === c.deck && d.due) d.due--; });
    all.cards.splice(all.cards.indexOf(c), 1);
  });
  return all;
}
function keep(all) { localStorage.setItem(KEPT, JSON.stringify(without(all, waiting()))); }
// For when the cards come from somewhere else.
function forget() { localStorage.removeItem(KEPT); localStorage.removeItem(BRING); }

// Once, however often it's sent.
function add(g) {
  var list = waiting(), all = kept();
  if (list.some(function (x) { return same(x, g); })) return;
  localStorage.setItem(GRADES, JSON.stringify(list.concat(g)));
  if (all) localStorage.setItem(KEPT, JSON.stringify(without(all, [g])));
}

// Gives Anki those waiting, never from two places at once. Those it didn't answer about stay. Resolves to how many it took; rejects if
// it can't be reached.
function send(anki, now) {
  var sent = 0;
  if (now - Number(localStorage.getItem(SENDING)) < SENDING_FOR) return Promise.resolve(0);
  localStorage.setItem(SENDING, String(now));
  function next() {
    var some = waiting().slice(0, MANY);
    if (!some.length) return Promise.resolve(sent);
    return anki.grade(some).then(function (done) {
      some.forEach(function (g, i) { if (done[i] !== 'graded') console.log(g.card + ': ' + done[i]); });
      sent += some.length;
      localStorage.setItem(GRADES, JSON.stringify(waiting().filter(function (x) { return !some.some(function (g) { return same(x, g); }); })));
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

module.exports = { add: add, missed: missed, send: send, waiting: waiting, keep: keep, kept: kept, forget: forget, bring: bring, brought: brought };
