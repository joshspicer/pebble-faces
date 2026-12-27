// node tests/deck.test.js — an Anki package (decks/, made by Anki itself) imported to the phone, studied there, and then handed to Anki.
var assert = require('assert'), fs = require('fs'), path = require('path');
var stand = require('./anki'), cards = require('../core/js/cards'), P = '../plugins/anki/src/plugin/';
var open = require(P + 'package'), phone = require(P + 'phone'), schedule = require(P + 'schedule'), store = require(P + 'store'), words = require(P + 'words');
var truth = JSON.parse(fs.readFileSync(path.join(__dirname, 'decks/anki.json'))), failed = 0, tests = [];
function test(name, fn) { tests.push([name, fn]); }
function bytes(name) { return new Uint8Array(fs.readFileSync(path.join(__dirname, 'decks', name))); }

var kept = {}, secret = {}, on, picked, there, clock = Date.now, wait = global.setTimeout, log = console.log;
global.localStorage = { getItem: function (k) { return k in kept ? kept[k] : null; }, setItem: function (k, v) { kept[k] = String(v); }, removeItem: function (k) { delete kept[k]; } };
global.setTimeout = function (f, ms) { var t = wait(f, ms); if (t.unref) t.unref(); return t; };
global.fetch = function (url, o) { return there.post(JSON.parse(o.body)).then(function (a) { return { json: function () { return a; } }; }); };
global.Pebble = { secureStorage: { getItem: function (k) { return Promise.resolve(secret[k]); }, setItem: function (k, v) { secret[k] = v; return Promise.resolve(); } },
  fileSystem: { getHandle: function () { return Promise.resolve({ getFile: function () { return Promise.resolve(picked); } }); } },
  refreshSources: function () {}, registerSourceHandler: function (f) { on.source = f; }, registerActionHandler: function (f) { on.action = f; }, registerConfigHandler: function (f) { on.config = f; } };
function run(what, message) {
  on = {};
  delete require.cache[require.resolve(P + 'index')];
  console.log = function () {};
  require(P + 'index');
  return new Promise(function (done) {
    if (what === 'config') on.config(message, done);
    else on[what](message, { data: done, ok: done, error: function (code, text) { done({ error: code, text: text }); } });
  }).then(function (r) { console.log = log; return r; });
}
function read(item) { return run('source', { category: 'flashcards', item: item }).then(function (d) { return cards.read(item, d.instances); }); }
function grade(c, rating) { return run('action', { action: 'grade', args: { card: c.id, reviews: c.reviews, rating: rating, at: Math.floor(Date.now() / 1000), took: 4000 } }); }
function add(file, size) {
  picked = { size: size || file.length, arrayBuffer: function () { return Promise.resolve(file.buffer.slice(file.byteOffset, file.byteOffset + file.length)); } };
  return run('config', { save: { from: 'file' }, press: 'file', file: 'x' }).then(function (now) { return now.sections[1].settings[0]; });
}
// The day after the packages were made, whenever this runs.
var MADE = Math.max.apply(null, Object.keys(truth.cards).map(function (i) { return truth.cards[i].last || 0; }));
function begin() { var by = (MADE + 86400) * 1000 - clock(); kept = {}; secret = {}; Date.now = function () { return clock() + by; }; }
function later(days) { var by = days * 86400000, was = Date.now; Date.now = function () { return was() + by; }; }
function each(list, fn) { return list.reduce(function (before, x) { return before.then(function () { return fn(x); }); }, Promise.resolve()); }

