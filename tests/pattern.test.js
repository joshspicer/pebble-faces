// node tests/pattern.test.js — which runway Pattern shows, which way its pattern turns, and whose turn it is each hour.
var assert = require('assert');
var runways = require('../core/js/runways'), airports = require('../core/js/airport'), traffic = require('../core/js/traffic'), deal = require('../core/js/deal');
var turn = require('../faces/pattern/src/pkjs/airfield');
var failed = 0, HOUR = 3600, T = 1798300800;
function test(name, fn) { try { fn(); console.log('ok ' + name); } catch (e) { failed++; console.log('not ok ' + name + '\n  ' + e.message); } }
function random(seed) { return function () { seed = Math.imul(seed ^ seed >>> 15, 0x2c1b3c6d) + 0x6d2b79f5 | 0; return ((seed ^ seed >>> 14) >>> 0) / 4294967296; }; }

// aviationweather.gov's airports, and the pattern each end has by AirNav (airnav.com/airport/KPAE, December 2026).
var AIRPORTS = [
  { icaoId: 'KPAE', magdec: '16E', runways: [['16L/34R', 3004, 180], ['16R/34L', 9010, 179]], right: ['16R', '34R'] },
  { icaoId: 'KBFI', magdec: '15E', runways: [['14L/32R', 3709, 150], ['14R/32L', 10007, 150]], right: ['14R', '32R'] },
  { icaoId: 'KBOI', magdec: '13E', runways: [['10L/28R', 10000, 115], ['10R/28L', 9763, 115]], right: ['10R', '28R'] },
  { icaoId: 'KBOS', magdec: '15W', runways: [['04L/22R', 7864, 20], ['04R/22L', 10006, 20], ['09/27', 7001, 77], ['14/32', 5000, 125], ['15L/33R', 2557, 135], ['15R/33L', 10083, 135]], right: [] },
  { icaoId: 'KRNT', magdec: '17E', runways: [['16/34', 5382, 174]], right: ['34'] },
  { icaoId: 'KSNA', magdec: '12E', runways: [['02L/20R', 5700, 28], ['02R/20L', 2886, 28]], right: ['20R', '02R'] }
].map(function (a) {
  a.runways = a.runways.map(function (r) { return { id: r[0], dimension: r[1] + 'x100', alignment: r[2] }; });
  a.ends = runways.ends(a);
  return a;
});
function pick(airport, direction, short) { return runways.favoured(airport.ends, { direction: direction, speed: 12, gust: null }, short).id; }

test('each end\'s pattern turns the way AirNav says', function () {
  AIRPORTS.forEach(function (a) {
    a.ends.forEach(function (e) { assert.strictEqual(traffic(a.icaoId, e.id), a.right.indexOf(e.id) >= 0 ? 'RIGHT' : 'LEFT', a.icaoId + ' ' + e.id); });
  });
});
test('where it isn\'t known there\'s no guess', function () {
  [['RJTT', '34L'], ['CYVR', '08L'], ['EGLL', '27R'], ['KPAE', ''], ['KPAE', undefined]].forEach(function (a) { assert.strictEqual(traffic(a[0], a[1]), '', a[0]); });
  assert.strictEqual(traffic('KBMT', '14'), ''); // the FAA has right turns for 13: it may be the same one, renumbered
  assert.strictEqual(traffic('KSNA', '2R'), 'RIGHT');
});
test('the longest or the shortest, of the runways that suit every wind as well', function () {
  AIRPORTS.forEach(function (a) {
    for (var d = 0; d < 360; d++) {
      var off = function (id) { var e = a.ends.filter(function (x) { return x.id === id; })[0]; return Math.abs((e.heading - d + 540) % 360 - 180); };
      var least = Math.min.apply(null, a.ends.map(function (e) { return off(e.id); })), length = function (id) { return a.ends.filter(function (e) { return e.id === id; })[0].length; };
      var long = pick(a, d), short = pick(a, d, true);
      [long, short].forEach(function (id) { assert.ok(off(id) <= 90 && off(id) <= least + 10, a.icaoId + ' ' + d + ' ' + id); });
      assert.ok(length(long) >= length(short), a.icaoId + ' ' + d);
    }
  });
  var by = function (i, d) { return pick(AIRPORTS[i], d) + ' ' + pick(AIRPORTS[i], d, true); };
  assert.deepStrictEqual([by(0, 180), by(0, 350), by(3, 30), by(3, 130), by(4, 10), by(5, 200)], ['16R 16L', '34L 34R', '04R 04L', '15R 15L', '34 34', '20R 20L']);
});

