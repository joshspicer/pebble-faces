// node tests/scenes.test.js — what Il gatto's watch side reads: every place has its line in both languages, short enough for it.
var assert = require('assert'), fs = require('fs'), path = require('path');
var face = path.join(__dirname, '../faces/gatto');
var bin = fs.readFileSync(path.join(face, 'resources/PLACES.bin'));
var failed = 0;
function test(name, fn) { try { fn(); console.log('ok ' + name); } catch (e) { failed++; console.log('not ok ' + name + '\n  ' + e.message); } }

var lines = Array.from({ length: bin.readUInt16LE(0) }, function (_, i) {
  return bin.subarray(bin.readUInt16LE(2 + 2 * i) + 6, bin.readUInt16LE(4 + 2 * i)).toString().split('\0').slice(0, -1);
});
test('a line is where and what, in Italian and in English, within SceneWords (scene.h)', function () {
  assert.ok(lines.length > 100);
  lines.forEach(function (l) {
    assert.strictEqual(l.length, 4, l.join('|'));
    l.forEach(function (w, i) { assert.ok(w && Buffer.byteLength(w) <= (i % 2 ? 27 : 15), l.join('|')); });
  });
});
test('what\'s packed is what\'s written', function () {
  var places = fs.readFileSync(path.join(face, 'props.txt'), 'utf8').split('\n').filter(function (l) { return /^ +at /.test(l); });
  assert.strictEqual(lines.length, places.length);
  places.forEach(function (l, i) {
    var own = l.split(' / ')[1];
    if (own) assert.strictEqual(lines[i].slice(2).join(' '), own.split('#')[0].trim());
  });
});
process.exitCode = failed ? 1 : 0;
