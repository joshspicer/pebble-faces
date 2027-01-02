// node tests/low.test.js — low visibility and low ceiling: how far a report is under the wearer's limits, and what Pattern's watch gets of it.
var assert = require('assert');
var metar = require('../core/js/metar'), source = require('../core/js/source'), traffic = require('../core/js/traffic');
var failed = 0, MINUTE = 60, HOUR = 3600, T = 1798300800;
function test(name, fn) { try { fn(); process.stdout.write('ok ' + name + '\n'); } catch (e) { failed++; process.stdout.write('not ok ' + name + '\n  ' + e.stack + '\n'); } }

function miles(visib, limit) { return metar.low({ visib: visib }, { visibility: limit, ceiling: 0 }).visibility; }
function feet(clouds, limit, more) { return metar.low(Object.assign({ visib: '10+', clouds: clouds }, more), { visibility: 0, ceiling: limit }).ceiling; }
function layer(cover, base) { return [{ cover: cover, base: base }]; }

test('visibility at each limit, and just under it', function () {
  [[1, 0.75], [3, 2.5], [5, 4]].forEach(function (l) { assert.deepStrictEqual([miles(l[0], l[0]), miles(l[1], l[0])], [0, 1], l[0] + ' miles'); });
  assert.deepStrictEqual([3, 2, 1.75, 1.5, 1, 0.75, 0.5, 0.25, 0.13].map(function (v) { return miles(v, 3); }), [0, 1, 1, 2, 2, 3, 3, 3, 3]);
  assert.deepStrictEqual([0.75, 0.5, 0.25, 0.13, 0].map(function (v) { return miles(v, 1); }), [1, 2, 3, 3, 3]);
});
test('what\'s reported in metres is as low as the miles it stands for', function () {
  assert.deepStrictEqual([miles(0.99, 1), miles(2.98, 3), miles(4.97, 5)], [0, 0, 0]); // 1600, 4800 and 8000 m
  assert.deepStrictEqual([miles(0.93, 1), miles(3.11, 5)], [1, 1]);                    // 1500 and 5000 m
});
test('more than it can say, and nothing said, aren\'t low', function () {
  ['10+', '6+', null, undefined, ''].forEach(function (v) { assert.strictEqual(miles(v, 5), 0, String(v)); });
});
test('the ceiling at each limit, and just under it', function () {
  [500, 1000, 3000].forEach(function (l) { assert.deepStrictEqual([feet(layer('OVC', l), l), feet(layer('OVC', l - 100), l)], [0, 1], l + ' ft'); });
  assert.deepStrictEqual([900, 600, 500, 300, 200, 0].map(function (f) { return feet(layer('BKN', f), 1000); }), [1, 1, 2, 2, 3, 3]);
});
test('it\'s the lowest broken, overcast or obscured layer', function () {
  assert.strictEqual(feet(layer('FEW', 200).concat(layer('SCT', 400), layer('BKN', 4000)), 3000), 0);
  assert.strictEqual(feet(layer('SCT', 200).concat(layer('OVC', 1200), layer('BKN', 700)), 1000), 1);
  assert.strictEqual(feet(layer('OVX', 200), 1000), 3);
  assert.strictEqual(feet([{ cover: 'OVX' }], 1000, { vertVis: 200 }), 3);
  [[], null, undefined, layer('CLR'), layer('BKN', null)].forEach(function (c) { assert.strictEqual(feet(c, 3000), 0); });
});
test('each limit works on its own', function () {
  var m = { visib: 0.5, clouds: layer('OVC', 200) };
  assert.deepStrictEqual(metar.low(m, { visibility: 3, ceiling: 0 }), { visibility: 3, ceiling: 0, cover: '' });
  assert.deepStrictEqual(metar.low(m, { visibility: 0, ceiling: 1000 }), { visibility: 0, ceiling: 3, cover: 'OVC' });
});
test('what the ceiling is, when it\'s low', function () {
  function cover(clouds) { return metar.low({ clouds: clouds }, { visibility: 0, ceiling: 1000 }).cover; }
  assert.deepStrictEqual(['BKN', 'OVC', 'OVX'].map(function (c) { return cover(layer(c, 400)); }), ['BKN', 'OVC', 'OVX']);
  assert.strictEqual(cover(layer('BKN', 700).concat(layer('OVC', 900))), 'BKN');
  assert.strictEqual(cover(layer('BKN', 700).concat(layer('OVC', 700))), 'OVC');
  assert.strictEqual(cover(layer('SCT', 400).concat(layer('OVC', 1000))), '');
});

// Pattern's phone side, whole.
var kept, sent, on = {}, answers, theirs;
console.log = function () {};
Date.now = function () { return T * 1000; };
global.setTimeout = function () { return 0; };
global.localStorage = { getItem: function (k) { return k in kept ? kept[k] : null; }, setItem: function (k, v) { kept[k] = String(v); } };
global.XMLHttpRequest = function () {};
XMLHttpRequest.prototype = { open: function (m, url) { this.url = url; }, send: function () {
  var url = this.url, hit = Object.keys(answers).filter(function (k) { return url.indexOf(k) >= 0; })[0];
  this.status = 200;
  this.responseText = JSON.stringify(answers[hit] || []);
  this.onload();
} };
Object.defineProperty(global, 'navigator', { configurable: true, value: { geolocation: { getCurrentPosition: function (ok) { ok({ coords: { latitude: 37.7, longitude: -122.2 } }); } } } });
global.Pebble = { addEventListener: function (n, f) { on[n] = f; }, sendAppMessage: function (m, ok) { sent.push(m); ok(); },
  subscribeToSource: function (r) {
    if (r.item === 'airport' && theirs) r.onData({ instances: theirs }); else r.onError({ code: 'PERMISSION_DENIED' });
    return { unsubscribe: function () {} };
  } };
