// node tests/zulu.test.js — the Date and Zulu plugin: what it writes at any time, for every setting, and when it answers.
process.env.TZ = 'America/Los_Angeles';
var assert = require('assert');
var clock = require('../core/js/clock'), P = '../plugins/zulu/src/plugin/', page = require(P + 'settings'), zones = require(P + 'zones');
var declared = require('../plugins/zulu/package.json').pebble.plugin.sources, failed = 0, kept = {}, on = {}, now = 0, timers = [], real = Date.now;
function test(name, fn) { try { kept = {}; fn(); console.log('ok ' + name); } catch (e) { failed++; process.exitCode = 1; console.log('not ok ' + name + '\n  ' + e.stack); } finally { Date.now = real; } }
global.localStorage = { getItem: function (k) { return k in kept ? kept[k] : null; }, setItem: function (k, v) { kept[k] = String(v); } };
global.Pebble = { registerSourceHandler: function (f) { on.source = f; }, registerConfigHandler: function (f) { on.config = f; }, refreshSources: function (s) { on.stale = s; } };
global.setTimeout = function (f, ms) { timers.push([f, ms]); };
require(P + 'index');

function at(iso) { return Date.parse(iso) / 1000; }
function says(settings, iso, item) {
  kept.settings = JSON.stringify(settings);
  return clock.say(page.formats(page.settings().load(), at(iso))[item || 'date_and_zulu'], at(iso));
}
function ask(item, first, ms) {
  var got;
  timers = [];
  Date.now = function () { return ms; };
  on.source({ category: 'clock', item: item, first: first }, { data: function (d) { got = d; }, error: function (c) { got = c; } });
  if (timers.length) { ms += timers[0][1]; timers[0][0](); }
  return { got: got, at: ms, text: got.instances && got.instances[0].properties.date_and_zulu.shortText.text };
}

