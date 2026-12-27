// node tests/tree.test.js — decks within decks, and what a new file takes the place of: decks/tree.apkg and branch.apkg are Anki's own, and
// tree.json is what it gives of them in a day.
var assert = require('assert'), fs = require('fs'), path = require('path');
var stand = require('./anki'), rig = require('./plugin'), test = rig.test, P = '../plugins/anki/src/plugin/';
var phone = require(P + 'phone'), schedule = require(P + 'schedule'), store = require(P + 'store'), clock = Date.now;
var given = JSON.parse(fs.readFileSync(path.join(__dirname, 'decks/tree.json')));
function bytes(name) { return new Uint8Array(fs.readFileSync(path.join(__dirname, 'decks', name + '.apkg'))); }
function now() { return Date.now() / 1000; }
function fronts(l) { return l.map(function (c) { return c.front; }); }
function many(deck) { var d = store.deck(); return store.cards().filter(function (c) { return d.decks[c.deck].name === deck; }).length; }
// A file with some cards in each of some decks, as [name, how many, the first one's id].
function file(decks) {
  var out = { decks: [], cards: [], days: {}, skipped: 0 };
  decks.forEach(function (d, k) {
    out.decks.push({ name: d[0], preset: schedule.PRESET });
    for (var i = 0; i < d[1]; i++) out.cards.push({ id: d[2] + i, note: d[2] + i, deck: k, type: 0, due: i, left: 0, s: 0, d: 0, last: 0, reps: 0, lapses: 0, ivl: 0, off: 0, front: d[0] + ' ' + i, back: 'b' });
  });
  return out;
}

test('a day\'s new cards are those Anki gives, in its order: by deck, within the limits of the empty deck above them', function () {
  rig.empty();
  return rig.add(bytes('tree')).then(function (b) {
    assert.strictEqual(b.note.text, '120 cards added');
    var all = phone.read([], now(), 200);
    assert.deepStrictEqual([fronts(all.cards), all.decks], [given, [{ name: 'Big', due: 20 }]]);
    all.cards.slice(0, 3).forEach(function (c) { phone.grade({ card: c.id, reviews: 0, rating: 'easy', at: Date.now() }); });
    assert.deepStrictEqual(fronts(phone.read([], now(), 200).cards), given.slice(3), 'those done count for the deck above, too');
  });
});
test('a deck from within another takes the place of only itself', function () {
  var c;
  rig.empty();
  return rig.add(bytes('tree')).then(function () {
    c = phone.read([], now(), 200).cards[0];
    phone.grade({ card: c.id, reviews: 0, rating: 'easy', at: Date.now() });
    return rig.add(bytes('branch'));
  }).then(function (b) {
    assert.strictEqual(b.note.text, '60 cards added');
    assert.deepStrictEqual(['Big::One', 'Big::Two', 'Big::Two::Deep', 'Big::Shut'].map(many), [30, 30, 30, 30]);
    assert.strictEqual(store.cards().filter(function (x) { return String(x.id) === c.id; })[0].reps, 1);
    assert.strictEqual(phone.read([], now(), 200).cards.length, 19);
  });
});
test('what a file no longer has goes, and it says so', function () {
  rig.empty();
  phone.add(file([['It', 0, 0], ['It::A', 4, 100], ['It::B', 5, 200], ['Other', 2, 300], ['Default', 1, 400]]));
  assert.deepStrictEqual(phone.add(file([['It', 0, 0], ['It::A', 3, 100], ['It::C', 1, 500], ['Default', 0, 0]])), [['It::A', 1], ['It::B', 5]]);
  assert.deepStrictEqual(['It::A', 'It::B', 'It::C', 'Other', 'Default'].map(many), [3, 0, 1, 2, 1]);
  assert.deepStrictEqual(phone.add(file([['It', 0, 0], ['It::A', 3, 100]])), [], 'that may be only It::A');
  assert.deepStrictEqual(phone.add(file([['Other::New', 1, 700], ['Other', 0, 0]])), []);
  assert.strictEqual(many('Other'), 2);
  rig.empty();
  phone.add(file([['Big::Two', 0, 0], ['Big::Two::Gone', 2, 900], ['Big::One', 1, 950]]));
  return rig.add(bytes('branch')).then(function (b) { assert.strictEqual(b.note.text, '60 cards added. 2 cards that aren\'t in the file removed from Big::Two::Gone'); });
});
test('a phone with no room for a new deck keeps the old one', function () {
  rig.empty();
  phone.add(file([['A', 300, 1000]]));
  phone.grade({ card: '1000', reviews: 0, rating: 'easy', at: Date.now() });
  var before = JSON.stringify(rig.kept);
  rig.room = before.length + 5000;
  return rig.add(bytes('tree')).then(function (b) { // its note is kept too
    assert.ok(b.note.warn && /no room/.test(b.note.text), b.note.text);
    ['deck', 'cards0', 'cards1', 'words0', 'words1', 'log0'].forEach(function (k) { assert.strictEqual(rig.kept[k], JSON.parse(before)[k], k); });
    assert.deepStrictEqual([many('A'), 'cards2' in rig.kept], [300, false]);
  });
});

// Anki on a computer, with a deck like that one.
function anki(options) {
  var cards = [];
  for (var i = 0; i < 30; i++) ['One', 'Two', 'Two::Deep', 'Shut'].forEach(function (d) { cards.push(['Big::' + d, d + ' ' + i, 'back', 'new', 0, d === 'One' && i > 26 ? i - 27 : 4 * i + 1]); });
  rig.empty();
  rig.kept.settings = JSON.stringify({ from: 'anki', address: 'mac.local' });
  rig.there = stand(Object.assign({ cards: cards, limits: { Big: 20, 'Big::One': 8, 'Big::Shut': 0 } }, options));
}
[['with our add-on', { addon: true }], ['without it', {}], ['when it can\'t say', { addon: true, redo: true }]].forEach(function (how) {
  test('Anki\'s own limits and order, ' + how[0], function () {
    anki(how[1]);
    return rig.read('card').then(function (l) {
      assert.deepStrictEqual(fronts(l), given);
      return rig.read('deck');
    }).then(function (d) { assert.deepStrictEqual(d.map(function (x) { return x.due; }), [20]); });
  });
});
rig.start();
