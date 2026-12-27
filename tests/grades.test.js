// node tests/grades.test.js — what can go wrong with a grade on its way from the watch: a read under way, a time that isn't one, a call that
// fails; and taking the last one back.
var assert = require('assert'), path = require('path');
var stand = require('./anki'), rig = require('./plugin'), test = rig.test, read = rig.read, grade = rig.grade, named = rig.named, P = '../plugins/anki/src/plugin/';
var phone = require(P + 'phone'), schedule = require(P + 'schedule'), store = require(P + 'store'), there;
function begin(options) {
  there = rig.there = stand(options);
  rig.empty();
  rig.kept.settings = JSON.stringify({ from: 'anki', address: 'mac.local' });
}
function secs() { return Math.floor(Date.now() / 1000); }
function old() { var all = JSON.parse(rig.kept.kept); all.at -= 3600; rig.kept.kept = JSON.stringify(all); }
// All of it read again, a moment later.
function reread() { return new Promise(function (go) { setTimeout(go, 5).ref(); }).then(function () { if (rig.kept.kept) old(); return read('card'); }); }
function ids(l) { return l.map(function (c) { return c.id; }); }
// A deck kept on the phone.
function deck() {
  rig.empty();
  rig.kept.settings = JSON.stringify({ from: 'file' });
  var list = [];
  for (var i = 0; i < 40; i++) list.push({ id: 1000 + i, note: 1000 + i, deck: 0, type: i % 2 * 2, due: i % 2 ? schedule.day(secs()) - 1 : i, left: 0, s: 9, d: 5, last: secs() - 864000, reps: i % 2 * 3, lapses: 0, ivl: 9, off: 0, front: 'f' + i, back: 'b' });
  phone.add({ decks: [{ name: 'A', preset: schedule.PRESET }], cards: list, days: {}, skipped: 0 });
}

