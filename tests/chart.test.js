// node tests/chart.test.js — the moving chart: reading tiles and pictures, tracing outlines, the day's travel, and when a new one's sent.
var assert = require('assert'), zlib = require('zlib');
var chart = require('../core/js/chart'), outline = require('../core/js/outline'), png = require('../core/js/png'), tiles = require('../core/js/tiles');
var travel = require('../core/js/travel'), following = require('../faces/sectional/src/pkjs/following');
var failed = 0;
function test(name, fn) { try { fn(); console.log('ok ' + name); } catch (e) { failed++; console.log('not ok ' + name + '\n  ' + e.stack.split('\n').slice(0, 3).join('\n  ')); } }

// Just enough of a vector tile and a PNG to read back.
function varint(n) { var o = []; for (; n > 127; n = Math.floor(n / 128)) o.push(n % 128 + 128); return o.concat(n); }
function field(n, bytes) { return varint(n * 8 + 2).concat(varint(bytes.length), Array.from(bytes)); }
function zig(n) { return varint(n < 0 ? -2 * n - 1 : 2 * n); }
function tile(name, ring) {
  var geometry = [], x = 0, y = 0;
  ring.forEach(function (p, i) {
    if (i < 2) geometry = geometry.concat(varint(i ? (ring.length - 1) * 8 + 2 : 9));
    geometry = geometry.concat(zig(p[0] - x), zig(p[1] - y));
    x = p[0]; y = p[1];
  });
  var feature = [3 * 8, 3].concat(field(4, geometry.concat(varint(15))));
  return new Uint8Array(field(3, field(1, Buffer.from(name)).concat(field(2, feature), [5 * 8], varint(4096))));
}
function picture(size, pixel, filter) {
  var raw = [], before = [];
  for (var y = 0; y < size; y++) {
    var row = [];
    for (var x = 0; x < size; x++) row = row.concat(pixel(x, y));
    raw.push(filter);
    row.forEach(function (v, i) {
      var a = row[i - 3] || 0, b = before[i] || 0, c = i < 3 ? 0 : before[i - 3] || 0, p = a + b - c;
      var near = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
      raw.push(v - [0, a, b, a + b >> 1, near][filter] & 255);
    });
    before = row;
  }
  function part(kind, data) { var n = Buffer.alloc(4); n.writeUInt32BE(data.length); return Buffer.concat([n, Buffer.from(kind), data, Buffer.alloc(4)]); }
  var head = Buffer.from([0, 0, 0, size, 0, 0, 0, size, 8, 2, 0, 0, 0]);
  return new Uint8Array(Buffer.concat([Buffer.alloc(8), part('IHDR', head), part('IDAT', zlib.deflateSync(Buffer.from(raw), { level: filter ? 9 : 1 })), part('IEND', Buffer.alloc(0))]));
}
function metres(m) { return function (x, y) { var v = Math.round(m(x, y)) + 32768; return [v >> 8, v & 255, 0]; }; }

