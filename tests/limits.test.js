// node tests/limits.test.js — what Solo limits' phone side tells the watch about the hours ahead and the airports near.
var assert = require('assert');
var ahead = require('../faces/limits/src/pkjs/ahead');
var failed = 0;
function test(name, fn) { try { fn(); console.log('ok ' + name); } catch (e) { failed++; console.log('not ok ' + name + '\n  ' + e.message); } }

var NOW = 1798300800, LIMITS = ['15', '7', ''];
function station(faa, wind, gust, cross, age) { return { faa: faa, wind: wind, gust: gust, cross: cross, at: NOW - (age || 10) * 60 }; }
var F = { issued: NOW - 600, start: NOW, wind: [8, 12, null], cross: [4, 9, null], gust: [0, 101, null] };
function lines(place, events) { return ahead.encode(LIMITS, place, events || [], NOW).split('\n'); }

test('the limits, the forecast and the worst nearby, a line each', function () {
  var out = lines({ here: station('AAA', 8, null, 4), near: [station('BBB', 8, 20, 9, 20), station('CCC', 11, null, null)], forecast: F });
  assert.deepStrictEqual(out, ['15\t7\t', [NOW - 600, NOW, 0, 0, '080400120999------'].join('\t'), [NOW - 1200, 11, 'CCC', 9, 'BBB', 12, 'BBB'].join('\t')]);
});
test('only a flight lesson that\'s next moves how far ahead it looks', function () {
  function when(events) { return lines({ here: station('AAA', 8, null, 4), near: [], forecast: F }, events)[1].split('\t').slice(2, 4); }
  assert.deepStrictEqual(when([[NOW - 60, 'Lunch', NOW], [NOW + 3600, 'Flight lesson', NOW + 9000]]), [String(NOW + 3600), String(NOW + 9000)]);
  assert.deepStrictEqual(when([[NOW + 60, 'Lunch', NOW + 90], [NOW + 3600, 'Flight lesson', NOW + 9000]]), ['0', '0']);
});
test('nothing near, no forecast, no report: empty lines, no claims', function () {
  assert.deepStrictEqual(lines({ here: station('AAA', 8, null, 4), near: [], forecast: null }), ['15\t7\t', '', '']);
  assert.deepStrictEqual(lines({ here: null, near: [], forecast: null }), ['15\t7\t', '', '']);
  assert.deepStrictEqual(lines(undefined), ['15\t7\t', '', '']);
});
test('an old report isn\'t the worst of now, and a tie is the nearest\'s', function () {
  var out = lines({ here: station('AAA', 8, null, 4), near: [station('BBB', 8, null, 4), station('CCC', 40, 60, 40, 150)], forecast: null });
  assert.deepStrictEqual(out[2].split('\t').slice(1), ['8', 'AAA', '4', 'AAA', '0', 'AAA']);
});
test('it fits what the watch keeps', function () {
  var hours = []; for (var i = 0; i < 18; i++) hours.push(99);
  var s = station('KABC', 99, 199, 99);
  assert.ok(ahead.encode(['99', '99', '99'], { here: s, near: [s], forecast: { issued: NOW, start: NOW, wind: hours, cross: hours, gust: hours } },
    [[NOW + 60, 'Flight lesson', NOW + 90]], NOW).length < 256);
});
process.exitCode = failed ? 1 : 0;
