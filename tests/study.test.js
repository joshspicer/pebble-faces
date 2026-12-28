// node tests/study.test.js — what the Anki face's watch side gets of the studying, and which card it sees first.
var assert = require('assert');
var study = require('../faces/anki/src/pkjs/study');
var failed = 0;
function test(name, fn) { try { fn(); console.log('ok ' + name); } catch (e) { failed++; console.log('not ok ' + name + '\n  ' + e.message); } }

var days = Array.from({ length: 91 }, function (_, i) { return i % 7 === 3 ? 0 : 10 + i % 5 * 8; });
function got(decks) { return { progress: { at: 1798300000, today: 26, days: days, problem: 'No answer from mac.local' }, deck: decks }; }
function card(deck, front) { return { deck: deck, front: front }; }

test('nothing until everything has come; then the time, the day, the days and a line for each deck', function () {
  assert.strictEqual(study.data({}), undefined);
  assert.strictEqual(study.data({ progress: got([]).progress }), undefined);
  var lines = study.data(got([{ name: 'FAA', due: 22 }, { name: 'Italiano', due: 12 }])).split('\n');
  assert.deepStrictEqual(lines.slice(1), ['22\tFAA', '12\tItaliano']);
  var top = lines[0].split('\t');
  assert.deepStrictEqual([top[0], top[1], top[2].length], ['1798300000', '26', 91]);
});
test('no plugin, or no answer ever, says what to do', function () {
  assert.ok(/Add the Card Review plugin/.test(study.data({ trouble: { code: 'PLUGIN_UNAVAILABLE' } })));
  assert.ok(/Allow your cards in/.test(study.data({ trouble: { code: 'PERMISSION_DENIED' } })), 'it\'s there, but not allowed');
  ['PLUGIN_UNAVAILABLE', 'PERMISSION_DENIED', 'TIMEOUT'].forEach(function (c) { assert.ok(Buffer.byteLength(study.help({ code: c }).face) < 60); });
  assert.strictEqual(study.data({ progress: { at: null, problem: 'Say where' }, deck: [] }), '\t\t\tSay where');
  assert.ok(/^1798300000/.test(study.data(Object.assign({ trouble: { code: 'TIMEOUT' } }, got([])))), 'what it has stands');
  assert.ok(/Add the Card Review plugin/.test(study.data(Object.assign({ trouble: { code: 'PLUGIN_UNAVAILABLE' } }, got([])))), 'until the plugin is gone');
});
test('the watch keeps 255 bytes, whatever the decks are called', function () {
  var long = Array.from({ length: 9 }, function (_, i) { return { name: '日本語の漢字とことばを毎日べんきょうする' + i, due: 9999 }; });
  var text = study.data(got(long));
  assert.ok(Buffer.byteLength(text) <= 255, String(Buffer.byteLength(text)));
  assert.strictEqual(study.decks(long).length, 5);
  assert.strictEqual(study.decks(long)[4].due, 5 * 9999);
  assert.strictEqual(text.split('\n').length, 6, 'no deck is lost');
});
test('a day\'s size is by what the wearer usually does', function () {
  assert.strictEqual(study.levels([0, 5, 20, 22, 60]), '01223');
  assert.strictEqual(study.levels([0, 0]), '00');
});
test('cards about what\'s next come first, the rest in Anki\'s order, and none is lost', function () {
  var all = [card('Italiano', 'magari'), card('Pilot', 'Class A starts at'), card('Italiano', 'boh'), card('Biology', 'Mitosis')];
  function first(title) { return study.order(all, title).map(function (c) { return all.indexOf(c); }); }
  assert.deepStrictEqual(first('Italian lesson'), [0, 2, 1, 3]);
  assert.deepStrictEqual(first('Biology exam'), [3, 0, 1, 2]);
  assert.deepStrictEqual(first('Flight lesson'), [1, 0, 2, 3]);
  assert.deepStrictEqual(first('Dinner with Sam'), [0, 1, 2, 3]);
  assert.deepStrictEqual(first(undefined), [0, 1, 2, 3]);
});