test('the looks that are ready', function () {
  var t = '2026-12-28T22:05:00Z';
  assert.deepStrictEqual(['day', 'month', 'group', 'first'].map(function (l) { return says({ look: l }, t); }),
    ['MON 28 \u00b7 22:05Z', '28 DEC 2205Z', '282205Z', '22:05Z \u00b7 MON 28']);
  assert.deepStrictEqual(['zulu', 'zulu_short', 'date'].map(function (i) { return says({}, t, i); }), ['22:05Z', '2205Z', 'MON 28']);
  assert.strictEqual(says({ look: 'group' }, t, 'date'), 'MON 28');
});
test('another day in UTC is marked, and a date in UTC is that day', function () {
  assert.strictEqual(says({}, '2027-01-01T01:05:00Z'), 'THU 31 \u00b7 01:05Z+1');
  assert.strictEqual(says({ next: 'no' }, '2027-01-01T01:05:00Z'), 'THU 31 \u00b7 01:05Z');
  assert.strictEqual(says({ whose: 'utc' }, '2027-01-01T01:05:00Z'), 'FRI 01 \u00b7 01:05Z');
  assert.strictEqual(says({ look: 'group' }, '2027-01-01T01:05:00Z'), '010105Z', 'a date-time group is all in UTC');
  assert.strictEqual(says({ look: 'month' }, '2027-01-01T07:59:59Z'), '31 DEC 0759Z+1');
  assert.strictEqual(says({ look: 'month' }, '2027-01-01T08:00:00Z'), '01 JAN 0800Z');
});
test('one\'s own', function () {
  var t = '2026-12-07T09:05:00Z';
  function own(more) { return says(Object.assign({ look: 'own' }, more), t); }
  assert.strictEqual(own({}), 'MON 07 DEC \u00b7 09:05Z');
  assert.strictEqual(own({ first: 'month', year: 'long', weekday: 'no', between: 'slash', mark: 'utc' }), 'DEC 07 2026 / 09:05 UTC');
  assert.strictEqual(own({ month: 'number', year: 'short' }), 'MON 07/12/26 \u00b7 09:05Z');
  assert.strictEqual(own({ month: 'number', first: 'month', weekday: 'no' }), '12/07 \u00b7 09:05Z');
  assert.strictEqual(own({ month: 'none', weekday: 'no', order: 'time', colon: 'no', mark: 'none', between: 'space' }), '0905 07');
  assert.strictEqual(own({ language: 'it', capitals: 'no' }), 'Lun 07 Dic \u00b7 09:05Z');
});
test('every choice there is gives a format the watch takes: short, and none of what separates its fields', function () {
  var all = [].concat.apply([], page.settings().shown().sections.map(function (s) { return s.settings; })), n = 0, zone = 'none', label = '';
  function each(i, v) {
    if (i === all.length) {
      var f = page.formats(v, at('2026-12-28T22:05:00Z'));
      n++;
      Object.keys(f).forEach(function (k) {
        assert.ok(/^U?I?;((L|-?\d+(>\d+>-?\d+)?):[^|]*\|?)+$/.test(f[k]) && !/[\t\n]/.test(f[k]) && Buffer.byteLength(f[k]) <= 60, f[k]);
        assert.ok(clock.say(f[k], at('2026-12-28T22:05:00Z')).length <= 28);
      });
      return;
    }
    var s = all[i], few = s.id === 'zone' ? [zone] : s.id === 'label' ? [label] : s.options.map(function (o) { return o.id; });
    few.forEach(function (o) { var w = Object.assign({}, v); w[s.id] = o; if (v.look && v.look !== 'own' && ['order', 'weekday', 'month', 'first', 'year', 'between', 'colon', 'mark'].indexOf(s.id) >= 0 && o !== few[0]) return; each(i + 1, w); });
  }
  each(0, {});
  zone = 'LON';
  label = 'S\u00e3o P.';
  all = all.filter(function (s) { return ['whose', 'next', 'capitals', 'language', 'zone', 'label'].indexOf(s.id) >= 0; });
  each(0, { look: 'day' });
  assert.ok(n > 10000, n + '');
});
test('another place, through its changes of time', function () {
  assert.strictEqual(says({ zone: 'TYO' }, '2026-12-28T22:05:00Z', 'other_zone'), 'TYO 07:05+1');
  assert.strictEqual(says({ zone: 'KTM', label: 'Nepal ' }, '2026-12-28T22:05:00Z', 'other_zone'), 'NEPAL 03:50+1');
  assert.ok(!page.formats({ look: 'day', zone: 'none' }, 1.8e9).other_zone, 'none picked');
});
test('a format goes on being right through a change, with nothing new from the phone', function () {
  zones.PLACES.forEach(function (p) {
    var from = at('2026-12-28T12:00:00Z'), f = ';' + zones.format(p[2], from) + ':%H:%M', change = Number(f.split('>')[1]) || from;
    for (var t = change - 7200; t <= change + 7200; t += 60) {
      var o = zones.offset(p[2], t), d = new Date((t + o * 60) * 1000).toISOString().slice(11, 16);
      assert.strictEqual(clock.say(f, t), d, p[1] + ' ' + new Date(t * 1000).toISOString());
    }
  });
});
test('it answers as a minute begins, or at once when it\'s asked first or long before', function () {
  var t = Date.parse('2026-12-28T22:05:00Z');
  assert.deepStrictEqual([ask('now', true, t + 55000).at, ask('now', false, t + 41000).at], [t + 55000, t + 41000]);
  for (var s = 42; s < 60; s++) {
    var a = ask('now', false, t + s * 1000);
    assert.ok(a.at >= t + 60000 && a.at < t + 60100);
    assert.strictEqual(a.text, 'MON 28 \u00b7 22:06Z');
    assert.strictEqual(a.got.validUntilMs, t + 120000);
  }
  assert.strictEqual(ask('format', false, t + 50000).text, 'U;L:%a %d \u00b7 |0:%H:%MZ%+');
  assert.strictEqual(ask('elsewhen', true, t).got, 'PLUGIN_UNAVAILABLE');
});
test('asked as Pebble asks, it\'s late only at the start, and then twice a minute is enough', function () {
  var every = declared[0].suggestedRefreshIntervalSec * 1000, t = Date.parse('2026-12-28T22:05:00Z');
  for (var start = 0; start < 60000; start += 500) {
    var ms = t + start, first = true, shown = [], n = 0;
    for (; ms < t + 20 * 60000; n++) {
      var a = ask('now', first, ms + 150); // to start it
      first = false;
      shown.push([a.at, Math.floor(a.at / 60000)]);
      ms = a.at + every;
    }
    var late = shown.map(function (x, i) { return i && x[1] !== shown[i - 1][1] ? x[0] % 60000 : 0; });
    assert.ok(Math.max.apply(null, late) <= every + 200, String(Math.max.apply(null, late)));
    assert.ok(Math.max.apply(null, late.slice(8)) < 100, start + ': ' + late.join());
    assert.ok(n <= 44, String(n));
  }
});
test('the page: what\'s on it now is written as it would be, and saving has everyone read it again', function () {
  function tell(m) { var r; on.config(m, function (x) { r = x; }); return r; }
  Date.now = function () { return at('2026-12-28T22:05:00Z') * 1000; };
  assert.ok(tell({}).sections[0].live);
  assert.strictEqual(tell({}).sections[0].text.split('\n')[0], 'date and zulu: MON 28 \u00b7 22:05Z');
  var draft = tell({ draft: Object.assign(tell({}).values, { look: 'first', capitals: 'no', zone: 'TYO' }) });
  assert.ok(/^date and zulu: 22:05Z \u00b7 Mon 28\n[^]*other zone: TYO 07:05\+1$/.test(draft.sections[0].text), draft.sections[0].text);
  assert.strictEqual(draft.sections[1].settings[0].options[1].name, '28 Dec 2205Z');
  assert.strictEqual(tell({}).values.look, 'day', 'a draft isn\'t saved');
  assert.strictEqual(tell({ save: { look: 'group' } }).values.look, 'group');
  assert.deepStrictEqual(on.stale, ['clock/now', 'clock/format']);
});
test('it says it offers what it does', function () {
  kept.settings = JSON.stringify({ zone: 'ROM' });
  declared.forEach(function (s) { assert.deepStrictEqual(Object.keys(s.properties).sort(), Object.keys(page.formats(page.settings().load(), 1.8e9)).sort()); });
});
