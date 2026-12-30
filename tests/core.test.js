// node tests/core.test.js — what the phone side shares: reports, settings, the calendar and a whole refresh.
var assert = require('assert');
var metar = require('../core/js/metar'), runways = require('../core/js/runways'), calendar = require('../core/js/calendar');
var configs = require('../core/js/config'), phone = require('../core/js/phone'), airports = require('../core/js/airport'), source = require('../core/js/source');
var failed = 0;
function test(name, fn) { try { fn(); console.log('ok ' + name); } catch (e) { failed++; console.log('not ok ' + name + '\n  ' + e.message); } }

var kept, sent, answers, asked, on, place;
global.localStorage = { getItem: function (k) { return k in kept ? kept[k] : null; }, setItem: function (k, v) { kept[k] = String(v); } };
global.XMLHttpRequest = function () {};
XMLHttpRequest.prototype = { open: function (m, url) { this.url = url; }, send: function () {
  var url = this.url, hit = Object.keys(answers).filter(function (k) { return url.indexOf(k) >= 0; })[0];
  asked.push(url);
  if (!hit) { this.onerror(); return; }
  this.status = 200;
  this.responseText = JSON.stringify(answers[hit]);
  this.onload();
} };
Object.defineProperty(global, 'navigator', { configurable: true, value: { geolocation: { getCurrentPosition: function (ok, no) {
  if (place) ok({ coords: place }); else no();
} } } });
global.Pebble = { addEventListener: function (n, f) { on[n] = f; }, sendAppMessage: function (m, ok) { sent.push(m); } };
function start(face, settings) {
  kept = settings ? { settings: JSON.stringify(settings) } : {}; sent = []; asked = []; on = {};
  phone.run(face);
  on.ready();
}

test('a long title ends in …, and isn\'t cut through an emoji', function () {
  var t = calendar.timed([{ properties: { name: { shortText: { text: new Array(35).join('x') + '🍕!!' } }, starts_at: { timestamp: { value: 1 } } } }])[0][1];
  assert.strictEqual(t, new Array(35).join('x') + '…');
});

var NOW = 1798307580;
var KPAE = { icaoId: 'KPAE', obsTime: NOW, name: 'Everett/Paine Fld, WA, US', lat: 47.92, lon: -122.28, fltCat: 'VFR', wdir: 220, wspd: 9,
  rawOb: 'METAR KPAE 261753Z 22009KT 10SM CLR 06/05 A2995 RMK AO2' };
var FIELD = { icaoId: 'KPAE', magdec: '16E', runways: [{ id: '16L/34R', dimension: '3004x75', alignment: 180 }, { id: '16R/34L', dimension: '9010x150', alignment: 179 }] };

function told(m, field) { return phone.report(airports.station(m, runways.ends(field))); }
test('a report: every field the watch reads', function () {
  assert.strictEqual(told(KPAE, FIELD), NOW + '\tKPAE\tPAE\tPAINE\tVFR\t29.95\t220\t9\t\t16R\t179\t7\t6');
  var gusty = Object.assign({}, KPAE, { wspd: 14, wgst: 22 });
  assert.strictEqual(told(gusty, FIELD).split('\t').slice(6).join(), '220,14,22,16R,179,11,14'); // across it in the gusts
  assert.strictEqual(told(Object.assign({}, KPAE, { wdir: 'VRB', wspd: 4 }), FIELD).split('\t').slice(6).join(), ',4,,,,0,4');
  assert.strictEqual(told(Object.assign({}, KPAE, { wdir: 0, wspd: 0 }), FIELD).split('\t').slice(6).join(), '0,0,,,,0,0');
  assert.strictEqual(told(KPAE, null).split('\t').slice(6).join(), '220,9,,,,,'); // runways unknown: no guess
  assert.strictEqual(phone.report(null, 'KPAE'), '0\tKPAE\tPAE');
  assert.strictEqual(phone.report(null, ''), '');
});

