// node tests/words.test.js [list] — La lancetta's words: three weeks of each style that chooses, with the same events every week.
// `list` prints Coniugazione's.
var assert = require('assert');
var kept = {}; global.localStorage = { getItem: function (k) { return k in kept ? kept[k] : null; }, setItem: function (k, v) { kept[k] = String(v); } };
var words = require('../faces/lancetta/src/pkjs/words'), decks = require('../faces/lancetta/src/pkjs/decks'), failed = 0;
process.env.TZ = 'America/Los_Angeles';
var HOUR = 3600, DAY = 24 * HOUR, FROM = new Date(2026, 9, 5).getTime() / 1000, DAYS = 21; // a Monday
function test(name, fn) { try { fn(); console.log('ok ' + name); } catch (e) { failed++; console.log('not ok ' + name + '\n  ' + e.message); } }

function events(now) {
  var out = [];
  for (var d = 0; d < DAYS + 2; d++) {
    if (d % 7 === 5) out.push([FROM + d * DAY + 14 * HOUR, 'Flight lesson', FROM + d * DAY + 16 * HOUR]);
    if (d % 7 === 2) out.push([FROM + d * DAY + 19.5 * HOUR, 'Dinner with Sam', FROM + d * DAY + 21 * HOUR]);
  }
  return out.filter(function (e) { return e[0] > now - 4 * HOUR && e[0] < now + 2 * DAY; });
}
function weather(now) {
  var h = { time: [], weather_code: [], temperature_2m: [], is_day: [] };
  for (var t = Math.floor(now / HOUR) * HOUR; t < now + 2 * DAY; t += HOUR) {
    h.time.push(t); h.weather_code.push(Math.floor(t / DAY) % 3 ? 2 : 61); h.temperature_2m.push(14); h.is_day.push(1);
  }
  return { latitude: 47, hourly: h };
}
function weeks(style) {
  var shown = [];
  for (var now = FROM + 60; now < FROM + DAYS * DAY; now += HOUR / 2) {
    var parts = words.plan(style, weather(now), events(now), now).split('\t');
    assert.ok(parts.join('').length < 255 && parts[1].length >= 72);
    assert.strictEqual(Number(parts[0].slice(style.length)), Math.floor(now / HOUR) * HOUR);
    var is = parts[1].slice(0, 2);
    if ((now - 60 - FROM) % HOUR) assert.strictEqual(is, shown[shown.length - 1].word, 'the same all hour');
    else shown.push({ at: now - 60, word: is });
  }
  return shown;
}
function during(shown, day, from, to) {
  return shown.filter(function (s) { return s.at >= FROM + day * DAY + from * HOUR && s.at < FROM + day * DAY + to * HOUR; }).map(function (s) { return s.word; });
}

Object.keys(decks).forEach(function (style) {
  test(style + ': words for what\'s on, fresh each week', function () {
    var shown = weeks(style), all = decks[style][''].split(' '), fly = (decks[style].volo || decks[style]['']).split(' ');
    for (var i = 1; i < shown.length; i++) assert.notStrictEqual(shown[i].word, shown[i - 1].word, 'twice running');
    var lessons = [5, 12, 19].map(function (d) { return during(shown, d, 11, 16); });
    lessons.forEach(function (l) { l.forEach(function (w) { assert.ok(fly.indexOf(w) >= 0, w); }); });
    if (fly.length > 9) assert.notStrictEqual(lessons[0].join(), lessons[1].join());
    var seen = shown.map(function (s) { return s.word; }).filter(function (w, i, a) { return a.indexOf(w) === i; });
    assert.ok(seen.length > all.length * 0.9, seen.length + ' of ' + all.length);
    if (process.argv[2] === 'list' && style === 'coniugazione') {
      var verbs = require('fs').readFileSync(__dirname + '/../faces/lancetta/src/c/coniugazione.c', 'utf8').match(/^ {2}"\w+(?=\|)/mg);
      shown.forEach(function (s) { console.log(new Date(s.at * 1000).toString().slice(0, 21), verbs[parseInt(s.word, 36)].slice(3)); });
    }
  });
});
test('a style goes on with its own decks', function () {
  kept = {};
  var a = words.plan('carta', null, [], FROM); words.plan('mercato', null, [], FROM);
  assert.strictEqual(words.plan('carta', null, [], FROM), a);
});
process.exitCode = failed ? 1 : 0;
