// Anki on a computer, by its AnkiConnect add-on (git.sr.ht/~foosoft/anki-connect): the only file that knows it. Anything else that can
// `read` and `grade` the same way could take its place.
var words = require('./words');

var VERSION = 6;
var CARDS = 30;        // to have ready
var KNOWN_DAYS = 21;   // what Anki's own statistics call mature
var DAYS = 91;         // of reviews
var NEW_DAY = 4;       // o'clock, as Anki comes set
var LEARNING = 1;      // Anki's queue of cards due again in minutes
var EASE = { again: 1, hard: 2, good: 3, easy: 4 };

function top(deck) { return deck.split('::')[0]; }
function unique(list) { return list.filter(function (x, i) { return list.indexOf(x) === i; }); }
function inDeck(name) { return 'deck:"' + name.replace(/(["\\*_])/g, '\\$1') + '"'; }
function numbers(a, b) { return a - b; }

function pad(n) { return (n < 10 ? '0' : '') + n; }
function date(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
// How many were reviewed on each of the last DAYS days, today last, from [["2026-12-26", 15], …].
function daily(byDay, now) {
  var count = {}, out = [];
  byDay.forEach(function (d) { count[d[0]] = d[1]; });
  for (var i = DAYS - 1; i >= 0; i--) {
    var d = new Date(now * 1000 - NEW_DAY * 3600 * 1000);
    d.setDate(d.getDate() - i);
    out.push(count[date(d)] || 0);
  }
  return out;
}

// One from each in turn, so no deck waits for another to be done.
function mixed(lists) {
  var out = [];
  for (var i = 0; lists.some(function (l) { return i < l.length; }); i++) {
    lists.forEach(function (l) { if (i < l.length) out.push(l[i]); });
  }
  return out;
}

// post(body) → a promise of the answer.
function open(post, key) {
  function ask(action, params) {
    var body = { action: action, version: VERSION, params: params || {} };
    if (key) body.key = key;
    return post(body).then(function (a) {
      if (a.error) throw new Error(a.error);
      return a.result;
    });
  }
  function find(query) { return ask('findCards', { query: query }); }

  // The cards due in a deck, as Anki has them: those being learned, then reviews, then new ones, each within the day's limits.
  function due(name, stats) {
    var from = inDeck(name) + ' -is:suspended -is:buried ';
    function some(query, most) {
      return most ? find(from + query).then(function (ids) { return ids.sort(numbers).slice(0, most); }) : Promise.resolve([]);
    }
    return Promise.all([some('is:due is:learn', stats.learn_count), some('is:due -is:learn', stats.review_count), some('is:new', stats.new_count)])
      .then(function (found) { return [].concat.apply([], found).slice(0, CARDS); });
  }

  // As the watch shows them. One graded minutes ago waits its time, unless there's nothing else, as in Anki.
  function cards(ids, now) {
    var notes = [];
    function wait(c) { return c.queue === LEARNING && c.due > now ? c.due : 0; }
    if (!ids.length) return Promise.resolve([]);
    return ask('cardsInfo', { cards: ids }).then(function (list) {
      return list.map(function (c, i) { return [c, i]; }).sort(function (a, b) { return wait(a[0]) - wait(b[0]) || a[1] - b[1]; }).map(function (pair) {
        var c = pair[0], s = c.question && notes.indexOf(c.note) < 0 ? words.sides(c.question, c.answer) : null;
        if (!s) return null;
        notes.push(c.note); // its other cards wait, or one would give the next away
        return { id: String(c.cardId), front: s.front, back: s.back, deck: top(c.deckName), reviews: c.reps };
      }).filter(Boolean);
    });
  }

  // Everything (core/js/cards.js), of the decks chosen, or all if none is; and the names there are to choose from.
  function read(chosen, now) {
    var ids, names, out = { at: Math.floor(now) };
    function count(s) { return s ? s.new_count + s.learn_count + s.review_count : 0; }
    return ask('deckNamesAndIds').then(function (all) {
      ids = all;
      out.names = unique(Object.keys(all).map(top)).filter(function (n) { return all[n]; }).sort();
      return ask('getDeckStats', { decks: out.names });
    }).then(function (stats) {
      function of(n) { return stats[ids[n]]; }
      if (out.names.length > 1) out.names = out.names.filter(function (n) { return n !== 'Default' || count(of(n)); }); // Anki's own, often unused
      names = out.names.filter(function (n) { return chosen.indexOf(n) >= 0; });
      if (!names.length) names = out.names;
      out.decks = names.map(function (n) { return { name: n, due: count(of(n)) }; });
      return Promise.all(names.map(function (n) { return of(n) ? due(n, of(n)) : []; }));
    }).then(function (lists) {
      return cards(mixed(lists).slice(0, CARDS), now);
    }).then(function (list) {
      out.cards = list;
      var from = '(' + names.map(inDeck).join(' or ') + ') -is:suspended';
      return Promise.all([ask('getNumCardsReviewedByDay'), find(from), find(from + ' prop:ivl>=' + KNOWN_DAYS)]);
    }).then(function (more) {
      out.days = daily(more[0], now);
      out.today = out.days[DAYS - 1];
      out.total = more[1].length;
      out.known = more[2].length;
      return out;
    });
  }

  // Gives a card its grade, unless it's had another review since it was read. Resolves to whether it did.
  function grade(g) {
    return ask('cardsInfo', { cards: [Number(g.card)] }).then(function (list) {
      if (!list[0] || list[0].reps !== g.reviews) return false;
      return ask('answerCards', { answers: [{ cardId: Number(g.card), ease: EASE[g.rating] }] }).then(function (done) { return done[0]; });
    });
  }
  return { read: read, grade: grade };
}

module.exports = { open: open, EASE: EASE, daily: daily };
