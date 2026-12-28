// node tests/life.test.js — what's alive on Sectional's chart: the sun's day, ferry routes, places on the water, and the airports' weather.
var assert = require('assert');
var daylight = require('../core/js/daylight'), paths = require('../core/js/paths'), chart = require('../core/js/chart'), sky = require('../faces/sectional/src/pkjs/sky');
var failed = 0;
function test(name, fn) { try { fn(); console.log('ok ' + name); } catch (e) { failed++; process.exitCode = 1; console.log('not ok ' + name + '\n  ' + e.stack.split('\n').slice(0, 4).join('\n  ')); } }
function at(iso) { return Date.parse(iso) / 1000; }

test('sunrise and sunset are within two minutes of Open-Meteo\'s, all over', function () {
  [[47.6, -122.3, 'R', '2026-12-28T15:56Z'], [40, -100, 'S', '2026-12-28T23:22Z'], [-33.9, 151.2, 'S', '2026-12-28T09:08Z'],
    [0, 0, 'R', '2026-12-28T05:57Z'], [64.1, -21.9, 'S', '2026-12-28T15:36Z']].forEach(function (c) {
    var near = daylight.events(c[0], c[1], at('2026-12-28T00:00Z'), 1).filter(function (e) { return e[1] === c[2] && Math.abs(e[0] - at(c[3])) < 120; });
    assert.strictEqual(near.length, 1, c.join());
  });
});
test('the first says how it is now, and they take turns; where the sun doesn\'t rise or set there\'s only that', function () {
  for (var lat = -80; lat <= 80; lat += 10) {
    for (var day = 0; day < 365; day += 9) {
      var now = at('2026-01-01T07:30Z') + day * 86400, e = daylight.events(lat, 20, now, 3), height = daylight.height(lat, 20, now);
      assert.ok(e[0][0] <= now && (e.length < 2 || e[1][0] > now));
      if (Math.abs(height + 0.833) > 0.05) assert.strictEqual(e[0][1], height > -0.833 ? 'R' : 'S', lat + ' ' + day);
      e.forEach(function (x, i) { if (i) assert.notStrictEqual(x[1], e[i - 1][1]); });
    }
  }
  assert.deepStrictEqual(daylight.events(69.6, 18.9, at('2026-12-28T12:00Z'), 3).map(function (e) { return e[1]; }), ['S']);
  assert.deepStrictEqual(daylight.events(69.6, 18.9, at('2026-06-28T00:00Z'), 3).map(function (e) { return e[1]; }), ['R']);
});