test('names, altimeters and categories', function () {
  assert.deepStrictEqual(['Everett/Paine Fld, WA, US', 'Seattle/Boeing Fld, WA, US', 'Seattle-Tacoma Intl, WA, US', 'Tokyo/Haneda Intl, 13, JP',
    'Boise Arpt, ID, US', ''].map(function (n) { return metar.name({ name: n }); }), ['PAINE', 'BOEING', 'SEATTLE-TACOMA', 'HANEDA', 'BOISE', '']);
  assert.deepStrictEqual(['KBOI A3008 RMK', 'RJTT Q0998 NOSIG', 'none'].map(function (r) { return metar.altimeter({ rawOb: r }); }), ['30.08', '998', '']);
  assert.strictEqual(metar.flight({ clouds: [{ cover: 'OVC', base: 800 }], visib: '10+' }), 'IFR');
  assert.deepStrictEqual(['kpae', 'PAE', ' rjtt ', 'nope!', ''].map(metar.airport), ['KPAE', 'KPAE', 'RJTT', '', '']);
});

test('the runway the wind favours is never one with a tailwind', function () {
  var ends = runways.ends(FIELD);
  for (var d = 0; d < 360; d += 5) assert.ok(runways.favoured(ends, { direction: d, speed: 20, gust: null }).head >= 0, d);
});

var FACE = { name: 'Test', sections: [{ title: 'Wind', settings: [phone.AIRPORT, configs.knots('limit', 'Limit', '')] }],
  needs: { report: true, runways: true }, data: function (got, s) { return s.limit; } };

test('the airport in the settings, or the nearest that reports', function () {
  place = { latitude: 47.6, longitude: -122.3 };
  answers = { 'metar?bbox': [Object.assign({}, KPAE, { icaoId: 'KNUW', lat: 48.35 }), KPAE], 'metar?ids=KBOI': [Object.assign({}, KPAE, { icaoId: 'KBOI' })],
    'airport?ids': [FIELD] };
  start(FACE);
  assert.strictEqual(sent[0].REPORT.split('\t')[1], 'KPAE');
  assert.strictEqual(sent[0].DATA, ''); // no limit until the wearer enters one
  start(FACE, { airport: 'KBOI', limit: '12' });
  assert.strictEqual(sent[0].REPORT.split('\t')[1], 'KBOI');
  assert.strictEqual(sent[0].DATA, '12');
});

test('no signal: the last answer stands in; with none, the watch keeps what it has', function () {
  place = { latitude: 47.6, longitude: -122.3 };
  answers = { 'metar?bbox': [KPAE], 'airport?ids': [FIELD] };
  start(FACE);
  answers = {};
  on.appmessage({ payload: { REFRESH: 1 } });
  assert.strictEqual(sent[1].REPORT, sent[0].REPORT);
  start(FACE);
  assert.ok(!('REPORT' in sent[0]));
  place = null;
  start(FACE);
  assert.ok(!('REPORT' in sent[0]));
});

test('frequent BLE nudges reuse cached weather and METAR instead of hammering upstream APIs', function () {
  var hits = 0, realOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, url) { hits++; return realOpen.call(this, m, url); };
  try {
    place = { latitude: 47.6, longitude: -122.3 };
    answers = { 'metar?bbox': [KPAE], 'airport?ids': [FIELD], 'open-meteo': { daily: { sunrise: [100], sunset: [200] } } };
    start({ name: 'Nudge', needs: { report: true, runways: true, sun: true } });
    var firstHits = hits;
    assert.ok(firstHits >= 3, 'initial load fetches METAR, runways, weather');
    on.appmessage({ payload: { REFRESH: 0 } });
    assert.strictEqual(hits, firstHits, 'immediate BLE nudge serves from cache');
    assert.strictEqual(sent.length, 2, 'watch still receives reply');
  } finally { XMLHttpRequest.prototype.open = realOpen; }
});

