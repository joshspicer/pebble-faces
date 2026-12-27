// Anki on a computer, by its AnkiConnect add-on (git.sr.ht/~foosoft/anki-connect): the only file that knows it. Anything else that can
// `read` and `grade` the same way could take its place.
var GRADES = require('./schedule').GRADES, UNDO = require('./grades').UNDO, words = require('./words');

var VERSION = 6;
var CARDS = 100;       // to have ready, for when Anki's out of reach
var KNOWN_DAYS = 21;   // what Anki's own statistics call mature
var DAYS = 91;         // of reviews
var NEW_DAY = 4;       // o'clock, as Anki comes set
var LEARNING = 1;      // Anki's queue of cards due again in minutes
var OWN = 'gradeCards', DUE = 'dueCards'; // what our add-on adds (plugins/anki/addon)
var KINDS = [['learn_count', 'is:due is:learn'], ['review_count', 'is:due -is:learn'], ['new_count', 'is:new']];

function top(deck) { return deck.split('::')[0]; }
function unique(list) { return list.filter(function (x, i) { return list.indexOf(x) === i; }); }
function quoted(name) { return name.replace(/(["\\*_])/g, '\\$1'); }
function inDeck(name) { return 'deck:"' + quoted(name) + '"'; }
function above(name) { return name.split('::').map(function (p, i, all) { return all.slice(0, i + 1).join('::'); }); } // and itself
function path(name) { return name.toLowerCase().replace(/::/g, '\x1f'); } // to sort decks as Anki does, each before those in it
function byDeck(a, b) { return path(a) < path(b) ? -1 : path(a) > path(b) ? 1 : 0; }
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

// A card to type the answer to has a mark for where.
function typed(html, fields) {
  return html.replace(/\[\[type:(?:[^\]]*:)?([^\]:]+)\]\]/g, function (all, name) { return fields && fields[name] ? fields[name].value : ''; });
}

// One from each in turn, so no deck waits for another to be done.
function mixed(lists) {
  var out = [];
  for (var i = 0; lists.some(function (l) { return i < l.length; }); i++) {
    lists.forEach(function (l) { if (i < l.length) out.push(l[i]); });
  }
  return out;
}

// AnkiConnect turns away a sixth call at once (webBacklog in its config): the others wait their turn.
var MOST = 4, going = 0, turns = [];
function turn(call) {
  function next() {
    if (going < MOST && turns.length) { going++; turns.shift()(); }
  }
  return new Promise(function (done, fail) {
    function over(tell) { return function (x) { going--; next(); tell(x); }; }
    turns.push(function () { call().then(over(done), over(fail)); });
    next();
  });
}

// post(body) → a promise of the answer.
function open(post, key) {
  function ask(action, params) {
    var body = { action: action, version: VERSION, params: params || {} };
    if (key) body.key = key;
    return turn(function () { return post(body); }).then(function (a) {
      if (a.error) throw new Error(/api key/i.test(a.error) ? 'Anki wants a different password' : a.error);
      return a.result;
    });
  }
  function find(query) { return ask('findCards', { query: query }); }

  // Of the new cards a search has, the first `most` by position: AnkiConnect doesn't say where one is, but Anki can search by it.
  function first(query, all, most) {
    if (all.length <= most) return Promise.resolve(all);
    function upTo(n) { return find(query + ' prop:pos<=' + n); }
    function between(low, high, under, over) { // `under` is too few of them, `over` enough
      if (high - low < 2) return under.concat(over.sort(numbers).filter(function (c) { return under.indexOf(c) < 0; })).slice(0, most);
      var half = Math.floor((low + high) / 2);
      return upTo(half).then(function (ids) { return ids.length < most ? between(half, high, ids, over) : between(low, half, under, ids); });
    }
    function reach(low, high, under) {
      return upTo(high).then(function (ids) { return ids.length < most ? reach(high, high * 4, ids) : between(low, high, under, ids); });
    }
    return reach(-1, 1024, []);
  }
  // The cards to do in a deck today: those being learned, then reviews, then new ones; a deck's own before those of the decks in it, as
  // many as Anki says each has left, and those above it.
  function due(name, stats) {
    var decks = Object.keys(stats).filter(function (n) { return above(n).indexOf(name) >= 0; }).sort(byDeck), out = [];
    return Promise.all(KINDS.map(function (kind) {
      return Promise.all(decks.map(function (d) {
        var query = inDeck(d) + ' -deck:"' + quoted(d) + '::*" -is:suspended -is:buried ' + kind[1], most = Math.min(CARDS, stats[d][kind[0]]);
        if (!most) return [];
        return find(query).then(function (ids) { return kind[1] === 'is:new' ? first(query, ids.sort(numbers), most) : ids.sort(numbers); });
      }));
    })).then(function (found) {
      found.forEach(function (lists, k) {
        var left = Object.create(null);
        decks.forEach(function (d) { left[d] = stats[d][KINDS[k][0]]; });
        lists.forEach(function (ids, i) {
          var up = above(decks[i]).filter(function (d) { return d in left; });
          ids.forEach(function (id) {
            if (up.some(function (d) { return left[d] <= 0; })) return;
            up.forEach(function (d) { left[d]--; });
            out.push(id);
          });
        });
      });
      return out.slice(0, CARDS);
    });
  }
  // What our add-on answers, or null if Anki hasn't got it.
  function own(action, params) { return ask(action, params).then(null, function (e) { if (/unsupported/.test(e.message)) return null; throw e; }); }

  // As the watch shows them. One graded minutes ago waits its time, unless there's nothing else, as in Anki. If they're `loose`, the new
  // ones of each deck are yet to be put in order.
  function cards(ids, now, loose) {
    var notes = [];
    function wait(c) { return c.queue === LEARNING && c.due > now ? c.due : 0; }
    if (!ids.length) return Promise.resolve([]);
    return ask('cardsInfo', { cards: ids }).then(function (list) {
      if (loose) unique(list.map(function (c) { return c.queue === 0 ? c.deckName : ''; })).filter(Boolean).forEach(function (deck) {
        function its(c) { return c.queue === 0 && c.deckName === deck; }
        var sorted = list.filter(its).sort(function (a, b) { return a.due - b.due || a.cardId - b.cardId; });
        list = list.map(function (c) { return its(c) ? sorted.shift() : c; });
      });
      return list.map(function (c, i) { return [c, i]; }).sort(function (a, b) { return wait(a[0]) - wait(b[0]) || a[1] - b[1]; }).map(function (pair) {
        var c = pair[0], s = c.question && notes.indexOf(c.note) < 0 ? words.sides(typed(c.question), typed(c.answer, c.fields)) : null;
        if (!s) return null;
        notes.push(c.note); // its other cards wait, or one would give the next away
        return { id: String(c.cardId), front: s.front, back: s.back, deck: top(c.deckName), reviews: c.reps, wait: wait(c) };
      }).filter(Boolean);
    });
  }

  // Everything (core/js/cards.js), of the decks chosen, or all if none is; and the names there are to choose from.
  function read(chosen, now) {
    var ids, names, theirs, out = { at: Math.floor(now) };
    function count(s) { return s ? s.new_count + s.learn_count + s.review_count : 0; }
    return ask('getNumCardsReviewedByDay').then(function (days) { // first: a grade given since is counted by who keeps this
      out.days = daily(days, now);
      out.today = out.days[DAYS - 1];
      return ask('deckNamesAndIds');
    }).then(function (all) {
      ids = all;
      out.names = unique(Object.keys(all).map(top)).filter(function (n) { return all[n]; }).sort();
      return ask('getDeckStats', { decks: out.names });
    }).then(function (stats) {
      function of(n) { return stats[ids[n]]; }
      if (out.names.length > 1) out.names = out.names.filter(function (n) { return n !== 'Default' || count(of(n)); }); // Anki's own, often unused
      names = out.names.filter(function (n) { return chosen.indexOf(n) >= 0; });
      if (!names.length) names = out.names;
      out.decks = names.map(function (n) { return { name: n, due: count(of(n)) }; });
      return own(DUE, { decks: names, most: CARDS });
    }).then(function (queues) {
      var under = Object.keys(ids).filter(function (n) { return names.indexOf(top(n)) >= 0; });
      theirs = !!queues;
      if (theirs) return names.map(function (n) { return queues[n] || []; });
      return ask('getDeckStats', { decks: under }).then(function (stats) {
        var by = {};
        under.forEach(function (n) { if (stats[ids[n]]) by[n] = stats[ids[n]]; });
        return Promise.all(names.map(function (n) { return due(n, by); }));
      });
    }).then(function (lists) {
      return cards(mixed(lists).slice(0, CARDS), now, !theirs);
    }).then(function (list) {
      out.cards = list;
      var from = '(' + names.map(inDeck).join(' or ') + ') -is:suspended';
      return Promise.all([find(from), find(from + ' prop:ivl>=' + KNOWN_DAYS)]);
    }).then(function (more) {
      out.total = more[0].length;
      out.known = more[1].length;
      return out;
    });
  }

  // Whether Anki has our add-on.
  function helped() { return own(OWN, { grades: [] }).then(function (a) { return !!a; }); }
  // Whether it answers anyone, with no password.
  function open() { return post({ action: 'version', version: VERSION }).then(function (a) { return !a.error; }); }

  // Without it, a card is graded as if just now, and not at all if it's had another review since it was read.
  function plain(g) {
    if (g.rating === UNDO) return Promise.resolve('late');
    return ask('cardsInfo', { cards: [Number(g.card)] }).then(function (list) {
      if (!list[0] || list[0].reps !== g.reviews) return 'changed';
      return ask('answerCards', { answers: [{ cardId: Number(g.card), ease: GRADES[g.rating] }] }).then(function () { return 'graded'; });
    });
  }

  // Gives cards their grades, the oldest first, and resolves to what became of each: 'graded'; 'logged', in its history only, as a later
  // review decides; 'had', if it came before; 'changed'; 'gone', if there's no such card; or 'failed'. One taken back is 'back', or 'late'
  // if it can't be any more.
  function grade(list) {
    return helped().then(function (yes) {
      if (yes) return ask(OWN, { grades: list.map(function (g) { return { card: g.card, ease: GRADES[g.rating] || 0, at: g.at, took: g.took }; }) });
      return list.reduce(function (before, g) {
        return before.then(function (done) { return plain(g).then(function (one) { return done.concat(one); }); });
      }, Promise.resolve([]));
    });
  }

  // Has Anki sync with AnkiWeb, if it's signed in. Resolves once it has.
  function sync() { return ask('sync'); }
  return { read: read, grade: grade, helped: helped, open: open, sync: sync };
}

module.exports = { open: open, daily: daily };
