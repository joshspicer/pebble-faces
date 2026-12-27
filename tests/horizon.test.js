// node tests/horizon.test.js — Sky's weather by the hour, and the kind each event has for Next stop and Calipers.
var assert = require('assert');
var kinds = require('../faces/horizon/src/pkjs/kinds');
var moon = require('../faces/horizon/src/pkjs/moon');
var skies = require('../faces/horizon/src/pkjs/skies');
var topics = require('../core/js/topics');
var failed = 0;
function test(name, fn) { try { fn(); console.log('ok ' + name); } catch (e) { failed++; console.log('not ok ' + name + '\n  ' + e.message); } }

var HOUR = 3600, NOW = 1798300800 + 1234;
function forecast(codes, latitude) {
  return { latitude: latitude === undefined ? 39.75 : latitude, longitude: -104.9, hourly: { time: codes.map(function (c, i) { return 1798300800 - 2 * HOUR + i * HOUR; }), weather_code: codes } };
}

test('the hours start at this one', function () {
  assert.strictEqual(skies.data(forecast([95, 95, 0, 1, 2, 3, 45, 61, 71, 95]), NOW).split('\t').slice(0, 3).join('\t'), 'sky1798300800\t0\t12345678');
});
test('every code Open-Meteo documents has its weather', function () {
  var codes = [0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99];
  assert.strictEqual(skies.data(forecast([0, 0].concat(codes)), NOW).split('\t')[2], '1234556666666666777766677888');
  assert.strictEqual(skies.data(forecast([0, 0, 4, null]), NOW).split('\t')[2], '00');
});
test('south of the equator says so, and no forecast sends nothing', function () {
  assert.strictEqual(skies.data(forecast([0, 0, 0], -33.9), NOW).split('\t')[1], '1');
  assert.strictEqual(skies.data(null, NOW), undefined);
  assert.strictEqual(skies.data({ hourly: { time: [], weather_code: [] } }, NOW), undefined);
});
test('two days at most, with a moon for each hour', function () {
  var long = []; for (var i = 0; i < 200; i++) long.push(3);
  var d = skies.data(forecast(long), NOW).split('\t');
  assert.deepStrictEqual([d[2].length, d[3].length], [48, 48]);
  assert(/^[0-9a-z]+$/.test(d[3]) && /0/.test(d[3]) && /[1-9a-z]/.test(d[3]));
});

test('the moon is where Meeus has it (Astronomical Algorithms, example 47.a)', function () {
  var p = moon.place(Date.parse('1992-04-12T00:00:00Z') / 1000);
  assert(Math.abs(p.ra - 134.688) < 0.4 && Math.abs(p.dec - 13.768) < 0.4, JSON.stringify(p));
});

test('events to come have their kind, a vague one none', function () {
  assert.strictEqual(kinds.data([[NOW - 60, 'Flight lesson', NOW], [NOW + 60, 'Flight lesson', NOW + 90], [NOW + 90, 'Thing', NOW + 99], [NOW + 120, 'Cena con Sam', NOW + 200]], NOW),
    'kinds\t' + (NOW + 60) + ':1\t' + (NOW + 120) + ':2');
  assert.strictEqual(kinds.data([], NOW), 'kinds');
  assert.strictEqual(kinds.kind('Plane geometry'), 0);
});
test('every kind is of topics there are, each in one', function () {
  var all = Object.keys(kinds.KINDS).reduce(function (out, k) { return out.concat(kinds.KINDS[k]); }, []);
  all.forEach(function (t, i) { assert(topics.TOPICS[t], t); assert.strictEqual(all.indexOf(t), i, t); });
});

process.exit(failed ? 1 : 0);