test('an answer that didn\'t come is asked for again soon, less and less often, until all have', function () {
  var wait = global.setTimeout, clear = global.clearTimeout, timers = {}, n = 0, after = [];
  global.setTimeout = function (f, ms) { timers[++n] = [f, ms]; return n; };
  global.clearTimeout = function (id) { delete timers[id]; };
  function due() { // the one that's waiting, if there is one
    var ids = Object.keys(timers);
    assert.ok(ids.length < 2, 'one at a time');
    if (!ids.length) return false;
    var t = timers[ids[0]];
    delete timers[ids[0]];
    after.push(t[1] / 1000);
    t[0]();
    return true;
  }
  try {
    place = { latitude: 47.6, longitude: -122.3 };
    answers = { 'metar?bbox': [KPAE] }; // the runways don't come
    start(FACE);
    assert.strictEqual(sent[0].REPORT.split('\t')[9], '');
    answers['airport?ids'] = [FIELD];
    assert.ok(due());
    assert.strictEqual(sent[1].REPORT.split('\t')[9], '16R');
    assert.ok(!due(), 'all came');
    answers = {};
    start(FACE);
    on.appmessage({ payload: { REFRESH: 0 } }); // the watch asking meanwhile takes the place of the one waiting
    after = [];
    while (due());
    assert.deepStrictEqual(after, [120, 240, 480]);
    place = null; // no position is no answer either
    start(FACE);
    assert.ok(due());
  } finally { global.setTimeout = wait; global.clearTimeout = clear; }
});

test('new settings reach the watch at once, before anything they need is fetched', function () {
  place = null; answers = {};
  start(FACE);
  sent = [];
  on.webviewclosed({ response: encodeURIComponent(JSON.stringify({ airport: 'KBOI' })) });
  assert.deepStrictEqual(sent[0], { OPTIONS: '00000' });
  assert.strictEqual(sent[1].REPORT, '0\tKBOI\tBOI');
  sent = [];
  on.webviewclosed({ response: '' }); // closed without saving
  assert.strictEqual(sent.length, 0);
});

test('settings: a limit is a whole number of knots the wearer entered, or nothing', function () {
  kept = {};
  var c = configs.config('Test', FACE.sections);
  assert.strictEqual(c.load().limit, '');
  [['12', '12'], [' 7 ', '7'], ['0', ''], ['abc', ''], ['120', ''], ['-3', '']].forEach(function (p) {
    c.save(encodeURIComponent(JSON.stringify({ airport: 'pae', limit: p[0] })));
    assert.deepStrictEqual(c.load(), { airport: 'KPAE', limit: p[1] });
  });
  assert.ok(!c.save('%7Bbroken'));
  c.note('airport', 'KPAE', { text: 'Everett' });
  var html = decodeURIComponent(c.url().split(',').slice(1).join(','));
  assert.ok(html.indexOf('Everett') > 0);
  assert.doesNotThrow(function () { new Function(html.slice(html.indexOf('<script>') + 8, html.indexOf('</script>'))); });
});

test('the watch gets the style, the icons and the spots in the order it reads them, then the face\'s own', function () {
  kept = {};
  var c = configs.config('Test', [configs.style([['one', 'One'], ['two', 'Two']]), configs.essentials([['Top', 'date'], ['Bottom', 'event']]),
    { title: 'Own', settings: [configs.choice('own', 'Own', [['a', 'A'], ['b', 'B']], { watch: true }), configs.knots('limit', 'Limit', '')] }]);
  assert.strictEqual(c.options(), '0003000');
  c.save(encodeURIComponent(JSON.stringify({ style: 'two', spot1: 'utc', spot2: 'none', icons: 'off', turns: 'hour', own: 'b' })));
  assert.strictEqual(c.options(), '1214011');
  c.save(encodeURIComponent(JSON.stringify({ style: 'gone', spot1: 7 })));
  assert.strictEqual(c.options(), '0003000');
  // The enums the digits are read as (core/c).
  var fs = require('fs'), c_of = function (n) { return fs.readFileSync(__dirname + '/../core/c/' + n, 'utf8'); };
  assert.ok(/SPOT_DATE, SPOT_UTC, SPOT_DATE_UTC, SPOT_EVENT, SPOT_NOTHING, SPOT_PICKS, SPOT_AUTO }/.test(c_of('spots.h')));
  assert.ok(/ICONS_PROBLEMS, ICONS_ALL, ICONS_OFF/.test(c_of('app.h')) && /OPT_STYLE, OPT_ICONS, OPT_SPOT_1, OPT_SPOT_2, OPT_STILL, OPT_OWN/.test(c_of('app.h')));
});

