// node tests/launches.test.js — which launch T-minus shows, and how much of its date it believes.
var assert = require('assert');
var launches = require('../faces/horizon/src/pkjs/launches');
var failed = 0;
function test(name, fn) { try { fn(); console.log('ok ' + name); } catch (e) { failed++; console.log('not ok ' + name + '\n  ' + e.message); } }

var NOW = Date.parse('2026-12-26T19:00:00Z') / 1000;
function launch(net, precision, status, name, pad, place) {
  return { net: net, net_precision: precision === null ? null : { id: precision }, status: { id: status }, name: name || 'Falcon 9 Block 5 | Starlink Group 15-21',
    pad: { name: pad || 'Space Launch Complex 4E', location: { name: place || 'Vandenberg SFB, CA, USA' } } };
}
function shown(list, now) { return launches.data({ results: list }, NOW - 60, now || NOW).split('\t'); }

test('the next launch, less one that went over an hour ago', function () {
  var old = launch('2026-12-26T11:40:00Z', 1, 3, 'Long March 4B | Yaogan'), next = launch('2026-12-26T20:07:45Z', 0, 1);
  assert.deepStrictEqual(shown([old, next]), [String(NOW - 60), '1798315665', '2', '0', 'Starlink Group 15-21', 'VANDENBERG, SLC 4E', '26 DEC']);
  assert.strictEqual(shown([next, launch('2026-12-26T19:30:00Z', 1, 1, 'A | Sooner')])[4], 'Sooner');
  var flew = shown([launch('2026-12-26T18:48:00Z', 1, 6, 'A | Up now'), next]);
  assert.deepStrictEqual([flew[3], flew[4]], ['3', 'Up now']);
});

test('how exact: to the minute, about an hour, or only a date', function () {
  var at = '2027-06-30T00:00:00Z';
  assert.deepStrictEqual([0, 1, 2, 5, 6, 7, 8, 11, 12, 14, 16, null].map(function (p) { var d = shown([launch(at, p, 2)]); return d[2] + ' ' + d[6]; }).slice(3),
    ['0 30 JUN', '0 30 JUN', '0 JUN 2027', '0 Q1 2027', '0 Q4 2027', '0 H1 2027', '0 2027', '0 2027S', '0 2027']);
  assert.deepStrictEqual([0, 1, 2].map(function (p) { return shown([launch(at, p, 1)])[2]; }), ['2', '2', '1']);
  // A month that has begun still counts: its date is only a placeholder.
  assert.strictEqual(shown([launch('2026-12-01T00:00:00Z', 7, 2, 'SLS | Artemis')])[4], 'Artemis');
});

test('states: go, unconfirmed, hold, flown, failed; one it does not know is unconfirmed', function () {
  assert.deepStrictEqual([1, 2, 8, 5, 6, 3, 9, 7, 4, 99].map(function (s) { return shown([launch('2026-12-26T20:00:00Z', 1, s)])[3]; }),
    ['0', '1', '1', '2', '3', '3', '3', '3', '4', '1']);
});

test('sites, short', function () {
  assert.deepStrictEqual([['Launch Complex 39B', 'Kennedy Space Center, FL, USA'], ['Space Launch Complex 40', 'Cape Canaveral SFS, FL, USA'],
    ['Unknown Pad', 'Rocket Lab Launch Complex 1, Mahia Peninsula, New Zealand'], ['43/4 (43R)', 'Plesetsk Cosmodrome, Russian Federation'],
    ['Yoshinobu Launch Complex LP-2', 'Tanegashima Space Center, Japan']].map(function (p) {
    return launches.site({ pad: { name: p[0], location: { name: p[1] } } });
  }), ['KENNEDY, LC 39B', 'CAPE CANAVERAL, SLC 40', 'ROCKET LAB', 'PLESETSK, 43/4', 'TANEGASHIMA, YOSHINOBU LAUNCH COMPLEX LP-2']);
  assert.strictEqual(launches.site({}), '');
});

test('nothing found: only when it was asked', function () {
  assert.deepStrictEqual(shown([]), [String(NOW - 60)]);
  assert.ok(launches.url('Artemis III').indexOf('&search=Artemis%20III') > 0);
});

process.exit(failed ? 1 : 0);