function metar(ago, wdir, wspd) { return { icaoId: 'KPAE', name: 'Everett, WA, US', lat: 47.9, lon: -122.3, obsTime: T - ago * HOUR, wdir: wdir, wspd: wspd, clouds: [], visib: '10+', rawOb: 'KPAE A2992' }; }
function gather(now, past, want) {
  var out, asked = [];
  airports.gather(function (name, url, done) {
    asked.push(name);
    done(name === 'details' ? [AIRPORTS[0]] : name === 'past' ? past : [now]);
  }, 'KPAE', null, Object.assign({ runways: true, lately: true }, want), T, function (p) { out = p; });
  return { here: out.here, asked: asked };
}
test('in a calm or a variable wind, the last runway the wind favoured, and still the wind of now', function () {
  [[0, 0], ['VRB', 4]].forEach(function (w) {
    var now = metar(0, w[0], w[1]), g = gather(now, [metar(5, 350, 9), metar(2, 'VRB', 3), metar(3, 190, 8), now]);
    assert.deepStrictEqual([g.here.runway, g.here.heading, g.here.wind], ['16R', 179, w[1]]);
    assert.strictEqual(gather(now, [metar(3, 190, 8)], { short: true }).here.runway, '16L');
    assert.strictEqual(gather(now, [now]).here.runway, '');
    assert.strictEqual(gather(now, null).here.runway, '');
  });
  assert.strictEqual(gather(metar(0, 350, 9), []).asked.indexOf('past'), -1);
});

test('a turn each before any comes again, never the same twice running, and steady through the hour', function () {
  for (var n = 1; n < 9; n++) {
    var all = 'abcdefgh'.slice(0, n).split(''), state = {}, seen = [], rnd = random(n);
    for (var t = T; t < T + 200 * HOUR; t += HOUR / 4) {
      var next = seen.promised, two = deal.hourly(state, all, t, 2, rnd);
      state = JSON.parse(JSON.stringify(state)); // as it's kept
      if (t % HOUR === 0) { if (next) assert.strictEqual(two[0].one, next); seen.push(two[0].one); } else assert.strictEqual(two[0].one, seen[seen.length - 1]);
      seen.promised = two[1].one;
    }
    seen.forEach(function (s, i) { if (n > 1 && i) assert.notStrictEqual(s, seen[i - 1]); });
    for (var i = 0; i + n <= 200; i += n) assert.strictEqual(new Set(seen.slice(i, i + n)).size, n);
  }
});
test('airports come and go, and it goes on without a repeat', function () {
  var state = {}, rnd = random(5), before;
  for (var i = 0; i < 500; i++) {
    var all = 'abcdefgh'.split('').filter(function () { return rnd() > 0.3; });
    if (all.length < 3) continue;
    var two = deal.hourly(state, all, T + i * HOUR, 2, rnd);
    assert.ok(all.indexOf(two[0].one) >= 0 && all.indexOf(two[1].one) >= 0);
    assert.notStrictEqual(two[0].one, two[1].one);
  }
  assert.deepStrictEqual(deal.hourly({}, [], T, 2), []);
});

function near(id, runway, ago) { return { id: id, name: id, runway: runway, heading: 90, at: T - (ago || 600) }; }
test('nearby: one with a runway and a fresh report, or else the wearer\'s own', function () {
  var kept = {}, own = near('KOWN', '09');
  global.localStorage = { getItem: function (k) { return k in kept ? kept[k] : null; }, setItem: function (k, v) { kept[k] = v; } };
  assert.strictEqual(turn({ here: own, near: [near('KOLD', '09', 5000), near('KCLM', '')] }, T).here, own);
  var a = turn({ here: own, near: [near('KAAA', '09'), near('KOLD', '09', 5000)] }, T);
  assert.strictEqual(a.here.id, 'KAAA');
  a = turn({ here: own, near: [near('KAAA', '09'), near('KBBB', '27')] }, T + 60);
  assert.deepStrictEqual([a.here.id, a.next.here.id, a.next.at], ['KAAA', 'KBBB', T + HOUR]);
  a = turn({ here: own, near: [near('KAAA', ''), near('KBBB', '27')] }, T + 120); // the wind drops: it stays, on the same runway
  assert.deepStrictEqual([a.here.id, a.here.runway], ['KAAA', '09']);
  a = turn({ here: own, near: [near('KBBB', '27')] }, T + 180); // it's gone from the list: another has the hour
  assert.strictEqual(a.here.id, 'KBBB');
  delete global.localStorage;
});
process.exitCode = failed ? 1 : 0;