require('module')._resolveFilename = (function (resolve) { // a face has core/js beside it as core/ once it's built (tools/new.py)
  return function (name, from) { return /^\.\/core\//.test(name) ? resolve.call(this, name.replace('./core/', __dirname + '/../core/js/'), from) : resolve.apply(this, [].slice.call(arguments)); };
})(require('module')._resolveFilename);
function said(id, lat, visib, base) {
  return { icaoId: id, name: 'Town/' + id + ' Fld, CA, US', lat: lat, lon: -122.2, obsTime: T - 20 * MINUTE, fltCat: 'IFR', wdir: 280, wspd: 8, visib: visib, clouds: layer('OVC', base), rawOb: id + ' A2992' };
}
function start(settings) {
  kept = { settings: JSON.stringify(settings || {}) }; sent = [];
  require('../faces/pattern/src/pkjs/index');
  on.ready();
  return sent.filter(function (m) { return m.REPORT; }).pop();
}
function fields(report) { return report.split('\t').slice(13); }
answers = { 'metar?': [said('KOAK', 37.72, 1, 400)], 'airport?': [{ icaoId: 'KOAK', magdec: '13E', runways: [{ id: '12/30', dimension: '10520x150', alignment: 130 }] }] };

var OFF = { visibility: 'off', ceiling: 'off' };
test('it starts at 3 miles and 1,000 ft, and what\'s saved stays', function () {
  assert.deepStrictEqual(fields(start().REPORT), [traffic('KOAK', '30'), '2', '2', 'OVC']);
  assert.deepStrictEqual(fields(start({ airport: '', number: 'hidden' }).REPORT).slice(1), ['2', '2', 'OVC'], 'saved before there were any');
  assert.deepStrictEqual(fields(start({ visibility: '5', ceiling: 'off' }).REPORT).slice(1), ['3', '0', '']);
});
test('with both off the report is as it was', function () {
  assert.deepStrictEqual(fields(start(OFF).REPORT), [traffic('KOAK', '30')]);
});
test('the watch gets both, and an update of either', function () {
  assert.deepStrictEqual(fields(start({ visibility: 'off', ceiling: '500' }).REPORT).slice(1), ['0', '1', 'OVC']);
  sent = [];
  on.webviewclosed({ response: encodeURIComponent(JSON.stringify({ visibility: 'off', ceiling: '3000' })) });
  assert.deepStrictEqual(fields(sent.pop().REPORT).slice(1), ['0', '3', 'OVC']);
});
test('how it looks goes to the watch in the order it reads it, and starts as a veil by the weather, with lights, a beacon and no ring', function () {
  function own(s) { return start(s).OPTIONS.split('\t')[0].slice(5); }
  assert.strictEqual(own(), '00000');
  assert.strictEqual(own({ number: 'hidden', strength: 'heavy', lights: 'off', beacon: 'off', ring: 'on' }), '13111');
  assert.ok(require('fs').readFileSync(__dirname + '/../faces/pattern/src/c/face.c', 'utf8').indexOf('"' + start().OPTIONS.split('\t')[0] + '"') > 0);
});
test('the plugin says which airport it is, and the report says how low it is', function () {
  theirs = source.instances({ here: { id: 'KOAK', faa: 'OAK', name: 'OAKLAND', at: T, category: 'VFR', altimeter: '29.95', direction: 280, wind: 11, gust: null,
    runway: '30', heading: 310, head: 9, cross: 5, away: null }, near: [], forecast: null }, traffic);
  assert.strictEqual(start(OFF).REPORT.split('\t')[7], '11');
  assert.deepStrictEqual(fields(start({ visibility: '3', ceiling: '1000' }).REPORT).slice(1), ['2', '2', 'OVC']);
  theirs = null;
});
test('one nearby has its own, and so has the next hour\'s', function () {
  answers = { 'metar?ids': answers['metar?'], 'metar?bbox': [said('KOAK', 37.72, 1, 400), said('KSQL', 37.6, 0.25, 3000), said('KHWD', 37.66, 6, 900)],
    'airport?': ['KOAK', 'KSQL', 'KHWD'].map(function (id) { return { icaoId: id, magdec: '13E', runways: [{ id: '12/30', dimension: '3000x75', alignment: 130 }] }; }) };
  var m = start({ turns: 'hour', visibility: '3', ceiling: '1000' }), next = m.DATA.split('\n');
  var want = { KSQL: ['3', '0', ''], KHWD: ['0', '1', 'OVC'] };
  assert.strictEqual(Number(next[0]), (Math.floor(T / HOUR) + 1) * HOUR);
  [m.REPORT, next[1]].forEach(function (r) { var id = r.split('\t')[1]; assert.deepStrictEqual(fields(r).slice(1), want[id], id + ' ' + r); });
  assert.notStrictEqual(m.REPORT.split('\t')[1], next[1].split('\t')[1]);
  m = start({ turns: 'hour', visibility: 'off', ceiling: 'off' });
  assert.deepStrictEqual([m.REPORT.split('\t').length, m.DATA.split('\n')[1].split('\t').length], [14, 14]);
});
process.exitCode = failed ? 1 : 0;
