// node tests/airport.test.js — an airport's weather: the worst of each forecast hour, what's near it, and the same through the plugin.
var assert = require('assert');
var airports = require('../core/js/airport'), runways = require('../core/js/runways'), source = require('../core/js/source'), traffic = require('../core/js/traffic');
var failed = 0;
function test(name, fn) { try { fn(); console.log('ok ' + name); } catch (e) { failed++; console.log('not ok ' + name + '\n  ' + e.message); } }

var HOUR = 3600, T = 1798300800;
var FIELD = { icaoId: 'KAAA', magdec: '0', runways: [{ id: '18/36', dimension: '5000x100', alignment: 180 }] }, ENDS = runways.ends(FIELD);
function group(from, to, change, dir, speed, gust, extra) {
  return Object.assign({ timeFrom: T + from * HOUR, timeTo: T + to * HOUR, timeBec: null, fcstChange: change, wdir: dir, wspd: speed, wgst: gust || null }, extra);
}
function taf(groups, hours) { return { issueTime: new Date(T * 1000).toISOString(), validTimeTo: T + (hours || 24) * HOUR, fcsts: groups }; }

test('an airport is called by its FAA code where that is what pilots call it', function () {
  assert.deepStrictEqual(['KPAE', 'KS31', 'K0S9', 'K12S', 'K1B1', 'KW29', 'PAJN', 'CYVR', 'EGLL', 'LIRF', 'K'].map(airports.short),
    ['PAE', 'S31', '0S9', '12S', '1B1', 'W29', 'PAJN', 'CYVR', 'EGLL', 'LIRF', 'K']);
});
test('each hour is the worst of what may happen in it', function () {
  var f = airports.forecast(taf([group(0, 4, null, 180, 8), group(2, 3, 'TEMPO', 270, 15, 25), group(4, 24, 'FM', 180, 20)]), ENDS, T + 100);
  assert.deepStrictEqual(f.wind.slice(0, 6), [8, 8, 15, 8, 20, 20]);
  assert.deepStrictEqual(f.gust.slice(0, 6), [0, 0, 10, 0, 0, 0]);
  assert.deepStrictEqual(f.cross.slice(0, 6), [0, 0, 25, 0, 0, 0]);
  assert.strictEqual(f.start, T);
  assert.strictEqual(f.wind.length, 18);
});
test('while the wind is becoming another, both count; a change without a wind keeps it', function () {
  var f = airports.forecast(taf([group(0, 3, null, 180, 20), group(3, 6, 'BECMG', 180, 5, null, { timeBec: T + 5 * HOUR }), group(6, 8, 'FM', null, undefined)], 8), ENDS, T);
  assert.deepStrictEqual(f.wind, [20, 20, 20, 20, 20, 5, 5, 5]);
});
test('no forecast, one that\'s over, and unknown runways', function () {
  assert.strictEqual(airports.forecast(undefined, ENDS, T), null);
  assert.strictEqual(airports.forecast(taf([group(0, 4, null, 180, 8)], 4), ENDS, T + 5 * HOUR), null);
  assert.deepStrictEqual(airports.forecast(taf([group(0, 2, null, 90, 8)], 2), [], T).cross, [null, null]);
});

function metar(id, lat, wdir, wspd, wgst) { return { icaoId: id, name: 'Town/' + id + ' Fld, WA, US', lat: lat, lon: -100, obsTime: T, wdir: wdir, wspd: wspd, wgst: wgst, clouds: [], visib: '10+', rawOb: id + ' A2992' }; }
var AAA = metar('KAAA', 40, 270, 10), NEAR = metar('KBBB', 40.2, 270, 12, 20), FAR = metar('KCCC', 40.6, 270, 40), asked;
function ask(name, url, done) {
  asked.push(name);
  if (name === 'reports') done(/ids=KNONE/.test(url) ? [] : /ids=KDOWN/.test(url) ? null : [FAR, AAA, NEAR]);
  else if (name === 'near') done([FAR, NEAR, AAA]);
  else if (name === 'details') done([FIELD, { icaoId: null, faaId: 'BBB', magdec: '0', runways: FIELD.runways }]);
  else done([taf([group(0, 24, null, 180, 8)])]);
}
function gather(id, want) { var out = 'none'; asked = []; airports.gather(ask, id, { lat: 40.01, lon: -100 }, want || { runways: true, forecast: true, near: true }, T, function (p) { out = p; }); return out; }
test('the nearest, what\'s within 25 NM of it, and each one\'s own crosswind', function () {
  var p = gather('');
  assert.strictEqual(p.here.id, 'KAAA');
  assert.deepStrictEqual(p.near.map(function (s) { return [s.id, s.away, s.cross]; }), [['KBBB', 12, 20]]);
  assert.strictEqual(p.forecast.wind[0], 8);
});
test('only what\'s wanted is asked for, and an airport without reports isn\'t a failure', function () {
  gather('', {});
  assert.deepStrictEqual(asked, ['reports']);
  assert.strictEqual(gather('KNONE').here, null);
  assert.strictEqual(gather('KDOWN'), undefined);
});
test('through the plugin it\'s the same, and only in shapes its manifest declares', function () {
  var p = gather(''), list = JSON.parse(JSON.stringify(source.instances(p, traffic))), back = source.place(list);
  p.here.away = null;
  p.here.traffic = p.near[0].traffic = 'LEFT';
  assert.deepStrictEqual(back, p);
  var declared = require('../plugins/airport/package.json').pebble.plugin.sources;
  [[list, declared[0]], [source.limitInstances({ wind: '15', cross: '7', gust: '' }), declared[1]]].forEach(function (pair) {
    pair[0].forEach(function (i) {
      Object.keys(i.properties).forEach(function (name) {
        Object.keys(i.properties[name]).forEach(function (shape) {
          var kind = shape === 'series' ? 'series.numericValue' : shape;
          assert.ok((pair[1].properties[name] || []).indexOf(kind) >= 0, name + ' ' + kind);
        });
      });
    });
  });
  assert.deepStrictEqual(source.limits(source.limitInstances({ wind: '15', cross: '7', gust: '' })), { wind: '15', cross: '7', gust: '' });
});