test('a tile gives its layer\'s polygons, and only that layer\'s', function () {
  var bytes = tile('water', [[0, 0], [2048, 0], [2048, 4096], [0, 4096]]);
  assert.deepStrictEqual(tiles.polygons(bytes, 'water'), [[[[0, 0], [0.5, 0], [0.5, 1], [0, 1]]]]);
  assert.deepStrictEqual(tiles.polygons(bytes, 'landcover'), []);
});
test('a picture comes back as it was, whatever its rows\' filter', function () {
  function pixel(x, y) { return [x * 7 & 255, y * 5 & 255, x * y & 255]; }
  [0, 1, 2, 3, 4].forEach(function (filter) {
    var p = png.read(picture(24, pixel, filter));
    for (var i = 0; i < 24 * 24; i++) assert.deepStrictEqual(Array.from(p.rgb.subarray(3 * i, 3 * i + 3)), pixel(i % 24, Math.floor(i / 24)), 'filter ' + filter);
  });
});
test('a tile gives a layer\'s lines that have a tag, and none of the others', function () {
  function text(s) { return Array.from(Buffer.from(s)); }
  function line(tags) { return field(2, field(2, tags).concat([3 * 8, 2], field(4, [9].concat(zig(0), zig(1024), varint(10), zig(4096), zig(0))))); }
  var layer = field(1, text('transportation')).concat(line([0, 1]), line([0, 0]), line([1, 1]), field(3, text('class')), field(3, text('subclass')),
    field(4, field(1, text('rail'))), field(4, field(1, text('ferry'))), [5 * 8], varint(4096));
  assert.deepStrictEqual(tiles.lines(new Uint8Array(field(3, layer)), 'transportation', 'class', 'ferry'), [[[0, 0.25], [1, 0.25]]]);
});
test('an outline goes round what\'s covered, and a hole the other way', function () {
  var square = [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]], hole = [[0.4, 0.4], [0.6, 0.4], [0.6, 0.6], [0.4, 0.6]];
  var areas = outline.trace(outline.cover([[square, hole]], 50), 50, 0.5).map(outline.area).sort();
  assert.strictEqual(areas.length, 2);
  assert.ok(Math.abs(areas[0] + areas[1]) - 0.32 < 0.01 && areas[0] * areas[1] < 0, areas.join());
});
test('shapes that meet at a tile\'s edge are one', function () {
  var left = [[[0, 0.3], [0.5, 0.3], [0.5, 0.7], [0, 0.7]]], right = [[[0.5, 0.3], [1, 0.3], [1, 0.7], [0.5, 0.7]]];
  assert.strictEqual(outline.trace(outline.cover([left, right], 50), 50, 0.5).length, 1);
});
test('an outline keeps its shape as it\'s simplified', function () {
  var ring = outline.trace(outline.cover([[[[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]]]], 100), 100, 0.5)[0], less = outline.simplify(ring, 0.0002);
  assert.ok(less.length <= 12 && Math.abs(outline.area(less) - 0.36) < 0.01, less.length + ' ' + outline.area(less));
});
test('ground is tinted at the steps that show its shape', function () {
  function feet(from, to) { var o = []; for (var i = 0; i < 100; i++) o.push((from + (to - from) * i / 99) / 3.28084); return o; }
  assert.deepStrictEqual(chart.steps(feet(0, 200)), [1000]);     // flat and low: none of it
  assert.deepStrictEqual(chart.steps(feet(5000, 14000)), [9000, 12000]);
  assert.deepStrictEqual(chart.steps(feet(0, 6000)), [3000, 5000]);
});
test('airports don\'t crowd, and the ones with towers go first', function () {
  var sq = chart.square({ lat: 40, lon: -100 }, 15);
  function port(lat, lon, tower, priority) { return { lat: lat, lon: lon, tower: tower, priority: priority, runways: [{ dimension: '3000x75', alignment: 90 }, { dimension: '9000x150', alignment: 160 }] }; }
  var shown = chart.airports(sq, [port(40, -100, null, '9'), port(40.01, -100, 'T', '4'), port(40.2, -100.1, null, '6'), port(45, -100, 'T', '0')]);
  assert.deepStrictEqual(shown.map(function (a) { return a.tower; }), [true, false]);
  assert.strictEqual(shown[0].heading, 160);
});
test('the airport a chart is of is on it, however busy its neighbours', function () {
  function one(id, faa, lat, tower) { return { icaoId: id, faaId: faa, lat: lat, lon: -100, tower: tower, priority: '5', runways: [{ dimension: '5000x100', alignment: 90 }] }; }
  var list = [one('KBIG', 'BIG', 40.005, 'T'), one(null, '0S9', 40, '-')];
  function first(id) { return chart.airports(chart.square({ id: id, lat: 40, lon: -100 }, 15), list).map(function (a) { return a.tower; }); }
  assert.deepStrictEqual(first('K0S9'), [false]);
  assert.deepStrictEqual(first(undefined), [true]);
  assert.deepStrictEqual(first('KS31'), [false], 'not in the list');
});
test('however busy the coast, a chart fits what the watch keeps', function () {
  var rings = [];
  for (var i = 0; i < 40; i++) {
    var ring = [];
    for (var a = 0; a < 60; a++) { var r = a % 2 ? 0.06 : 0.045; ring.push([0.1 + (i % 7) * 0.13 + r * Math.cos(a / 60 * 6.283), 0.1 + Math.floor(i / 7) * 0.13 + r * Math.sin(a / 60 * 6.283)]); }
    rings.push(ring);
  }
  assert.ok(chart.encode(1, [{ kind: 0, rings: rings }], [], []).length <= 2000);
});

var DAY = 1798272000, AT = { lat: 40, lon: -100 };
test('a day\'s travel: still, moving, stopped, and the way there', function () {
  var places = [], lon = -100;
  function go(minutes, to) { lon = to; places = travel.add(places, { lat: 40, lon: to }, DAY + minutes * 60, DAY); return travel.now(places, DAY + minutes * 60); }
  assert.strictEqual(go(0, -100).heading, null);
  go(30, -100);
  var on = go(35, -99.9);
  assert.strictEqual(on.heading, 90);
  assert.ok(Math.abs(on.speed - 55.2) < 1, on.speed);
  assert.strictEqual(on.stop[1], -100);
  assert.strictEqual(go(40, -99.8).trail.length, 3);
  assert.strictEqual(go(60, -99.8).heading, null, 'still');
  assert.strictEqual(go(60 * 24 + 5, lon).trail.length, 3);
});
test('the day before\'s way is gone in the morning, but not the place stopped at', function () {
  var places = [[40, -101, DAY - 9000, DAY - 7000], [40, -100.5, DAY - 6500, DAY - 6500], [40, -100, DAY - 6000, DAY - 3000]];
  assert.deepStrictEqual(travel.add(places, { lat: 40, lon: -99 }, DAY + 100, DAY).map(function (p) { return p[1]; }), [-100, -99]);
});

