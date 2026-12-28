// node tests/follow.test.js — a face and the plugins the wearer may have: there from the start, missing, added later, updated, removed.
var assert = require('assert');
var configs = require('../core/js/config'), phone = require('../core/js/phone'), source = require('../core/js/source'), traffic = require('../core/js/traffic');
var failed = 0;

var kept, sent, on, asked, subs, timers, now, there; // `there`: what each source answers, by its item; `now` in ms since it began
var wait = global.setTimeout, clock = Date.now, BEGAN = 1798307580000;
global.setTimeout = function (f, ms) { timers.push({ f: f, at: now + (ms || 0) }); return timers.length; };
global.clearTimeout = function (n) { if (timers[n - 1]) timers[n - 1].f = null; };
Date.now = function () { return BEGAN + now; };
console.log = function () {};
global.localStorage = { getItem: function (k) { return k in kept ? kept[k] : null; }, setItem: function (k, v) { kept[k] = String(v); } };
global.XMLHttpRequest = function () {};
XMLHttpRequest.prototype = { open: function (m, url) { asked.push(url); }, send: function () { this.onerror(); } };
Object.defineProperty(global, 'navigator', { configurable: true, value: { geolocation: { getCurrentPosition: function (ok) { ok({ coords: { latitude: 47.9, longitude: -122.3 } }); } } } });
global.Pebble = { addEventListener: function (n, f) { on[n] = f; }, sendAppMessage: function (m, ok) { sent.push(m); ok(); },
  subscribeToSource: function (r) {
    var sub = { r: r, open: true };
    subs.push(sub);
    if (there[r.item]) r.onData({ instances: there[r.item] }); else r.onError({ code: 'PLUGIN_UNAVAILABLE' });
    return { unsubscribe: function () { sub.open = false; } };
  } };
function pass(ms) {
  for (var end = now + ms; ;) {
    var due = timers.filter(function (t) { return t.f && t.at <= end; }).sort(function (a, b) { return a.at - b.at; })[0], f = due && due.f;
    if (!f) { now = end; return; }
    now = Math.max(now, due.at);
    due.f = null;
    f();
  }
}
function live(item) { return subs.filter(function (s) { return s.open && s.r.item === item; }); }
function gone(item) { live(item).forEach(function (s) { s.r.onError({ code: 'UNKNOWN', message: 'updated or removed; subscribe again' }); }); }
function last(key) { return sent.map(function (m) { return m[key]; }).filter(function (v) { return v !== undefined; }).pop(); }
function test(name, fn) {
  kept = {}; sent = []; on = {}; asked = []; subs = []; timers = []; now = 0; there = {};
  try { fn(); process.stdout.write('ok ' + name + '\n'); } catch (e) { failed++; process.stdout.write('not ok ' + name + '\n  ' + e.stack + '\n'); }
}

function airport(name, wind) {
  return source.instances({ here: { id: 'KPAE', faa: 'PAE', name: name, at: BEGAN / 1000, category: 'VFR', altimeter: '29.95', direction: 220, wind: wind, gust: null,
    runway: '16R', heading: 179, head: 7, cross: 6, away: null }, near: [], forecast: null }, traffic);
}
var FACE = { name: 'Test', needs: { report: true }, data: function (got) { return got.limits ? got.limits.wind : 'none'; } };

test('the airport plugin: the face goes on without it, finds it later, and stays with it through an update', function () {
  phone.run(FACE);
  on.ready();
  pass(1000);
  assert.strictEqual(sent.length, 1, 'at once, from its own source');
  assert.ok(asked.length && !last('REPORT'));
  pass(600000);
  assert.strictEqual(sent.length, 1, 'looking for it sends nothing');
  there.airport = airport('PAINE', 9);
  there.limits = source.limitInstances({ wind: '15', cross: '', gust: '' });
  pass(60000);
  assert.ok(/\tPAINE\t/.test(last('REPORT')), String(last('REPORT')));
  assert.strictEqual(last('DATA'), '15');
  var many = subs.length;
  pass(600000);
  assert.deepStrictEqual([subs.length, live('airport').length, live('limits').length], [many, 1, 1]);
  there.airport = airport('PAINE', 12);
  gone('airport');
  pass(5000);
  assert.strictEqual(last('REPORT').split('\t')[7], '12');
  assert.strictEqual(live('airport').length, 1);
});

test('once it\'s removed the face has its own again, and not the plugin\'s limits', function () {
  there.airport = airport('PAINE', 9);
  there.limits = source.limitInstances({ wind: '15', cross: '', gust: '' });
  phone.run(FACE);
  on.ready();
  pass(1000);
  assert.deepStrictEqual([last('DATA'), asked.length], ['15', 0]);
  there = {};
  gone('airport'); gone('limits');
  pass(5000);
  assert.strictEqual(last('DATA'), 'none');
  assert.ok(asked.some(function (u) { return /aviationweather/.test(u); }));
  var all = sent.length;
  pass(600000);
  assert.strictEqual(sent.length, all);
});

test('one that\'s only slow, or not allowed, isn\'t asked for again', function () {
  phone.run(FACE);
  on.ready();
  subs.forEach(function (s) { s.r.onError({ code: 'PERMISSION_DENIED' }); s.r.onError({ code: 'TIMEOUT' }); });
  var many = subs.length;
  pass(600000);
  assert.strictEqual(subs.length, many);
});

test('a complication the wearer picked stays through its plugin\'s update, and goes and comes with it', function () {
  function text(t) { return { shortText: { text: t } }; }
  there.complications = [{ properties: { category: text('x'), item: text('tide'), property: text('v'), index: { numericValue: { value: 0 } } } }];
  there.tide = [{ properties: { v: text('Low') } }];
  kept.settings = JSON.stringify({ spot1: 'picks' });
  phone.run({ name: 'Test', sections: [configs.essentials([['Top', 'date'], ['Bottom', 'event']])] });
  on.ready();
  pass(1000);
  assert.ok(/\tLow\t/.test(last('OPTIONS')));
  there.tide = [{ properties: { v: text('High') } }];
  gone('tide');
  pass(6000);
  assert.ok(/\tHigh\t/.test(last('OPTIONS')));
  there.tide = null;
  gone('tide');
  pass(6000);
  assert.ok(!/High/.test(last('OPTIONS')));
  there.tide = [{ properties: { v: text('Slack') } }];
  pass(61000);
  assert.ok(/\tSlack\t/.test(last('OPTIONS')));
  assert.strictEqual(live('tide').length, 1);
  on.webviewclosed({ response: encodeURIComponent(JSON.stringify({ spot1: 'date' })) });
});

global.setTimeout = wait;
Date.now = clock;
process.exitCode = failed ? 1 : 0;
