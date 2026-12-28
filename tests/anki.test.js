// node tests/anki.test.js — the Card Review plugin against a stand-in for Anki (anki.js): what it reads, and that a grade gets
// there once, late if need be, and never to a card that's changed.
var assert = require('assert');
var stand = require('./anki'), cards = require('../core/js/cards'), words = require('../plugins/anki/src/plugin/words');
var connect = require('../plugins/anki/src/plugin/connect'), settings = require('../plugins/anki/src/plugin/settings');
var rig = require('./plugin'), test = rig.test, run = rig.run, read = rig.read, grade = rig.grade, named = rig.named, there;
var declared = require('../plugins/anki/package.json').pebble.plugin;

function later() { var all = JSON.parse(rig.kept.kept); all.at -= 3600; rig.kept.kept = JSON.stringify(all); } // what it has is an hour old
function begin(options, saved) { there = rig.there = stand(options); rig.empty(); rig.kept.settings = JSON.stringify(Object.assign({ from: 'anki' }, saved || { address: 'mac.local' })); }

test('a card\'s words, without its HTML', function () {
  assert.deepStrictEqual(words.sides('<style>.card {}</style>cavarsela', '<style>.card {}</style>cavarsela\n\n<hr id=answer>\n\nto get by<br><i>Me la cavo.</i>'), { front: 'cavarsela', back: 'to get by\nMe la cavo.' });
  assert.deepStrictEqual(words.sides('It is <span class="cloze" data-cloze="a" data-ordinal="1">[...]</span> or <span class="cloze-inactive">b</span>',
    'It is <span class="cloze" data-ordinal="1">a</span> or <span class="cloze-inactive" data-ordinal="2">b</span><br>\nmore'), { front: 'It is [...] or b', back: 'a' });
  assert.strictEqual(words.plain('<div>perch&#233; &amp; &#x201C;no&#x201D;</div><div>&nbsp;s&igrave;</div>[sound:x.mp3]'), 'perché & “no”\nsì');
  assert.strictEqual(words.plain('2<sup>10</sup> H<sub>2</sub>O'), '2^10 H2O');
  assert.strictEqual(words.sides('<img src="a.png">', '<img src="a.png"><hr id=answer>word'), null);
  var long = words.sides(new Array(60).join('word '), 'a<hr id="answer">b').front;
  assert.ok(long.length <= 160 && /word…$/.test(long), long);
});
test('what\'s due in each deck, and the cards: one of a note, none without words, the decks in turn', function () {
  begin();
  return read('deck').then(function (decks) {
    assert.deepStrictEqual(decks.map(function (d) { return [d.name, d.due]; }), [['FAA', 7], ['Italiano', 6]]);
    return read('card');
  }).then(function (list) {
    assert.deepStrictEqual(list.slice(0, 4).map(function (c) { return [c.deck, c.front, c.back]; }), [['FAA', 'Night VFR fuel reserve', '45 minutes'],
      ['Italiano', 'magari', 'maybe, if only'], ['FAA', 'Lost your radio. Squawk what?', '7600'], ['Italiano', 'cavarsela', 'to get by\nMe la cavo.']], 'its own before those of the deck in it');
    assert.strictEqual(list.filter(function (c) { return /^Fogs/.test(c.front); }).length, 1);
    assert.strictEqual(list.length, 11);
    return read('progress');
  }).then(function (p) {
    assert.deepStrictEqual([p.due, p.today, p.known, p.total, p.days.length], [13, 0, 7, 15, 91]);
    assert.strictEqual(rig.asked[0], 'http://mac.local:8765');
  });
});
test('only the decks picked; none of them there any more is all of them', function () {
  begin({}, { address: '10.0.0.2:9000', chosen: ['Italiano'] });
  rig.kept.decks = '["FAA","Italiano"]';
  return read('deck').then(function (d) { assert.deepStrictEqual(d.map(function (x) { return x.name; }), ['Italiano']); assert.strictEqual(rig.asked[0], 'http://10.0.0.2:9000'); });
});
test('a grade reaches Anki, and the card is gone', function () {
  var first;
  begin();
  return read('card').then(function (l) { first = named(l, 'cavarsela'); return grade(first, 'good'); }).then(function (r) {
    assert.deepStrictEqual([r.text, there.graded], ['Graded.', [['cavarsela', 3]]]);
    return read('card');
  }).then(function (l) {
    assert.ok(l.every(function (c) { return c.id !== first.id; }));
    return read('progress');
  }).then(function (p) { assert.deepStrictEqual([p.today, p.due], [1, 12]); });
});
test('out of reach, it\'s kept, and counted; back in reach it goes, once', function () {
  var first;
  begin();
  return read('card').then(function (l) { first = named(l, 'cavarsela'); there.close(true); return grade(first, 'again'); }).then(function (r) {
    assert.ok(/^Saved/.test(r.text));
    rig.asked = [];
    return grade(first, 'again');
  }).then(function (r) {
    assert.deepStrictEqual([/^Saved/.test(r.text), rig.asked], [true, []], 'the next one doesn\'t wait for an answer again');
    later();
    return read('progress'); }).then(function (p) {
    assert.deepStrictEqual([p.today, p.due, there.graded.length, p.problem], [1, 13, 0, 'No answer from mac.local'], 'one that wasn\'t known is still to do');
    there.close(false);
    return read('card');
  }).then(function () {
    assert.deepStrictEqual(there.graded, [['cavarsela', 1]]);
    later();
    return read('card');
  }).then(function (l) {
    assert.strictEqual(there.graded.length, 1);
    assert.deepStrictEqual([l[l.length - 1].id, l[l.length - 1].reviews], [first.id, first.reviews + 1], 'due again in a minute, it comes last');
    there.card(Number(first.id)).due -= 120;
    later();
    return read('card');
  }).then(function (l) {
    assert.ok(l.map(function (c) { return c.id; }).indexOf(first.id) < 3, 'and once the minute is over, it\'s among the first');
  });
});
test('two at once don\'t grade it twice', function () {
  begin();
  return read('card').then(function (l) {
    there.close(true);
    return grade(l[0], 'good').then(function () { there.close(false); later(); return Promise.all([read('deck'), read('card'), grade(l[1], 'good')]); });
  }).then(function () { later(); return read('card'); }).then(function () { assert.strictEqual(there.graded.length, 2); });
});
test('a card reviewed on the computer meanwhile keeps that grade', function () {
  begin();
  return read('card').then(function (l) {
    there.card(Number(l[0].id)).reps++;
    return grade(l[0], 'good');
  }).then(function () { assert.deepStrictEqual([there.graded, rig.kept.grades], [[], '[]']); });
});
test('nothing set up, the wrong key, Anki closed: it says which', function () {
  begin({ key: 'right' }, {});
  return read('progress').then(function (p) {
    assert.deepStrictEqual([/settings/.test(p.problem), p.due, p.at], [true, null, null]);
    return read('card');
  }).then(function (l) {
    assert.deepStrictEqual(l, []);
    return run('config', { save: { from: 'anki', address: ' HTTP://Mac.local/ ', key: 'wrong' } });
  }).then(function (now) {
    var s = now.sections[2].settings;
    assert.deepStrictEqual([now.values.address, now.values.key, s[0].note.text, s[1].placeholder], ['mac.local', '', 'Anki wants a different password', 'Saved']);
    return read('progress');
  }).then(function (p) {
    assert.strictEqual(p.problem, 'Anki wants a different password');
    return run('config', { save: { from: 'anki', address: 'mac.local', key: 'right' } });
  }).then(function (now) {
    assert.deepStrictEqual([now.sections[2].settings[0].note.text, now.sections[3].settings[0].options.length], ['Connected: 13 due', 2]);
    assert.ok(JSON.stringify(now).indexOf('right') < 0 && JSON.stringify(rig.kept).indexOf('right') < 0, 'the key only goes in secureStorage');
    there.close(true);
    return run('config', { save: { from: 'anki', address: 'mac.local', key: '' } });
  }).then(function (now) { assert.strictEqual(now.sections[2].settings[0].note.text, 'No answer from mac.local'); });
});
test('what the watch\'s fonts don\'t have is said with what they do', function () {
  function front(s) { return (words.sides(s, s + '<hr id=answer>x') || {}).front; }
  assert.strictEqual(front('ciao 😀 bella 👩\u200d🚀!'), 'ciao bella !');
  assert.strictEqual(front('😀 ❤️‍🔥'), undefined, 'one with nothing else is as one with only a picture');
  assert.strictEqual(front('e\u0300 cosi\u0300, a\u200bb, H₂O, 2&times;3×4, 5′ ⇒ α, μ, ν &amp; ✓'), 'è così, ab, H2O, 2x3x4, 5\' -> alpha, µ, nu & yes');
  assert.strictEqual(front('το νερό, вода, 水, ★ 7♠ →'), 'το νερό, вода, 水, ★ 7 spade ->', 'words stay');
});
test('a side with more than the watch keeps ends in …, at a word, whatever its letters', function () {
  function sent(s) { return Buffer.from(cards.encode([{ id: '1', reviews: 0, deck: '', front: s, back: 'b' }], []).bytes.slice(4)).toString().split('\t')[3]; }
  function times(s, n) { return new Array(n + 1).join(s); }
  assert.strictEqual(sent(times('a', 199)), times('a', 199));
  assert.strictEqual(sent(times('word ', 41)), times('word ', 39).trim() + '…');
  [times('гроза ', 26), times('雷', 160), times('è', 160), times('🍕', 80), 'x' + times('🍕', 80), 'a ' + times('雷', 160), times('два\n', 40)].forEach(function (s) {
    var got = sent(s), whole = got.replace(/\r/g, '\n').slice(0, -1);
    assert.ok(Buffer.byteLength(got) <= 199 && Buffer.byteLength(got) > 180 && /…$/.test(got) && s.indexOf(whole) === 0 && !/�/.test(got), got);
    if (/^[^ ]{2,}[ \n]/.test(s)) assert.ok(/[ \n]/.test(s[whole.length]), 'a whole word');
  });
});
test('any sign a card has as &name; or by its number, and none that stops the deck', function () {
  assert.strictEqual(words.plain('caff&eacute; l&rsquo;&Egrave;, &uuml;ber, 5&nbsp;&euro; &ndash; &frac12; &bull; &amp;eacute; &nope; &#233;&#xE9;'), 'caffé l’È, über, 5 € – ½ • &eacute; &nope; éé');
  assert.strictEqual(words.plain('a&#99999999;b&#x110000;c&#0;d&#xD800;e&#99999999999999999999;'), 'abcde');
  assert.strictEqual(words.plain('&alpha; &rarr; &ne; &NBSP;x'), 'alpha -> ≠ x');
});
test('an Anki anyone on the network can use is said to be one', function () {
  function note(options, key) { begin(options); return run('config', { save: { from: 'anki', address: 'mac.local', key: key || '' } }).then(function (now) { return now.sections[2].settings[0].note; }); }
  return note({}).then(function (n) {
    assert.ok(n.warn && /^Connected: 13 due\. .*without a password/.test(n.text), n.text);
    return note({}, 'made up');
  }).then(function (n) { assert.ok(n.warn, 'one Anki doesn\'t ask for is none'); return note({ key: 'k' }, 'k'); })
    .then(function (n) { assert.deepStrictEqual([n.text, !!n.warn], ['Connected: 13 due', false]); });
});
test('it says no to what it doesn\'t know', function () {
  begin();
  return run('action', { action: 'delete', args: {} }).then(function (r) {
    assert.strictEqual(r.error, 'INVALID_REQUEST');
    return run('action', { action: 'grade', args: { card: '1 or deck:x', reviews: 1, rating: 'good' } });
  }).then(function (r) {
    assert.strictEqual(r.error, 'INVALID_ARGS');
    assert.deepStrictEqual(['mac.local', 'a b', '192.168.1.2:8765', 'http://x.lan/', 'x/y?z'].map(settings.address), ['mac.local', '', '192.168.1.2:8765', 'x.lan', '']);
  });
});
test('days of reviews end today, by Anki\'s day', function () {
  var at = new Date(2026, 11, 26, 2).getTime() / 1000, days = connect.daily([['2026-12-26', 9], ['2026-12-25', 5], ['2026-12-20', 1]], at);
  assert.deepStrictEqual([days.length, days[90], days[85]], [91, 5, 1]);
});
test('it says it offers what it does', function () {
  declared.sources.forEach(function (s) {
    var names = cards.SHAPES[s.items[0]].map(function (d) { return d[0]; }).concat(s.items[0] === 'progress' ? 'daily_reviews' : []);
    assert.deepStrictEqual(Object.keys(s.properties).sort(), names.sort());
  });
});

rig.start();