['new', 'old', 'older'].forEach(function (name) {
  test(name + '.apkg has the cards, words and scheduling Anki has', function () {
    var file = open.read(bytes(name + '.apkg')), left = Object.keys(truth.cards).length, today = truth.day;

    file.cards.forEach(function (c) {
      var t = truth.cards[c.id], two = words.sides(t.question, t.answer), f = t.facts, due = f[1] === 2 || f[1] === -1 && f[0] === 2 ? f[2] - t.today + today : f[2];
      function flat(s) { return s.replace(/\s+/g, ' '); }
      assert.deepStrictEqual([flat(c.front), flat(c.back), file.decks[c.deck].name], [flat(two.front), flat(two.back), t.deck]);
      assert.deepStrictEqual([c.type, c.due, c.ivl, c.reps, c.lapses, c.left, c.off], [f[0], due, f[3], f[4], f[5], f[0] === 1 || f[0] === 3 ? f[6] % 1000 : 0, f[1] === -1 ? 1 : 0], c.front);
      if (t.memory) assert.ok(Math.abs(c.s - t.memory[0]) < 0.001 && Math.abs(c.d - t.memory[1]) < 0.001 && c.last === t.last);
      left--;
    });
    assert.deepStrictEqual([left, file.skipped], [5, 5], 'those with only a picture or an emoji');
    var meteo = file.decks.filter(function (d) { return d.name === 'Meteo'; })[0].preset;
    assert.deepStrictEqual([meteo.fresh, meteo.learn, meteo.retention], [7, [2, 20], 0.85]);
  });
});
test('cards come next when Anki says', function () {
  var n = 0;
  truth.answers.forEach(function (set) {
    var preset = Object.assign({}, schedule.PRESET, set.preset);
    set.cards.forEach(function (seq) {
      var c = { type: 0, due: 0, left: 0, s: 0, d: 0, last: 0, reps: 0, lapses: 0, ivl: 0, off: 0 }, now = Math.floor(new Date(2026, 5, 1, 12) / 1000);
      seq.forEach(function (a) {
        now += a[1] * 86400;
        c = schedule.grade(c, ['again', 'hard', 'good', 'easy'][a[0] - 1], now, preset);
        var due = c.type === schedule.REVIEW ? c.due - schedule.day(now) : c.due - now;
        assert.deepStrictEqual([c.type, c.left, c.lapses], [a[2], a[2] === 2 ? 0 : a[5], a[8]]);
        assert.ok(Math.abs(due - a[3]) <= 1 && Math.abs(c.s / a[6] - 1) < 0.001 && Math.abs(c.d - a[7]) < 0.002, JSON.stringify([a, c])); // it counts in fewer digits
        n++;
      });
    });
  });
  assert.ok(n > 700);
});
test('a deck is added, studied and counted, with no computer', function () {
  var first, due;
  begin();
  return read('progress').then(function (p) {
    assert.ok(/Choose a deck/.test(p.problem));
    return add(bytes('new.apkg'));
  }).then(function (button) {
    assert.strictEqual(button.note.text, '67 cards added. 5 cards without words on both sides left out');
    assert.ok(/^67 cards in Italiano, Meteo$/.test(button.sub), button.sub);
    return read('progress');
  }).then(function (p) {
    due = p.due;
    assert.deepStrictEqual([p.problem, p.total, p.today], ['', 64, 0], 'the three suspended don\'t count');
    return read('card');
  }).then(function (l) {
    assert.ok(l.length <= 30 && l.length > 10);
    first = l[0];
    return grade(first, 'easy').then(function () { return grade(first, 'easy'); });
  }).then(function () { return Promise.all([read('progress'), read('card')]); }).then(function (r) {
    assert.deepStrictEqual([r[0].today, r[0].due], [1, due - 1], 'once, though it was sent twice');
    assert.ok(r[1].every(function (c) { return c.id !== first.id; }));
    first = r[1][0];
    return grade(first, 'again');
  }).then(function () { return read('card'); }).then(function (l) {
    assert.ok(l.every(function (c) { return c.id !== first.id; }), 'not again right away');
    later(1 / 48);
    return read('card');
  }).then(function (l) {
    var note = store.cards().filter(function (c) { return String(c.id) === first.id; })[0].note, of = {};
    store.cards().forEach(function (c) { of[c.id] = c.note; });
    assert.strictEqual(l.slice(0, 9).filter(function (c) { return of[c.id] === note; }).length, 1, 'half an hour later it is, or another of its note');
  });
});
test('no more new ones in a day than the deck says', function () {
  begin();
  return add(bytes('new.apkg')).then(function () {
    function fresh() { return phone.read(['Meteo'], Date.now() / 1000, 999).cards.filter(function (c) { return !c.reviews; }); }
    var n = fresh().length;
    assert.ok(n > 1 && n <= 7);
    var d = phone.read(['Meteo'], Date.now() / 1000, 999).decks[0].due;
    phone.grade({ card: fresh()[0].id, reviews: 0, rating: 'easy', at: Date.now() });
    assert.strictEqual(phone.read(['Meteo'], Date.now() / 1000, 999).decks[0].due, d - 1);
  });
});
test('a newer file takes the place of the old, but not of what was graded since', function () {
  var c, before;
  begin();
  return add(bytes('old.apkg')).then(function () { return read('card'); }).then(function (l) {
    c = l[0];
    return grade(c, 'easy');
  }).then(function () {
    before = store.cards().filter(function (x) { return String(x.id) === c.id; })[0];
    return add(bytes('new.apkg'));
  }).then(function () {
    var after = store.cards().filter(function (x) { return String(x.id) === c.id; });
    assert.deepStrictEqual([after.length, after[0].due, after[0].reps, store.deck().count, store.log().length], [1, before.due, before.reps, 67, 1]);
  });
});

// Anki with the same cards, as if the same file had been imported there.
function same(options) {
  there = stand(Object.assign({ addon: true, cards: [] }, options));
  if (!options.empty) store.cards().forEach(function (c) { there.cards.push({ id: c.id, note: c.note, deck: 'Italiano', front: 'a', back: 'b', gap: 0, kind: 'known', days: 1, reps: 0, due: 0 }); });
}
function study(days) { // some cards every day
  return each(days, function () {
    later(1);
    return read('card').then(function (l) { return each(l.slice(0, 5), function (c) { return grade(c, 'good'); }); });
  });
}
function connect() { return run('config', { save: { from: 'anki', address: 'mac.local' } }).then(function (now) { return now.sections[2]; }); }

