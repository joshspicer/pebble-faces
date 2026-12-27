// The grades given on the watch, kept until Anki has them: it may be on a computer at home. And what's known of the cards meanwhile.
var parse = require('../../../../core/js/config').parse;

var GRADES = 'grades', SENDING = 'sending', KEPT = 'kept', MISSED = 'missed';
var SENDING_FOR = 20000; // ms before another go at it, if one was cut off
var MISSED_FOR = 60000;  // ms in which, after no answer, one more grade doesn't wait for another

function waiting() { return parse(localStorage.getItem(GRADES)) || []; }
function same(a, b) { return a.card === b.card && a.reviews === b.reviews; }
function kept() { return parse(localStorage.getItem(KEPT)); }

// A card with a grade waiting is done, whatever Anki still says.
function without(all, list) {
  list.forEach(function (g) {
    var i = all.cards.map(function (c) { return c.id === g.card && c.reviews === g.reviews; }).indexOf(true);
    if (i < 0) return;
    all.decks.forEach(function (d) { if (d.name === all.cards[i].deck && d.due) d.due--; });
    all.cards.splice(i, 1);
    all.today++;
    all.days[all.days.length - 1]++;
  });
  return all;
}
function keep(all) { localStorage.setItem(KEPT, JSON.stringify(without(all, waiting()))); }

// Once, however often it's sent.
function add(g) {
  var list = waiting(), all = kept();
  if (list.some(function (x) { return same(x, g); })) return;
  localStorage.setItem(GRADES, JSON.stringify(list.concat(g)));
  if (all) localStorage.setItem(KEPT, JSON.stringify(without(all, [g])));
}

// Gives Anki those waiting, one at a time and never two at once; one it won't take any more is dropped, and one it didn't answer
// about stays. Rejects if it can't be reached.
function send(anki, now) {
  if (now - Number(localStorage.getItem(SENDING)) < SENDING_FOR) return Promise.resolve();
  localStorage.setItem(SENDING, String(now));
  function next() {
    var g = waiting()[0];
    if (!g) return Promise.resolve();
    return anki.grade(g).then(function (took) {
      if (!took) console.log('not graded: ' + g.card + ' has changed in Anki');
      localStorage.setItem(GRADES, JSON.stringify(waiting().filter(function (x) { return !same(x, g); })));
      return next();
    });
  }
  function over(missed) {
    localStorage.removeItem(SENDING);
    localStorage.setItem(MISSED, missed);
  }
  return next().then(function () { over(0); }, function (e) { over(now); throw e; });
}

function missed(now) { return now - Number(localStorage.getItem(MISSED)) < MISSED_FOR; }

module.exports = { add: add, missed: missed, send: send, waiting: waiting, keep: keep, kept: kept };