var HILLS = picture(160, metres(function (x) { return x * 16; }), 1);
var kept, fetched, up, clock = 0, realNow = Date.now;
global.localStorage = { getItem: function (k) { return k in kept ? kept[k] : null; }, setItem: function (k, v) { kept[k] = v; } };
function get(url, binary, then) {
  fetched++;
  if (!up) then(null);
  else if (/planet$/.test(url)) then('{"tiles":["tile/{z}/{x}/{y}"]}');
  else if (/^tile/.test(url)) then(tile('water', [[0, 0], [2048, 0], [2048, 4096], [0, 4096]]));
  else if (/terrarium/.test(url)) then(HILLS);
  else if (/airport/.test(url)) then('[]');
  else then('{"features":[]}');
}
function follow(minutes, at, live, near) {
  var out;
  fetched = 0;
  clock = DAY + 12 * 3600 + minutes * 60;
  Date.now = function () { return clock * 1000; };
  following.follow(at, live !== false, get, function (p) { out = p; }, near);
  Date.now = realNow;
  return out;
}
test('a new chart only for real movement, and what was true stands without a signal', function () {
  kept = {}; up = true;
  var first = follow(0, AT);
  assert.ok(first.large.whole && first.large.bytes.length > 10 && fetched);
  assert.strictEqual(follow(15, AT).large.id, first.large.id);
  assert.strictEqual(fetched, 0);
  assert.strictEqual(follow(30, { lat: 40.04, lon: -100 }).large.id, first.large.id, 'a few miles');
  var lost = follow(35, AT, false);
  assert.strictEqual(lost.data.split('\t')[0], String(DAY + 12 * 3600 + 30 * 60), 'the time it was true');
  up = false;
  assert.strictEqual(follow(40, { lat: 41, lon: -100 }).data, lost.data, 'no network, and off the chart');
  up = true;
  var next = follow(45, { lat: 41.2, lon: -100 });
  assert.notStrictEqual(next.large.id, first.large.id);
  assert.ok(next.large.radius > 15 && next.data.split('\t')[2] === '800800');
});
test('an airport near them each hour, while they\'re still; its chart is kept, and they\'re on it only where they are', function () {
  kept = {}; up = true;
  function near(minutes) {
    return [['KAAA', 40.1, -100], ['KBBB', 40, -99], ['KCCC', 39, -100]].map(function (a) { return { id: a[0], lat: a[1], lon: a[2], at: DAY + 12 * 3600 + minutes * 60 - 900 }; });
  }
  var seen = [], where = {};
  for (var h = 0; h < 9; h++) {
    var one = follow(h * 60 + 1, AT, true, near(h * 60)), id = one.airport.here.id, fields = one.data.split('\t');
    if (h >= 3) assert.strictEqual(fetched, 0, 'kept');
    assert.strictEqual(String(one.large.id), fields[1]);
    assert.deepStrictEqual([one.large.lat, one.large.lon], [one.airport.here.lat, one.airport.here.lon]);
    where[id] = fields.slice(5).join('|');
    assert.strictEqual(follow(h * 60 + 40, AT, true, near(h * 60 + 40)).airport.here.id, id, 'through the hour');
    seen.push(id);
  }
  for (var i = 0; i < 9; i += 3) assert.strictEqual(new Set(seen.slice(i, i + 3)).size, 3);
  assert.ok(/^6 NM NORTH OF YOU\|\|[0-9a-f]{6}\|\|$/.test(where.KAAA), where.KAAA);
  assert.strictEqual(where.KBBB, '46 NM EAST OF YOU||off||');
  assert.strictEqual(where.KCCC, '60 NM SOUTH OF YOU||off||');
  assert.strictEqual(follow(9 * 60 + 5, AT, true, []).airport, undefined, 'none reports: round them');
  assert.ok(follow(9 * 60 + 6, null, false, near(9 * 60)).data.split('\t')[5] === '', 'nowhere is known');
  var moved = follow(9 * 60 + 15, { lat: 40.3, lon: -100 }, true, near(9 * 60 + 15));
  assert.ok(!moved.airport && moved.data.split('\t')[4] === '0', 'on the move it follows them');
  up = false; kept = {};
  assert.strictEqual(follow(10 * 60, AT, true, near(10 * 60)), null, 'no network');
});
test('nothing at all, with no position ever', function () { kept = {}; assert.strictEqual(follow(0, null, false), null); });
test('what the watch is sent fits, after the longest day', function () {
  kept = {}; up = true;
  for (var i = 0, last; i < 70; i++) last = follow(i * 5, { lat: 40 + i * 0.05, lon: -100 + (i % 3) * 0.05 });
  assert.ok(last.data.length + '\t27012a\t'.length + 14 * 2 < 256, last.data.length);
  assert.ok(last.sun.length < 256);
});
process.exitCode = failed ? 1 : 0;
