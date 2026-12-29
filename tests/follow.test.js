// node tests/follow.test.js — a face and the plugins the wearer may have: there from the start, missing, added later, updated, removed.
var assert = require('assert');
var cards = require('../core/js/cards'), configs = require('../core/js/config'), phone = require('../core/js/phone'), source = require('../core/js/source'), traffic = require('../core/js/traffic');
var failed = 0;

var kept, sent, on, asked, subs, timers, now, there; // `there`: what each source answers, by its item; `now` in ms since it began
var wait = global.setTimeout, clock = Date.now, BEGAN = 1798307580000;
global.setTimeout = function (f, ms) { timers.push({ f: f, at: now + (ms || 0) }); return timers.length; };
global.clearTimeout = function (n) { if (timers[n - 1]) timers[n - 1].f = null; };
Date.now = function () { return BEGAN + now; };
console.log = function () {};
global.localStorage = { getItem: function (k) { return k in kept ? kept[k] : null; }, setItem: function (k, v) { kept[k] = String(v); } };
global.XMLHttpRequest = function () {};
XMLHttpRequest.prototype = { open: function (m, url) { asked.push(url); }, send: function () { this.status = 200; this.responseText = '[]'; this.onload(); } }; // no reports round there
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

function field(t) { return { shortText: { text: t } }; }
function slot(category, item, property) { return { properties: { category: field(category), item: field(item), property: field(property), index: { numericValue: { value: 0 } } } }; }
var SPOTS = { name: 'Test', sections: [configs.essentials([['Top', 'date'], ['Bottom', 'event']])] };

test('a spot that picks for itself gets what it shows otherwise, how near an event is and the cards due, as they come and go', function () {
  function due(n) { return cards.instances(cards.DUE, { at: BEGAN / 1000, decks: [{ name: 'Italiano', due: n }, { name: 'Birds', due: 0 }] }); }
  kept.settings = JSON.stringify({ spot1: 'auto', spot2: 'event' });
  phone.run(SPOTS);
  on.ready();
  pass(1000);
  assert.strictEqual(last('OPTIONS'), '00630\t0\t\t\t223', 'without Card Review');
  there.due = due(12);
  pass(6000);
  var until = String(BEGAN / 1000 + 3600);
  assert.deepStrictEqual(last('OPTIONS').split('\t').slice(4).map(function (f, i) { return i === 1 ? Math.abs(f - until) < 10 : f; }), ['223', true, '12']);
  live('due')[0].r.onData({ instances: due(1) });
  pass(1000);
  assert.ok(/\t1$/.test(last('OPTIONS')));
  live('due')[0].r.onError({ code: 'TIMEOUT' });
  pass(1000);
  assert.ok(/\t1$/.test(last('OPTIONS')), 'late isn\'t gone');
  pass(20 * 60000);
  live('due')[0].r.onData({ instances: due(1) });
  pass(50 * 60000);
  on.appmessage({ payload: { REFRESH: 0 } });
  pass(20000);
  assert.ok(Number(last('OPTIONS').split('\t')[5]) > (BEGAN + now) / 1000 + 3000, 'the same number, for as long as the phone has it');
  live('due')[0].r.onData({ instances: due(0) });
  pass(1000);
  assert.strictEqual(last('OPTIONS'), '00630\t0\t\t\t223');
  on.webviewclosed({ response: encodeURIComponent(JSON.stringify({ spot1: 'auto', else1: 'utc', spot2: 'auto', else2: 'none', near: '12' })) });
  assert.strictEqual(last('OPTIONS'), '00660\t0\t\t\t1412');
  function saves(v) { on.webviewclosed({ response: encodeURIComponent(JSON.stringify(v)) }); return last('OPTIONS'); }
  assert.strictEqual(saves({ spot1: 'date', spot2: 'event' }), '00030', 'the next event, however far, until the wearer says');
  assert.strictEqual(saves({ spot1: 'date', spot2: 'event', near: '1' }), '00030', 'what Automatic had doesn\'t count');
  assert.strictEqual(saves({ spot1: 'date', spot2: 'event', ahead: '6' }), '00030\t0\t\t\t22,6');
  assert.strictEqual(saves({ spot1: 'auto', spot2: 'event', ahead: '6', near: '1' }), '00630\t0\t\t\t226,6', 'and then it goes for both');
  assert.strictEqual(saves({ spot1: 'auto', spot2: 'event', near: '1' }), '00630\t0\t\t\t221');
  assert.strictEqual(saves({ spot1: 'auto', spot2: 'date', ahead: '6', near: '1' }), '00600\t0\t\t\t221', 'none is set to it');
  assert.deepStrictEqual([{ spot1: 'date', spot2: 'event', ahead: '24', near: '1' }, { spot1: 'auto', spot2: 'event', ahead: '6', near: '1' }, { spot1: 'auto', spot2: 'date', near: '1' }, { spot1: 'date' }].map(configs.near),
    ['', '6', '1', '']);
  on.webviewclosed({ response: encodeURIComponent(JSON.stringify({ spot1: 'date', spot2: 'date' })) });
  assert.strictEqual(last('OPTIONS'), '00000');
});