test('the calendar: the last event begun stays, all-day ones are left out, a cancelled one goes', function () {
  kept = {};
  var push, ev = function (t, name, all) { return { properties: { name: { shortText: { text: name } }, starts_at: { timestamp: { value: t } }, ends_at: { timestamp: { value: t + 60 } }, all_day: { boolean: { value: !!all } } } }; };
  Pebble.subscribeToSource = function (s) { push = s.onData; };
  calendar.subscribe(function () {});
  assert.strictEqual(calendar.list(100), null);
  push({ instances: [ev(500, 'Later'), ev(200, 'Coffee'), ev(150, 'Birthday', true)] });
  assert.deepStrictEqual(calendar.list(100), [[200, 'Coffee', 260], [500, 'Later', 560]]);
  push({ instances: [ev(500, 'Later')] }); // over, so the source drops it
  assert.deepStrictEqual(calendar.list(300), [[200, 'Coffee', 260], [500, 'Later', 560]]);
  assert.deepStrictEqual(calendar.list(600), [[500, 'Later', 560]]);
  push({ instances: [ev(900, 'Dinner')] });
  assert.deepStrictEqual(calendar.list(700), [[500, 'Later', 560], [900, 'Dinner', 960]]);
  push({ instances: [] });
  assert.deepStrictEqual(calendar.list(1000), [[500, 'Later', 560]]);
  delete Pebble.subscribeToSource;
});

test('a message that fails goes again, but never over a newer one, and nothing only it had is lost', function () {
  var wait = global.setTimeout, timers = [], tries = [], change, large = null, data = '1';
  var FED = { name: 'Fed', live: function (f) { change = f; }, data: function () { return data; }, large: function () { return large; } };
  function due() { var t = timers; timers = []; t.forEach(function (f) { f(); }); } // with nothing passed on, as some phone apps do
  function last() { return tries[tries.length - 1]; }
  function keys(m) { return Object.keys(m.msg).sort().join(); }
  var send = Pebble.sendAppMessage;
  global.setTimeout = function (f) { return timers.push(f); };
  Pebble.sendAppMessage = function (msg, ok, no) { tries.push({ msg: msg, ok: ok, no: no }); };
  function list(id) { large = { id: id, bytes: [id] }; data = String(id); change('card', id); due(); }
  try {
    start(FED);
    last().ok();
    list(7); // the old list
    var old = last();
    list(8); // a newer one goes out before the old is given up
    var now = last();
    now.ok();
    tries = [];
    old.no();
    due();
    assert.deepStrictEqual(tries, [], 'the old isn\'t sent again');
    data = '9'; // only the data is new: the watch has the list
    change('x', 1);
    due();
    assert.strictEqual(keys(last()), 'DATA,OPTIONS');
    last().ok();

    list(10);
    old = last();
    old.no(); // though it did arrive
    list(8);
    assert.deepStrictEqual(last().msg.LARGE, [8], 'back to the one before is said, as the watch may have the other');
    last().ok();

    list(11);
    old = last();
    large = null; // the newer has none
    data = '12';
    change('x', 2);
    due();
    last().ok();
    old.no();
    due();
    assert.deepStrictEqual(last().msg, { LARGE: [11] }, 'what only the old one had goes, and just that');
    tries = [last()];
    last().no();
    due();
    assert.deepStrictEqual([tries.length, last().msg], [2, { LARGE: [11] }]);
    last().no();
    tries = [];
    due();
    assert.deepStrictEqual(tries, [], 'three times at most');

    on.webviewclosed({ response: encodeURIComponent('{}') });
    var set = tries[0];
    assert.deepStrictEqual(Object.keys(set.msg), ['OPTIONS']);
    set.no();
    tries = [];
    due();
    assert.deepStrictEqual(tries, [], 'the settings went with what followed them');
  } finally { global.setTimeout = wait; Pebble.sendAppMessage = send; }
});

