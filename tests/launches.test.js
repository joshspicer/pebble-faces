// node tests/launches.test.js — which launch T-minus shows, and how much of its date it believes; and the same through the plugin.
var assert = require('assert');
var launches = require('../core/js/launches'), countdown = require('../faces/horizon/src/pkjs/countdown');
var failed = 0;
function test(name, fn) { try { fn(); console.log('ok ' + name); } catch (e) { failed++; console.log('not ok ' + name + '\n  ' + e.message); } }

var NOW = Date.parse('2026-12-26T19:00:00Z') / 1000;
function launch(net, precision, status, name, pad, place) {
  return { net: net, net_precision: precision === null ? null : { id: precision }, status: { id: status }, name: name || 'Falcon 9 Block 5 | Starlink Group 15-21',
    pad: { name: pad || 'Space Launch Complex 4E', location: { name: place || 'Vandenberg SFB, CA, USA' } } };
}
function shown(list, now) { return countdown(launches.read({ results: list }, NOW - 60), now || NOW).split('\t'); }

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

test('through the plugin it\'s the same, and only in shapes its manifest declares', function () {
  var all = launches.read({ results: [launch('2026-12-26T20:07:45Z', 0, 5), launch('2027-06-30T00:00:00Z', 7, 2, 'SLS | Artemis', '', ' '), launch('2026-12-26T21:00:00Z', 2, 99)] }, NOW - 60);
  var given = JSON.parse(JSON.stringify(launches.instances(all, NOW))), declared = require('../plugins/launches/package.json').pebble.plugin.sources[0];
  assert.deepStrictEqual([declared.category, declared.items], [launches.CATEGORY, [launches.ITEM]]);
  assert.deepStrictEqual(launches.from(given), { heard: NOW - 60, list: launches.ahead(all, NOW) });
  given.forEach(function (one) { Object.keys(one.properties).forEach(function (k) { Object.keys(one.properties[k]).forEach(function (shape) {
    assert.ok((declared.properties[k] || []).indexOf(shape) >= 0, k + ' ' + shape);
  }); }); });
  assert.strictEqual(countdown(launches.from([]), NOW), String(NOW));
});
test('another plugin with less to say', function () {
  var all = launches.from([{ instanceId: 'x' }, { instanceId: 'y', properties: { name: { shortText: { text: 'Y' } }, liftoff: { timestamp: { value: NOW + 600 } }, status: { shortText: { text: 'later' } } } }]);
  assert.deepStrictEqual(countdown(all, NOW).split('\t').slice(1), [String(NOW + 600), '0', '1', 'Y', '', '']);
});

// The plugin and Horizon, each as Pebble runs it.
var kept = {}, on = {}, asked = [], up = true, refreshed = 0;
function soon() { return new Date(Date.now() + 40 * 60e3).toISOString(); }
var SCHEDULE = JSON.stringify({ results: [launch(soon(), 1, 1, 'Electron | Owl')] });
global.localStorage = { getItem: function (k) { return k in kept ? kept[k] : null; }, setItem: function (k, v) { kept[k] = String(v); }, removeItem: function (k) { delete kept[k]; } };
global.fetch = function (url) { asked.push(url); return up ? Promise.resolve({ ok: true, status: 200, text: function () { return /Nobody/.test(url) ? '{"results":[]}' : SCHEDULE; } }) : Promise.reject(new Error('down')); };
global.XMLHttpRequest = function () {};
XMLHttpRequest.prototype = { open: function (how, url) { this.url = url; }, send: function () { asked.push(this.url); this.status = 200; this.responseText = SCHEDULE; this.onload(); } };
function plugin() {
  global.Pebble = { registerSourceHandler: function (f) { on.source = f; }, registerConfigHandler: function (f) { on.config = f; }, refreshSources: function () { refreshed++; } };
  require('../plugins/launches/src/plugin/index');
}
function read() { return new Promise(function (go) { on.source({ category: 'space', item: 'launch' }, { data: go, error: function (code, text) { go({ error: text }); } }); }); }
function save(mission) { return new Promise(function (go) { on.config({ save: { mission: mission } }, go); }); }
function horizon(settings, source) { // DATA, and what it asked for itself
  var sent = [], heard = {};
  kept = { settings: JSON.stringify(settings) }; asked = [];
  global.Pebble = { addEventListener: function (n, f) { heard[n] = f; }, sendAppMessage: function (m, ok) { sent.push(m); ok(); }, subscribeToSource: source };
  Object.keys(require.cache).forEach(function (k) { if (/horizon|core\/js/.test(k)) delete require.cache[k]; });
  require('../faces/horizon/src/pkjs/index');
  heard.ready();
  return [sent[sent.length - 1].DATA.split('\t')[4], asked.length];
}
function none(r) { r.onError({ code: 'PLUGIN_UNAVAILABLE' }); }
function theirs(r) { if (r.category !== 'space') none(r); else r.onData({ instances: launches.instances(launches.read({ results: [launch(soon(), 1, 1, 'A | From the plugin')] }, NOW), Date.now() / 1000) }); }
var tests = [['the plugin: the schedule, asked again only after minutes, and for less long with a launch soon', async function () {
  plugin();
  var r = await read();
  assert.strictEqual(launches.from(r.instances).list[0].name, 'Owl');
  assert.strictEqual(Math.round((r.validUntilMs - Date.now()) / 60000), 5);
  await read();
  assert.strictEqual(asked.length, 1);
}], ['the plugin out of reach: what it had for a day, or an error', async function () {
  up = false;
  kept.launches = JSON.stringify(Object.assign(JSON.parse(kept.launches), { at: Date.now() / 1000 - 3600 }));
  assert.strictEqual((await read()).instances.length, 1);
  kept = {};
  assert.ok(/didn't answer/.test((await read()).error));
  up = true;
}], ['the plugin\'s settings: a mission, what was found for it, and every reader told', async function () {
  refreshed = 0;
  assert.ok(/^Owl, /.test((await save(' Artemis ')).sections[0].settings[0].note.text));
  assert.ok(/search=Artemis$/.test(asked[asked.length - 1]));
  assert.strictEqual((await save('Nobody')).sections[0].settings[0].note.warn, true);
  assert.deepStrictEqual((await read()).instances, []);
  assert.strictEqual(refreshed, 2);
}], ['T-minus: the plugin\'s launch if there is one; its own without it, or with a mission of its own', async function () {
  assert.deepStrictEqual(horizon({ style: 'tminus' }, theirs), ['From the plugin', 0]);
  assert.deepStrictEqual(horizon({ style: 'tminus' }, none), ['Owl', 1]);
  assert.deepStrictEqual(horizon({ style: 'tminus' }, undefined), ['Owl', 1]);
  assert.deepStrictEqual(horizon({ style: 'tminus', launch: 'Owl' }, theirs), ['Owl', 1]);
}]];
tests.reduce(function (before, t) {
  return before.then(t[1]).then(function () { console.log('ok ' + t[0]); }, function (e) { failed++; console.log('not ok ' + t[0] + '\n  ' + e.message); });
}, Promise.resolve()).then(function () { process.exit(failed ? 1 : 0); });
process.exitCode = 1; // if it stops before that