test('otherwise the wearer\'s own picks, each spot the next; and the settings say which this face may not read', function () {
  there.complications = [slot('weather', 'location', 'temperature'), slot('phone', 'phone_state', 'battery_level'), slot('calendar', 'event', 'starts_at')];
  there.phone_state = [{ properties: { battery_level: { shortText: { text: '85%' }, numericValue: { value: 85, unit: '%' } } } }];
  there.event = [{ properties: { name: field('Coffee'), starts_at: { shortText: { text: '09:00' }, timestamp: { value: BEGAN / 1000 + 600 } } } }];
  kept.settings = JSON.stringify({ spot1: 'auto', else1: 'picks', spot2: 'picks' });
  ['picks', 'phone'].forEach(function (f) { delete require.cache[require.resolve('../core/js/' + f)]; }); // it follows them once
  require('../core/js/phone').run(SPOTS);
  on.ready();
  live('location')[0].r.onError({ code: 'PERMISSION_DENIED' });
  pass(1000);
  assert.deepStrictEqual(last('OPTIONS').split('\t').slice(2, 5), ['85% phone', '\u0001' + (BEGAN / 1000 + 600) + ' Coffee', '523']);
  var c = configs.config('Test', SPOTS.sections), shown = c.shown().sections[0].settings;
  ['else1', 'spot2'].forEach(function (id) {
    assert.deepStrictEqual(shown.filter(function (s) { return s.id === id; })[0].note, { value: 'picks', text: 'This face may not read temperature', warn: true });
  });
  live('location')[0].r.onData({ instances: [{ properties: { temperature: field('42\u00b0F') } }] });
  pass(1000);
  assert.deepStrictEqual(last('OPTIONS').split('\t').slice(2, 4), ['42\u00b0F', '85% phone']);
  shown = c.shown().sections[0].settings;
  assert.ok(!shown.some(function (s) { return s.note && s.note.text; }));
});

test('the date and UTC as the wearer has them in the plugin: as a format, for the watch\'s own clock, and gone with it', function () {
  function fresh() { ['picks', 'phone'].forEach(function (f) { delete require.cache[require.resolve('../core/js/' + f)]; }); return require('../core/js/phone'); }
  var DATED = 'U;L:%a %d \u00b7 |0:%H:%MZ%+';
  kept.settings = JSON.stringify({ spot1: 'auto', spot2: 'picks' });
  there.complications = [slot('clock', 'now', 'other_zone')];
  there.format = [{ properties: { date_and_zulu: field(DATED), other_zone: field('U;540:TYO %H:%M%+') } }];
  fresh().run(SPOTS);
  on.ready();
  pass(1000);
  assert.deepStrictEqual(last('OPTIONS').split('\t').slice(2), ['', '\u0002U;540:TYO %H:%M%+', '223', '0', '', DATED]);
  assert.strictEqual(live('now').length, 0, 'never the text of a minute');
  there.due = cards.instances(cards.DUE, { at: 1, decks: [{ name: 'Birds', due: 7 }] });
  pass(70000);
  assert.deepStrictEqual(last('OPTIONS').split('\t').slice(6), ['7', DATED]);
  delete there.format;
  gone('format');
  pass(200000);
  assert.strictEqual(last('OPTIONS').split('\t').length, 7, 'the watch\'s own again');
  assert.ok(Buffer.byteLength(last('OPTIONS')) < 256);
});

global.setTimeout = wait;
Date.now = clock;
process.exitCode = failed ? 1 : 0;