test('the wearer\'s picks: in order, the next for one that can\'t be shown, and what was shown until they answer', function () {
  var wait = global.setTimeout, timers = [], was = Pebble.subscribeToSource, subs = {}, ended = 0, FED = { name: 'Fed', sections: [configs.essentials([['Top', 'date'], ['Bottom', 'event']])] };
  function pick(item, property, index) { return { properties: { category: { shortText: { text: 'x' } }, item: { shortText: { text: item } }, property: { shortText: { text: property } }, index: { numericValue: { value: index || 0 } } } }; }
  function give(item, props) { subs[item].onData({ validUntilMs: 0, instances: props }); }
  function text(t) { return { properties: { v: { shortText: { text: t } } } }; }
  function options() { due(); return sent[sent.length - 1].OPTIONS.split('\t').filter(function (f, i) { return i !== 1; }); }
  function due() { var t = timers; timers = []; t.forEach(function (f) { if (f) f(); }); }
  function save(a, b) { on.webviewclosed({ response: encodeURIComponent(JSON.stringify({ spot1: a, spot2: b })) }); }
  global.setTimeout = function (f, ms) { return ms > 1000 ? 0 : timers.push(f); };
  Pebble.subscribeToSource = function (r) { subs[r.item] = r; return { unsubscribe: function () { ended++; } }; };
  try {
    start(FED);
    assert.strictEqual(subs.complications, undefined, 'nobody picked that');
    assert.deepStrictEqual(options(), ['00030']);
    save('picks', 'picks');
    assert.deepStrictEqual(options(), ['00550']);
    subs.complications.onData({ instances: [pick('a', 'v'), pick('b', 'v', 1), pick('c', 'v'), pick('d', 'v')] });
    give('b', [text('no'), text('Second')]);
    assert.strictEqual(subs.b.limit, 2);
    assert.deepStrictEqual(options(), ['00550'], 'the first may still come');
    subs.a.onError({ code: 'PERMISSION_DENIED' });
    give('c', [{ properties: { v: { timestamp: { value: 1700000000 } } } }]);
    assert.deepStrictEqual(options(), ['00550', 'Second', '\u00011700000000']);
    give('a', [text('First\tand\nforemost')]);
    subs.a.onError({ code: 'TIMEOUT' });
    assert.deepStrictEqual(options(), ['00550', 'First and foremost', 'Second']);
    save('date', 'picks');
    assert.deepStrictEqual(options(), ['00050', '', 'First and foremost']);
    subs.complications.onData({ instances: [pick('e', 'v')] });
    assert.deepStrictEqual([ended, options()], [4, ['00050', '', 'First and foremost']], 'until the new one answers');
    give('e', []);
    assert.deepStrictEqual(options(), ['00050'], 'nothing there');
    subs.complications.onData({ instances: [pick('f', 'v')] });
    subs.f.onData({ validUntilMs: Date.now() + 1000, instances: [text('Brief')] });
    subs.complications.onData({ instances: [pick('f', 'v'), pick('g', 'v')] });
    subs.f.onData({ validUntilMs: Date.now() + 1000, instances: [text('Brief')] });
    give('g', [text('Lasting')]);
    assert.deepStrictEqual(options(), ['00050', '', 'Brief']);
    var clock = Date.now, later = 2 * 3600e3;
    Date.now = function () { return clock() + later; };
    try {
      on.appmessage({ payload: { REFRESH: 0 } });
      assert.deepStrictEqual(options(), ['00050', '', 'Lasting'], 'what has no end stands, what has one goes');
      subs.g.onError({ code: 'TIMEOUT' });
      later *= 2;
      on.appmessage({ payload: { REFRESH: 0 } });
      assert.deepStrictEqual(options(), ['00050'], 'but not for ever without an answer');
    } finally { Date.now = clock; }
    save('date', 'event');
    assert.deepStrictEqual(options(), ['00030']);
  } finally { global.setTimeout = wait; Pebble.subscribeToSource = was; if (!was) delete Pebble.subscribeToSource; }
});