// The whole phone side as Pebble runs it. `phone.plugin` is what a source answers now; a timer runs once its time is up.
test('without the plugin the watch and the settings say so, and it\'s found when it comes later', function () {
  var cards = require('../core/js/cards'), kept = {}, sent = [], on = {}, subs = [], timers = [], now = 0, wait = global.setTimeout, plugin, page;
  global.setTimeout = function (f, ms) { timers.push({ f: f, at: now + (ms || 0) }); return timers.length; };
  global.clearTimeout = function (n) { if (timers[n - 1]) timers[n - 1].f = null; };
  global.localStorage = { getItem: function (k) { return k in kept ? kept[k] : null; }, setItem: function (k, v) { kept[k] = String(v); } };
  global.Pebble = { addEventListener: function (n, f) { on[n] = f; }, sendAppMessage: function (m, ok) { sent.push(m); ok(); }, openURL: function (u) { page = decodeURIComponent(u); },
    subscribeToSource: function (r) {
      var sub = { r: r, open: true };
      if (r.category !== 'flashcards') return { unsubscribe: function () {} };
      subs.push(sub);
      if (plugin) plugin(sub); else r.onError({ code: 'PLUGIN_UNAVAILABLE', message: 'No plugin for ' + r.item });
      return { unsubscribe: function () { sub.open = false; } };
    } };
  function pass(ms) {
    for (now += ms; ;) {
      var due = timers.filter(function (t) { return t.f && t.at <= now; })[0], f = due && due.f;
      if (!f) return;
      due.f = null;
      f();
    }
  }
  function live() { return subs.filter(function (s) { return s.open; }); }
  function answer(sub) { sub.r.onData({ instances: cards.instances(sub.r.item, { at: 1798300000, decks: [{ name: 'Italiano', due: 12 }], cards: [], today: 3, days: days, known: 1, total: 2 }) }); }
  function said() { return sent.map(function (m) { return m.DATA; }).filter(function (d) { return d !== undefined; }).pop(); }
  function settings() { on.showConfiguration(); return page; }
  try {
    delete require.cache[require.resolve('../faces/anki/src/pkjs/index')];
    require('../faces/anki/src/pkjs/index');
    on.ready();
    pass(1000);
    assert.strictEqual(said(), undefined, 'it may only be loading');
    pass(5000); pass(1000);
    assert.ok(/Add the Card Review plugin/.test(said()));
    assert.ok(/First add Card Review/.test(settings()));
    var before = sent.length;
    for (var i = 0; i < 10; i++) pass(60000);
    assert.strictEqual(sent.length, before, 'and says it once');
    assert.strictEqual(live().length, 3);

    plugin = function (sub) { sub.r.onError({ code: 'PERMISSION_DENIED', message: 'Card Stack is waiting for approval' }); };
    pass(60000); pass(1000);
    assert.ok(/Allow your cards in/.test(said()));
    assert.ok(/Allow your cards/.test(settings()));
    live().forEach(answer);
    pass(1000);
    assert.ok(/^1798300000/.test(said()), said());
    assert.ok(!/Allow your cards|First add/.test(settings()));
    var asked = subs.length;
    pass(600000);
    assert.deepStrictEqual([subs.length, live().length], [asked, 3], 'found, it isn\'t looked for again');

    // Pebble ends every subscription as the plugin is updated, and as it's removed.
    function end() { live().forEach(function (s) { s.r.onError({ code: 'UNKNOWN', message: 'Card Review was updated or removed; subscribe again' }); }); }
    plugin = answer;
    before = sent.length;
    end(); pass(1000);
    assert.strictEqual(sent.length, before, 'an update shows nowhere');
    pass(5000); pass(1000);
    assert.deepStrictEqual([subs.length, live().length], [asked + 3, 3]);
    assert.ok(/^1798300000/.test(said()));
    plugin = null;
    end(); pass(5000); pass(1000);
    assert.ok(/Add the Card Review plugin/.test(said()));
    assert.ok(/First add Card Review/.test(settings()));
    plugin = answer;
    pass(60000); pass(1000);
    assert.ok(/^1798300000/.test(said()));
    assert.ok(!/First add/.test(settings()));
  } finally { global.setTimeout = wait; }
});
process.exitCode = failed ? 1 : 0;