test('what was studied on the phone goes to Anki once, each at its own time', function () {
  var all;
  begin();
  return add(bytes('new.apkg')).then(function () { return study([1, 2, 3, 4, 5, 6, 7]); }).then(function () {
    all = store.log();
    assert.strictEqual(all.length, 35);
    same({});
    return connect();
  }).then(function (page) {
    assert.ok(/^Connected/.test(page.settings[0].note.text), page.settings[0].note.text);
    assert.deepStrictEqual(there.log.map(function (l) { return [String(l[0]), l[2]]; }), all.map(function (g) { return [g.card, g.at]; }));
    assert.strictEqual(store.log().length, 0);
    return connect();
  }).then(function () { assert.strictEqual(there.log.length, 35); });
});
test('cut off halfway, it goes on from there', function () {
  begin();
  return add(bytes('new.apkg')).then(function () { return study([1, 2, 3, 4, 5, 6, 7]); }).then(function () {
    same({});
    var post = there.post, n = 0;
    there.post = function (b) { // the first lot arrives, and its answer is lost
      if (b.action === 'gradeCards' && b.params.grades.length && n++ === 0) { post(b); return Promise.reject(new Error('cut')); }
      return post(b);
    };
    return connect();
  }).then(function (page) {
    assert.deepStrictEqual([page.settings[0].note.text, store.log().length], ['No answer from mac.local', 35]);
    return connect();
  }).then(function () { assert.deepStrictEqual([there.log.length, store.log().length], [35, 0]); });
});
test('without our add-on, or without those cards in Anki, it stays and says so', function () {
  begin();
  return add(bytes('new.apkg')).then(function () { return study([1]); }).then(function () {
    same({ addon: false });
    return connect();
  }).then(function (page) {
    assert.ok(/\. 5 reviews from when you studied on this phone are waiting/.test(page.text), page.text);
    assert.deepStrictEqual([there.graded.length, store.log().length], [0, 5]);
    same({ empty: true });
    return connect();
  }).then(function (page) {
    assert.ok(/5 reviews from this phone are of cards Anki doesn't have/.test(page.text), page.text);
    assert.strictEqual(store.log().length, 5);
    same({});
    return connect();
  }).then(function () { assert.deepStrictEqual([there.log.length, store.log().length], [5, 0]); });
});
test('a file that isn\'t a deck, is damaged or is too big says so, and what was there stays', function () {
  var good = bytes('new.apkg'), n;
  begin();
  function says(file, what, size) { return add(file, size).then(function (b) { assert.ok(b.note.warn && what.test(b.note.text), b.note.text); assert.strictEqual(store.deck().count, 67); }); }
  return add(good).then(function () { return says(new Uint8Array(500), /isn't a deck/); }).then(function () { return says(good.slice(0, 9000), /isn't a deck/); })
    .then(function () { return says(good, /84 MB, too big.*without media/, 84e6); }).then(function () {
      return each([1, 2, 3, 4, 5, 6, 7, 8], function (k) { // scrambled inside: it may still be read, but never hangs or loses the rest
        var bad = good.slice();
        for (n = 0; n < 40; n++) bad[200 + (k * 7919 + n * 104729) % (bad.length - 1000)] ^= 85;
        return add(bad).then(function (b) { assert.ok(b.note.text); });
      });
    });
});
test('a big deck fits, and one that\'s too big is refused', function () {
  function deck(n) {
    var list = [];
    for (var i = 0; i < n; i++) list.push({ id: 1798345211000 + i, note: 1798345000000 + i, deck: 0, type: i % 2 * 2, due: schedule.day(Date.now() / 1000) - i % 50, left: 0, s: 31.4159, d: 5.123, last: 1798000000,
      reps: 9, lapses: 1, ivl: 31, off: 0, front: 'Che cosa vuol dire ' + i + '?', back: 'It means a few words, as they do' });
    return { decks: [{ name: 'Grande', preset: schedule.PRESET }], cards: list, days: {}, skipped: 0 };
  }
  begin();
  phone.add(deck(15000));
  var at = clock(), all = phone.read([], Date.now() / 1000, 30);
  phone.grade({ card: all.cards[0].id, reviews: 9, rating: 'good', at: Date.now() });
  assert.deepStrictEqual([all.total, all.cards.length, all.decks[0].due], [15000, 30, 200]);
  assert.ok(clock() - at < 1500);
  assert.throws(function () { phone.add(deck(40000)); }, /40000 cards, more than the phone can keep/);
  assert.strictEqual(store.deck().count, 15000);
});

tests.reduce(function (before, t) {
  return before.then(function () { return t[1](); }).then(function () { log('ok ' + t[0]); }, function (e) { console.log = log; failed++; log('not ok ' + t[0] + '\n  ' + (e.stack || e)); });
}, Promise.resolve()).then(function () { process.exitCode = failed ? 1 : 0; });
