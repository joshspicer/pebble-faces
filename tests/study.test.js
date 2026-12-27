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
  assert.ok(/Cards for Anki/.test(study.data({ trouble: 'PLUGIN_UNAVAILABLE' })));
  assert.strictEqual(study.data({ progress: { at: null, problem: 'Say where' }, deck: [] }), '\t\t\tSay where');
  assert.ok(/^1798300000/.test(study.data(Object.assign({ trouble: 'late' }, got([])))), 'what it has stands');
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
process.exitCode = failed ? 1 : 0;
