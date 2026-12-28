// node tests/turns.test.js — styles that take turns, as the phone tells the watch: Horizon, La lancetta and Card Stack over days of hours.
var assert = require('assert');
var clock = Date.now, T = 1798300800000, HOUR = 3600e3, now = T, failed = 0, kept, on, sent, sources;
Date.now = function () { return now; };
console.log = function () {};
global.localStorage = { getItem: function (k) { return k in kept ? kept[k] : null; }, setItem: function (k, v) { kept[k] = String(v); } };
Object.defineProperty(global, 'navigator', { configurable: true, value: { geolocation: { getCurrentPosition: function (yes) { yes({ coords: { latitude: 47, longitude: -122 } }); } } } });
global.XMLHttpRequest = function () {};
XMLHttpRequest.prototype = { open: function () {}, send: function () { this.onerror(); } };
var wait = global.setTimeout;
global.setTimeout = function (f, ms) { return ms > 1000 ? 0 : wait(f, 0); };
global.Pebble = { addEventListener: function (n, f) { on[n] = f; }, sendAppMessage: function (m, ok) { sent.push(m); ok(); }, openURL: function () {},
  subscribeToSource: function (r) { sources[r.category + '/' + r.item] = r; return { unsubscribe: function () {} }; } };
function test(name, fn) { try { fn(); process.stdout.write('ok ' + name + '\n'); } catch (e) { failed++; process.stdout.write('not ok ' + name + '\n  ' + e.stack + '\n'); } }

var EVENTS = [];
function start(face, settings, keep) {
  if (!keep) kept = {};
  on = {}; sent = []; sources = {};
  if (settings) kept.settings = JSON.stringify(settings);
  Object.keys(require.cache).forEach(function (k) { if (/pebble-faces.*\/(core|faces)\/.*js$/.test(k)) delete require.cache[k]; });
  require('../faces/' + face + '/src/pkjs/index');
  if (sources['calendar/event']) throw new Error('too early');
  on.ready();
  for (var k in sources) if (k !== 'calendar/event') sources[k].onError({ code: 'PLUGIN_UNAVAILABLE' });
  calendar();
}
function calendar() {
  sources['calendar/event'].onData({ instances: EVENTS.map(function (e) { return { properties: { name: { shortText: { text: e[1] } }, starts_at: { timestamp: { value: e[0] / 1000 } }, ends_at: { timestamp: { value: e[0] / 1000 + 600 } } } }; }) });
}
function ask() { sent = []; on.appmessage({ payload: { REFRESH: 0 } }); return style(); }
function style() { return Number(sent.filter(function (m) { return m.OPTIONS; }).pop().OPTIONS[0]); }
function save(s) { sent = []; on.webviewclosed({ response: encodeURIComponent(JSON.stringify(s)) }); return style(); }
function days(n, each) { for (now = T; now < T + n * 24 * HOUR; now += HOUR) each((now - T) / HOUR); now = T; }

test('off, it\'s the style that was picked, whatever was dealt before', function () {
  start('lancetta', { style: 'carta' });
  days(3, function () { assert.strictEqual(ask(), 3); });
  start('lancetta', { style: 'carta', turns: 'hour' });
  assert.strictEqual(save({ style: 'carta', turns: 'same' }), 3);
});
test('on, all eight have an hour before any comes again, and it stays the same through each', function () {
  start('lancetta', { style: 'carta', turns: 'hour' });
  var seen = [];
  days(20, function (h) {
    var s = ask();
    assert.strictEqual(sent.filter(function (m) { return m.OPTIONS; }).length, 1);
    if (h) assert.notStrictEqual(s, seen[h - 1]);
    seen.push(s);
    now += HOUR / 2; assert.strictEqual(ask(), s);
    start('lancetta', null, true); assert.strictEqual(ask(), s); // the face was left and came back
    now -= HOUR / 2;
  });
  for (var i = 0; i + 8 <= seen.length; i += 8) assert.strictEqual(new Set(seen.slice(i, i + 8)).size, 8);
});
test('the watch may ask as its clock turns, a little before the phone\'s', function () {
  start('lancetta', { turns: 'hour' });
  var before = ask();
  now = T + HOUR - 5000;
  var after = ask();
  assert.notStrictEqual(after, before);
  now = T + HOUR + 5000;
  assert.strictEqual(ask(), after);
  now = T;
});
test('only the ticked ones; one that\'s no longer ticked goes at once, the others stay', function () {
  start('lancetta', { turns: 'hour', styles: ['parole', 'mercato', 'gone'] });
  days(2, function () { assert.ok([1, 6].indexOf(ask()) >= 0); });
  now = T;
  start('lancetta', { turns: 'hour', styles: ['parole', 'mercato'] });
  var s = ask(), names = { 1: 'parole', 6: 'mercato' };
  assert.strictEqual(save({ turns: 'hour', styles: [names[s], 'tombola'] }), s);
  assert.strictEqual(save({ turns: 'hour', styles: ['tombola'] }), 7);
  days(1, function () { assert.strictEqual(ask(), 7); });
});
test('Horizon: Calipers and Next stop wait for an event that\'s ahead through the hour, and aren\'t taken away in it', function () {
  EVENTS = [[T + 30 * HOUR + HOUR / 2, 'Museum']];
  start('horizon', { turns: 'hour' });
  var seen = {};
  days(3, function (h) {
    now += 1000;
    calendar();
    var s = ask(), some = h >= 7 && h < 30;
    if (s === 1 || s === 2) assert.ok(some, 'hour ' + h);
    seen[s] = true;
  });
  assert.strictEqual(Object.keys(seen).length, 4);
  EVENTS = [];
  start('horizon', { style: 'station', turns: 'hour', styles: ['calipers', 'station'] }); // nothing to show in any: the one that was picked
  days(1, function () { assert.strictEqual(ask(), 2); });
  EVENTS = [[T + 5 * HOUR, 'Museum']];
  start('horizon', { turns: 'hour', styles: ['calipers'] });
  now = T + 1000; calendar(); ask();
  EVENTS = []; calendar(); assert.strictEqual(ask(), 1); // called off: it stays till the hour is over
  now = T;
});
test('Card Stack: One card waits while there are no cards', function () {
  EVENTS = [];
  start('anki', { turns: 'hour' });
  days(3, function () { assert.notStrictEqual(ask(), 1); });
  sources['flashcards/card'].onData({ instances: [{ instanceId: '1', properties: { front: { longText: { text: 'magari' } }, back: { longText: { text: 'maybe' } }, deck: { longText: { text: 'Italiano' } } } }] });
  var seen = {};
  days(3, function () { seen[ask()] = true; });
  assert.strictEqual(Object.keys(seen).length, 4);
});
test('the settings say which it is now, and keep the wearer\'s own pick', function () {
  start('lancetta', { style: 'carta', turns: 'hour' });
  var url;
  Pebble.openURL = function (u) { url = decodeURIComponent(u); };
  on.showConfiguration();
  assert.ok(/"style":"carta"/.test(url) && /"text":"Now [A-Z]/.test(url), url.slice(-600));
});
Date.now = clock;
process.exitCode = failed ? 1 : 0;