test('a pick as a line of text, whichever shapes it has', function () {
  var words = require('../core/js/picks').words;
  assert.deepStrictEqual([undefined, {}, { shortText: { text: '72°F' }, numericValue: { value: 72, unit: '°F' } }, { shortText: { text: 'Cloudy' }, longText: { text: 'Partly cloudy' } },
    { shortText: { text: 'Rain' }, longText: { text: 'Rain on and off through the afternoon' } }, { numericValue: { value: 64.04, unit: '%' } }, { numericValue: { value: 0, unit: 'kg' } },
    { boolean: { value: false } }, { timestamp: { value: 1700000000.5 }, shortText: { text: '14:00' } }, { icon: {} }].map(function (p) { return words(p); }),
  ['', '', '72°F', 'Cloudy', 'Rain', '64%', '0 kg', 'Off', '\u00011700000000', '']);
  // A bare number says what it's of; a time, what of, unless it's a whole day; a name is itself.
  assert.deepStrictEqual([[{ shortText: { text: '85%' }, numericValue: { value: 85, unit: '%' } }, 'battery_level'], [{ shortText: { text: '3' }, numericValue: { value: 3 } }, 'uv_index'],
    [{ numericValue: { value: 80, unit: '%' } }, 'humidity', 'Everett'], [{ shortText: { text: '42°F' }, numericValue: { value: 42, unit: '°F' } }, 'temperature', 'Everett'],
    [{ shortText: { text: '09:00' }, timestamp: { value: 1700000000 } }, 'starts_at', 'Coffee\twith Ana'], [{ shortText: { text: 'All day' }, timestamp: { value: 1700000000 } }, 'starts_at', 'Holiday'],
    [{ shortText: { text: 'Coffee' } }, 'name', 'Coffee'], [{ shortText: { text: '16R' } }, 'runway']].map(function (p) { return words.apply(null, p); }),
  ['85% phone', '3 UV', '80% humidity', '42°F', '\u00011700000000 Coffee with Ana', 'All day Holiday', 'Coffee', '16R']);
  var emoji = words({ longText: { text: new Array(40).join('\ud83d\ude80') } });
  assert.strictEqual(emoji, new Array(16).join('\ud83d\ude80'));
});

test('a face that follows the wearer finds the airport itself, whatever the plugin says', function () {
  var was = Pebble.subscribeToSource, subs = [];
  Pebble.subscribeToSource = function (r) { subs.push(r.category); return { unsubscribe: function () {} }; };
  try {
    start(Object.assign({ place: function (at, live, get, done) { done(null); } }, FACE));
    assert.deepStrictEqual([subs.indexOf('aviation'), sent.length], [-1, 1]);
    start(FACE);
    assert.ok(subs.indexOf('aviation') >= 0);
  } finally { if (was) Pebble.subscribeToSource = was; else delete Pebble.subscribeToSource; }
});

test('the airport plugin never answers: the face goes on without it', function () {
  var wait = global.setTimeout, timers = [], was = Pebble.subscribeToSource;
  global.setTimeout = function (f) { return timers.push(f); };
  Pebble.subscribeToSource = function () {};
  try {
    start(FACE);
    assert.strictEqual(sent.length, 0);
    timers.forEach(function (f) { f(); });
    assert.strictEqual(sent.length, 1);
  } finally { global.setTimeout = wait; if (was) Pebble.subscribeToSource = was; else delete Pebble.subscribeToSource; }
});

process.exit(failed ? 1 : 0);