[['with our add-on', { addon: true }], ['without it', {}]].forEach(function (how) {
  test('a card graded while Anki is being read doesn\'t come back, ' + how[0], function () {
    var first, post, going, reading;
    begin(how[1]);
    return read('card').then(function (l) {
      first = named(l, 'cavarsela');
      old();
      post = there.post;
      var held = new Promise(function (go) { going = go; });
      there.post = function (b) { // what it says of the cards is from before the grade, and arrives after it
        return post(b).then(function (a) { return b.action === 'cardsInfo' && b.params.cards.length > 1 ? held.then(function () { return a; }) : a; });
      };
      reading = read('card');
      return new Promise(function (go) { setTimeout(go, 20).ref(); });
    }).then(function () { return grade(first, 'good', secs()); }).then(function () { going(); return reading; }).then(function (l) {
      assert.ok(ids(l).indexOf(first.id) < 0, 'not in what was read');
      return read('progress');
    }).then(function (p) {
      assert.strictEqual(p.today, 1);
      return grade(first, 'good', secs() + 1);
    }).then(function () { assert.strictEqual(there.graded.length, 1, 'nor is it graded twice'); });
  });
});
// Holds Anki's next answer to an action until go(): from before it looks, or with what it had found, `after`.
function hold(action, after) {
  var post = there.post, go, held = new Promise(function (f) { go = f; }), at, reached = new Promise(function (f) { at = f; }), used = false;
  there.post = function (b) {
    if (used || b.action !== action || (action === 'cardsInfo' && b.params.cards.length < 2)) return post(b);
    used = true;
    if (after) return post(b).then(function (a) { at(); return held.then(function () { return a; }); });
    at();
    return held.then(function () { return post(b); });
  };
  return { go: function () { go(); }, reached: reached };
}
[['with our add-on', { addon: true }], ['without it', {}]].forEach(function (how) {
  ['good', 'again'].forEach(function (rating) {
    test('Anki takes a grade between finding the cards and sending them, ' + rating + ', ' + how[0], function () {
      var c, h, reading, at = secs();
      begin(how[1]);
      return read('card').then(function (l) { c = named(l, 'cavarsela'); old(); h = hold('cardsInfo'); reading = read('card'); return h.reached; })
        .then(function () { return grade(c, rating, at); }).then(function () { assert.strictEqual(there.graded.length, 1); h.go(); return reading; })
        .then(function () {
          var k = JSON.parse(rig.kept.kept), x = k.cards.filter(function (x) { return x.id === c.id; })[0];
          assert.strictEqual(k.today, 1);
          if (rating === 'good') assert.ok(!x, 'it\'s done');
          else assert.ok(x.reviews === c.reviews + 1 && x.wait >= at + 60, JSON.stringify(x));
        });
    });
  });
  [[0, 1], [1, 0]].forEach(function (order) {
    test('two reads at once, the ' + (order[0] ? 'later' : 'older') + ' one done first, ' + how[0], function () {
      var c, h = [], reading = [];
      begin(how[1]);
      function gone() { assert.ok(JSON.parse(rig.kept.kept).cards.every(function (x) { return x.id !== c.id; }), 'it stays done'); }
      return read('card').then(function (l) {
        c = named(l, 'cavarsela');
        old();
        h[0] = hold('cardsInfo', true);
        reading[0] = read('card');
        return h[0].reached;
      }).then(function () { return grade(c, 'good', secs()); }).then(function () { return new Promise(function (go) { setTimeout(go, 5).ref(); }); }).then(function () {
        old();
        h[1] = hold('cardsInfo', true);
        reading[1] = read('card');
        return h[1].reached;
      }).then(function () { h[order[0]].go(); return reading[order[0]]; }).then(function () { gone(); h[order[1]].go(); return reading[order[1]]; })
        .then(function () { gone(); assert.strictEqual(there.graded.length, 1); });
    });
  });
});
['good', 'again'].forEach(function (rating) {
  [true, false].forEach(function (told) { // whether Anki has heard of the undo when the read is over
    test('a grade given and taken back during a read, ' + rating + (told ? '' : ', with Anki yet to hear') + ': the card is as before both', function () {
      var c, h, reading, at = secs() - 9;
      begin({ addon: true });
      return read('card').then(function (l) { c = named(l, 'cavarsela'); return grade(named(l, 'magari'), 'good', at - 9); }).then(reread).then(function () {
        old();
        var post = there.post, first, second;
        h = { asked: new Promise(function (f) { first = f; }), read: new Promise(function (f) { second = f; }) };
        there.post = function (b) { // the cards are looked up after the grade and before the undo, and arrive after both
          if (b.action !== 'cardsInfo' || b.params.cards.length < 2) return post(b);
          there.post = post;
          first();
          return new Promise(function (f) { h.look = f; }).then(function () { return post(b); }).then(function (a) { second(); return new Promise(function (f) { h.arrive = f; }).then(function () { return a; }); });
        };
        reading = read('card');
        return h.asked;
      }).then(function () { return grade(c, rating, at); }).then(function () { h.look(); return h.read; }).then(function () {
        if (!told) there.close(true);
        return undo(c, at);
      }).then(function (r) { assert.ok(!r.error, r.text); there.close(false); h.arrive(); return reading; }).then(function () {
        var x = JSON.parse(rig.kept.kept).cards.filter(function (x) { return x.id === c.id; })[0];
        if (x) assert.deepStrictEqual([x.reviews, x.wait], [c.reviews, 0]);
        assert.ok(x || rating === 'good');
        rig.kept.missed = '0';
        return grade(x || c, 'hard', at + 5);
      }).then(function () { return grade(c, 'easy', at + 7); }).then(function () { // as the watch had it before
        assert.deepStrictEqual(there.graded.slice(1), [['cavarsela', 2]], 'one review');
      });
    });
  });
});
test('a time that isn\'t one is now, and holds nothing up', function () {
  begin({ addon: true });
  var l;
  return read('card').then(function (all) { l = all; return grade(l[0], 'good', NaN); }).then(function () { return grade(l[1], 'good', 'soon'); })
    .then(function () { return grade(l[2], 'good', secs() * 1000); }).then(function () { return grade(l[3], 'good', 0); }).then(function () { return rig.act('grade', l[4], { rating: 'good', at: secs() - 60, took: 'long' }); })
    .then(function () {
      assert.strictEqual(there.graded.length, 5);
      there.log.forEach(function (g) { assert.ok(Math.abs(g[2] - Date.now()) < 70000, g[2]); });
      deck();
      return read('card');
    }).then(function (all) { return grade(all[0], 'good', NaN); }).then(function () {
      var g = store.log()[0], c = store.cards().filter(function (x) { return String(x.id) === g.card; })[0];
      assert.ok(Math.abs(g.at - Date.now()) < 2000 && c.last && c.due, JSON.stringify(c));
    });
});
test('one Anki can\'t take doesn\'t hold up those after it', function () {
  begin({ addon: true });
  return read('card').then(function (l) {
    rig.kept.grades = JSON.stringify([{ card: l[0].id, reviews: l[0].reviews, rating: 'good', at: null, took: 0 }]);
    return grade(l[1], 'good', secs());
  }).then(function () { assert.deepStrictEqual([there.graded.length, rig.kept.grades], [1, '[]']); });
});
test('a call to the plugin that fails doesn\'t stop the next', function () {
  var said = [], tried = [], hear, main = path.join(__dirname, '../plugins/anki/src/pkjs/index.js'), log = console.log, was = Pebble;
  rig.empty();
  global.Pebble = Object.assign({}, was, { addEventListener: function (n, f) { if (n === 'appmessage') hear = f; }, subscribeToSource: function () {}, sendAppMessage: function (m) { said.push(m); },
    invokeAction: function (a) {
      tried.push(a.args.card);
      if (tried.length === 1) return Promise.reject(new Error('no plugin yet'));
      if (tried.length === 2) throw new Error('nor now');
      return Promise.resolve(a.args.card === '4' ? { ok: false, code: 'INVALID_ARGS' } : { ok: true, text: 'Graded.' });
    } });
  console.log = function () {};
  delete require.cache[require.resolve(main)];
  require(main);
  ['1', '2', '3', '4'].forEach(function (c) { hear({ payload: { CARD: c, REVIEWS: 2, GRADE: 'good', AT: secs(), TOOK: 9 } }); });
  return new Promise(function (go) { setTimeout(go, 30).ref(); }).then(function () {
    console.log = log;
    global.Pebble = was;
    assert.deepStrictEqual(tried, ['1', '2', '3', '4']);
    assert.deepStrictEqual(said.filter(function (m) { return m.CARD; }), [{ CARD: '3', REVIEWS: 2, GRADE: 'good' }, { CARD: '4', REVIEWS: 2, GRADE: 'good' }], 'one it will never take isn\'t kept either');
  });
});