// The plugin as Pebble runs it. `slow` is what the service doesn't answer until late() is called.
(function () {
  var kept = {}, handler, held = [], slow = /^$/, timers = [], real = [global.setTimeout, global.fetch], position = { lat: 40.01, lon: -100 };
  var BODIES = { 'metar?bbox': [AAA], 'metar?ids': [AAA], airport: [FIELD], 'taf?': [taf([group(0, 24, null, 180, 8)], 1e6)] };
  AAA.obsTime = Math.floor(Date.now() / 1000);
  global.localStorage = { getItem: function (k) { return k in kept ? kept[k] : null; }, setItem: function (k, v) { kept[k] = v; } };
  Object.defineProperty(global, 'navigator', { configurable: true, value: { geolocation: { getCurrentPosition: function (yes, no) { if (position) yes({ coords: { latitude: position.lat, longitude: position.lon } }); else no(); } } } });
  global.setTimeout = function (f) { return timers.push(f); };
  global.clearTimeout = function (n) { timers[n - 1] = null; };
  global.fetch = function (url) {
    var body = BODIES[Object.keys(BODIES).filter(function (k) { return url.indexOf('data/' + k) > 0; })[0]], r = { ok: true, status: 200, text: function () { return JSON.stringify(body); } };
    return slow.test(url) ? new Promise(function (go) { held.push(function () { go(r); }); }) : Promise.resolve(r);
  };
  global.Pebble = { registerSourceHandler: function (f) { handler = f; }, registerConfigHandler: function () {} };
  require('../plugins/airport/src/plugin/index');
  function turns() { return new Promise(function (go) { var n = 40; (function next() { if (n--) Promise.resolve().then(next); else go(); })(); }); }
  function read(more) { var out = {}; handler(Object.assign({ category: 'aviation', item: 'airport' }, more), { data: function (d) { out.data = d; }, error: function (c, t) { out.error = t; } }); return out; }
  function due() { var t = timers; timers = []; t.forEach(function (f) { if (f) f(); }); }
  function minutes(r) { return Math.round((r.data.validUntilMs - Date.now()) / 60000); }
  var tests = [['a slow service: the plugin answers in time with what there is, for less long, and has the rest the next time', async function () {
    slow = /taf|airport\?/;
    var r = read();
    await turns();
    assert.deepStrictEqual(r, {});
    due();
    var p = source.place(r.data.instances);
    assert.deepStrictEqual([p.here.id, p.here.wind, p.here.cross, p.forecast, minutes(r)], ['KAAA', 10, null, null, 5]);
    held.forEach(function (go) { go(); });
    await turns();
    r = read();
    await turns();
    p = source.place(r.data.instances);
    assert.deepStrictEqual([p.here.cross, p.forecast.wind[0], minutes(r)], [10, 8, 15]);
  }], ['one part fails: the rest, for less long', async function () {
    kept = {}; slow = /^$/;
    var was = global.fetch;
    global.fetch = function (url) { return /airport\?/.test(url) ? Promise.resolve({ ok: false, status: 502 }) : was(url); };
    var r = read();
    await turns();
    global.fetch = was;
    assert.deepStrictEqual([source.place(r.data.instances).forecast.wind[0], minutes(r)], [8, 5]);
  }], ['a reader after less gets it with fewer requests', async function () {
    var was = global.fetch, asked = [];
    global.fetch = function (url) { asked.push(/data\/(\w+)\?(\w+)/.exec(url).slice(1).join()); return was(url); };
    async function kinds(more) { kept = {}; asked = []; var r = read(more); await turns(); return [asked.join(' '), r.data.instances.length]; }
    assert.deepStrictEqual(await kinds({ properties: ['name'], limit: 1 }), ['metar,bbox', 1]);
    assert.deepStrictEqual(await kinds({ properties: ['wind_speed', 'crosswind'], limit: 1 }), ['metar,bbox airport,ids', 1]);
    assert.deepStrictEqual(await kinds({ properties: ['hourly_wind_speed'], limit: 1 }), ['metar,bbox taf,ids', 1]);
    assert.strictEqual((await kinds())[0].split(' ').length, 4);
    global.fetch = was;
  }], ['no answer in time, or no position, is an error', async function () {
    kept = {}; slow = /metar/;
    var r = read();
    await turns();
    due();
    assert.ok(/didn't answer/.test(r.error));
    kept = {}; position = null;
    assert.ok(/no position/.test(read().error));
  }]];
  tests.reduce(function (before, t) {
    return before.then(t[1]).then(function () { console.log('ok ' + t[0]); }, function (e) { failed++; console.log('not ok ' + t[0] + '\n  ' + e.message); });
  }, Promise.resolve()).then(function () { global.setTimeout = real[0]; process.exit(failed ? 1 : 0); });
  process.exitCode = 1; // if it stops before that
})();