var SIDE = 420;
test('a route cut at a tile\'s edge is one again, whichever way its parts go', function () {
  [[[[0.1, 0.5], [0.4, 0.5]], [[0.4, 0.5], [0.8, 0.4]]], [[[0.4, 0.5], [0.1, 0.5]], [[0.4, 0.5], [0.8, 0.4]]], [[[0.4, 0.5], [0.1, 0.5]], [[0.8, 0.4], [0.4, 0.5]]]]
    .forEach(function (parts) {
      var r = paths.routes(parts, SIDE);
      assert.strictEqual(r.length, 1);
      assert.strictEqual(r[0].length, 3);
      assert.strictEqual(Math.abs(r[0][0][0] - r[0][2][0]).toFixed(2), '0.70');
    });
});
test('only what\'s on the chart, long enough, and once', function () {
  assert.deepStrictEqual(paths.routes([[[-0.2, 0.5], [0.1, 0.5], [0.3, 0.5], [1.2, 0.5]]], SIDE), [[[0.1, 0.5], [0.3, 0.5]]]);
  assert.deepStrictEqual(paths.routes([[[0.5, 0.5], [0.52, 0.5]]], SIDE), []);
  assert.strictEqual(paths.routes([[[0.1, 0.1], [0.5, 0.1]], [[0.5, 0.11], [0.3, 0.13], [0.1, 0.11]]], SIDE).length, 1, 'there and back');
  assert.deepStrictEqual(paths.routes([], SIDE), []);
});
test('the longest few, each of a few points and still where it was', function () {
  var many = [], curve = [];
  for (var i = 0; i < 12; i++) many.push([[0.1, 0.05 + i * 0.07], [0.2 + i * 0.05, 0.05 + i * 0.07]]);
  assert.deepStrictEqual(paths.routes(many, SIDE).map(function (r) { return r[1][0].toFixed(2); }), ['0.75', '0.70', '0.65', '0.60', '0.55', '0.50']);
  for (var a = 0; a <= 60; a++) curve.push([0.5 - 0.3 * Math.cos(a / 60 * Math.PI), 0.5 - 0.3 * Math.sin(a / 60 * Math.PI)]);
  var r = paths.routes([curve], SIDE)[0];
  assert.ok(r.length <= 9 && Math.abs(paths.length(r, SIDE) - paths.length(curve, SIDE)) < 12, r.length);
});
test('places on the water have water all round, and none crowd', function () {
  var n = 140, water = new Float32Array(n * n);
  for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) if (x > 70 && (x < 100 || y > 60)) water[y * n + x] = 1;
  var p = paths.places(water, n, SIDE);
  assert.ok(p.length > 10 && p.length <= 40, p.length);
  p.forEach(function (a, i) {
    for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) assert.strictEqual(water[(Math.floor(a[1] * n) + dy) * n + Math.floor(a[0] * n) + dx], 1);
    p.slice(i + 1).forEach(function (b) { assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) * SIDE >= 30); });
  });
  assert.deepStrictEqual(paths.places(new Float32Array(n * n), n, SIDE), []);
});
test('the chart\'s airports are in the order of its bytes, with their beacons, and whole shapes', function () {
  var ports = [{ id: 'KAAA', at: [0.5, 0.5], tower: true, beacon: true, heading: 190 }, { id: 'KBBB', at: [0.2, 0.2], tower: false, beacon: true, heading: null }];
  var bytes = chart.encode(1, [], ports, [], [[[0, 0], [1, 1]]], [[0.5, 0.25]]).slice(4), seen = [];
  for (var i = 0; i < bytes.length;) { var len = bytes[i + 1] * 256 + bytes[i + 2]; seen.push([bytes[i]].concat(bytes.slice(i + 3, i + 3 + len * 2))); i += 3 + len * 2; }
  assert.deepStrictEqual(seen, [[6, 128, 128, 10, 3], [6, 51, 51, 255, 2], [8, 0, 0, 255, 255], [9, 128, 64]]);
});

function report(id, age, category, dir, speed) { return { icaoId: id, obsTime: NOW - age * 60, fltCat: category, wdir: dir, wspd: speed, wgst: null, clouds: [], visib: 10 }; }
var NOW = at('2026-12-28T20:00Z'), asked = 0;
function weather(ports, list, now) {
  var out;
  sky.weather(function (url, binary, then) { asked++; then(list && JSON.stringify(list)); }, ports, now || NOW, function (s) { out = s; });
  return out;
}
test('each airport\'s category and how old it is, and the wind nearest the middle', function () {
  var ports = [['KAAA', 0.1, 0.1], ['KBBB', 0.5, 0.6], ['KCCC', 0.5, 0.5], ['KDDD', 0.9, 0.9], ['KEEE', 0.4, 0.4]];
  assert.strictEqual(weather(ports, [report('KAAA', 4, 'VFR', 10, 5), report('KBBB', 52, 'MVFR', 80, 9), report('KCCC', 80, 'IFR', 270, 20), report('KEEE', 20, 'LIFR', 'VRB', 3)]),
    '08009a\tV0Ma----L4');
  asked = 0;
  assert.strictEqual(weather(ports, null, NOW + 300), '08009b\tV1Mb----L5', 'nobody\'s asked again so soon');
  assert.strictEqual(asked, 0);
  assert.strictEqual(weather(ports, null, NOW + 600), '08009c\tV2Mc----L6', 'with no answer they go on getting older');
  assert.strictEqual(asked, 1);
  assert.strictEqual(weather(ports, null, NOW + 1800), '010056\tV6------La');
  assert.strictEqual(weather(ports, null, NOW + 6000), '\t----------');
});
test('no ripples in a calm, nor where nothing\'s known', function () {
  assert.strictEqual(weather([['KFFF', 0.5, 0.5]], [report('KFFF', 0, 'VFR', 0, 0)]), '\tV0');
  assert.strictEqual(weather([['KGGG', 0.5, 0.5]], [report('KGGG', 0, 'VFR', 360, 104)]), '000990\tV0');
  assert.strictEqual(weather([], null), '\t');
});