function undo(c, at) { return rig.act('undo', c, { at: at }); }
test('the last grade taken back on the phone: the card, the counts and the log are as before', function () {
  var before, at = secs(), c;
  deck();
  function all() { var d = store.deck(); return JSON.stringify([store.cards(), d.days, store.log()]); }
  before = all();
  return rig.each(['good', 'again', 'easy'], function (rating) {
    at++; // the watch gives no two in the same second
    return read('card').then(function (l) { c = l[0]; return grade(c, rating, at); }).then(function () { assert.notStrictEqual(all(), before); return undo(c, at); })
      .then(function (r) { assert.ok(!r.error); assert.strictEqual(all(), before); return undo(c, at); })
      .then(function (r) { assert.ok(!r.error, 'twice is as once'); assert.strictEqual(all(), before); return read('card'); })
      .then(function (l) { assert.strictEqual(l[0].id, c.id); return read('progress'); })
      .then(function (p) { assert.deepStrictEqual([p.today, p.due], [0, 40]); });
  }).then(function () { return grade(c, 'hard', at + 5); }).then(function () { assert.strictEqual(store.log().length, 1); });
});
test('taken back before Anki has it: Anki never does', function () {
  var c, at = secs();
  begin({ addon: true });
  return read('card').then(function (l) { c = named(l, 'cavarsela'); there.close(true); return grade(c, 'good', at); }).then(function () { return read('card'); })
    .then(function (l) { assert.ok(ids(l).indexOf(c.id) < 0); return undo(c, at); }).then(function (r) { assert.ok(!r.error); return read('card'); })
    .then(function (l) { assert.deepStrictEqual([l[0].id, l[0].reviews], [c.id, c.reviews]); return read('progress'); })
    .then(function (p) { assert.deepStrictEqual([p.today, p.due], [0, 13]); there.close(false); return grade(c, 'easy', at + 3); })
    .then(function () { rig.kept.missed = '0'; old(); return read('card'); }).then(function () { assert.deepStrictEqual(there.graded, [['cavarsela', 4]]); });
});
test('taken back from Anki by our add-on, and graded again', function () {
  var c, at = secs();
  begin({ addon: true });
  return read('card').then(function (l) { c = named(l, 'cavarsela'); return grade(c, 'good', at); }).then(function () { assert.strictEqual(there.graded.length, 1); return undo(c, at); })
    .then(function (r) { assert.ok(!r.error); assert.deepStrictEqual([there.graded, there.log], [[], []]); return read('card'); })
    .then(function (l) { assert.ok(ids(l).indexOf(c.id) >= 0); return grade(c, 'again', at + 3); })
    .then(function () { assert.deepStrictEqual(there.graded, [['cavarsela', 1]]); return undo(c, at); }).then(function (r) {
      assert.ok(!r.error, 'that one is back already');
      assert.deepStrictEqual(there.graded, [['cavarsela', 1]], 'and the new one stands');
    });
});
test('without our add-on, what Anki has can\'t be taken back, and it says so', function () {
  var c, at = secs();
  begin();
  return read('card').then(function (l) { c = named(l, 'cavarsela'); return grade(c, 'good', at); }).then(function () { return undo(c, at); }).then(function (r) {
    assert.strictEqual(r.error, 'TOO_LATE');
    assert.strictEqual(there.graded.length, 1);
    return read('card');
  }).then(function (l) { assert.ok(ids(l).indexOf(c.id) < 0); });
});
test('without our add-on, one still waiting on the phone can be taken back', function () {
  var c, at = secs();
  begin();
  return read('card').then(function (l) { c = named(l, 'cavarsela'); there.close(true); return grade(c, 'good', at); }).then(function () { return undo(c, at); })
    .then(function (r) { assert.ok(!r.error, r.text); assert.strictEqual(rig.kept.grades, '[]'); there.close(false); rig.kept.missed = '0'; old(); return read('card'); })
    .then(function (l) { assert.ok(ids(l).indexOf(c.id) >= 0); assert.strictEqual(there.graded.length, 0); });
});
test('nor is one that\'s on its way refused, until it\'s known whether it got there', function () {
  return rig.each([true, false], function (arrives) {
    var c, at = secs(), post, answer, going;
    begin();
    return read('card').then(function (l) {
      c = named(l, 'cavarsela');
      post = there.post;
      there.post = function (b) { return new Promise(function (done, fail) { answer = arrives ? function () { there.post = post; post(b).then(done); } : fail; }); };
      going = grade(c, 'good', at);
      setTimeout(function () { answer(new Error('gone')); }, 60).ref();
      return new Promise(function (go) { setTimeout(go, 10).ref(); });
    }).then(function () { return undo(c, at); }).then(function (r) { assert.strictEqual(r.error, arrives ? 'TOO_LATE' : undefined); return going; })
      .then(function () { assert.deepStrictEqual([there.graded.length, rig.kept.grades], [arrives ? 1 : 0, '[]']); });
  });
});
test('the watch\'s clock an hour ahead: the grade is now, and taken back all the same', function () {
  return rig.each([deck, function () { begin({ addon: true }); }], function (start) {
    var c, at = secs() + 3600, clock = Date.now;
    start();
    return read('card').then(function (l) { c = l[0]; return grade(c, 'good', at); }).then(function () {
      Date.now = function () { return clock() + 5000; };
      return undo(c, at);
    }).then(function (r) { assert.ok(!r.error, r.text); return read('progress'); }).then(function (p) {
      Date.now = clock;
      assert.strictEqual(p.today, 0);
      assert.deepStrictEqual([there.graded.length, store.log().length], [0, 0]);
    }, function (e) { Date.now = clock; throw e; });
  });
});
test('after its file is added again: it\'s said if the grade stays', function () {
  var c, at = secs(), file = require('fs').readFileSync(path.join(__dirname, 'decks/tree.apkg'));
  rig.empty();
  return rig.add(file).then(function () { return read('card'); }).then(function (l) { c = l[0]; return grade(c, 'good', at); })
    .then(function () { return rig.add(file); }).then(function () { return undo(c, at); }).then(function (r) {
      assert.strictEqual(r.error, 'TOO_LATE');
      assert.strictEqual(store.log().length, 1);
      store.clear();
      store.saveLog([]);
      return rig.add(file);
    }).then(function () { return undo(c, at); }).then(function (r) { assert.ok(!r.error, 'the card is as before it'); });
});
test('a second grade of the same review is refused for a day, whatever the watch still shows', function () {
  return rig.each([{ addon: true }, {}], function (options) {
    var c, d, at = secs(), clock = Date.now;
    begin(options);
    return read('card').then(function (l) { c = named(l, 'cavarsela'); d = named(l, 'magari'); return grade(c, 'good', at); }).then(reread)
      .then(function () { return grade(c, 'easy', at + 4); }).then(function (r) { assert.ok(!r.error, 'the watch needn\'t keep it'); return grade(d, 'good', at + 5); })
      .then(function () { assert.deepStrictEqual(there.graded, [['cavarsela', 3], ['magari', 3]]); assert.strictEqual(rig.kept.grades, '[]'); })
      .then(function () { // undone in Anki itself: it may have another
        var x = there.card(Number(c.id));
        x.reps--;
        x.kind = 'review';
        return reread();
      }).then(function (l) { assert.ok(ids(l).indexOf(c.id) >= 0); return grade(c, 'good', at); })
      .then(function () { assert.strictEqual(there.graded.length, 2, 'not the one it had, sent again'); return grade(c, 'hard', at + 9); })
      .then(function () {
        assert.deepStrictEqual(there.graded[2], ['cavarsela', 2]);
        Date.now = function () { return clock() + 86400000 + 9000; };
        old();
        return read('card');
      }).then(function () { Date.now = clock; assert.strictEqual(rig.kept.told, '[]'); }, function (e) { Date.now = clock; throw e; });
  });
});
test('a grade, its undo and a new grade, all sent again from the start: only the new one is left', function () {
  return rig.each([0, 1, 2, 3], function (heard) { // how many of them the phone had before
    return rig.each(['anki', 'phone', 'away'], function (where) {
      var c, at = secs() - 9, all = [['good', 0], ['undo', 0], ['again', 3]];
      if (where === 'phone') deck(); else begin({ addon: true });
      function send(some) {
        return rig.each(some, function (g) { return (g[0] === 'undo' ? undo(c, at) : grade(c, g[0], at + g[1])).then(function (r) { assert.ok(!r.error, where + ' ' + heard + ' ' + g[0] + ': ' + r.text); }); });
      }
      return read('card').then(function (l) { c = where === 'phone' ? l[0] : named(l, 'cavarsela'); if (where === 'away') there.close(true); return send(all.slice(0, heard)); }).then(reread)
        .then(function () { there.close(false); rig.kept.missed = '0'; return send(all); }).then(function () {
          if (where !== 'phone') assert.deepStrictEqual([there.graded, there.log.length], [[['cavarsela', 1]], 1], where + ' ' + heard);
          else assert.deepStrictEqual(store.log().map(function (g) { return g.rating; }), ['again'], 'phone ' + heard);
        });
    });
  });
});
rig.start();
