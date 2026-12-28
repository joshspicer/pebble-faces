// The weather at a chart's airports, for its colors, its ripples and its plane: each airport's flight category and the wind nearest the
// chart's middle, from the aviationweather.gov Data API, asked for no more often than reports come. And the sun's day there.
var daylight = require('./core/daylight');
var metar = require('./core/metar');
var runways = require('./core/runways');
var schedule = require('./core/schedule');

var REPORTS = 'https://aviationweather.gov/api/data/metar?format=json&ids=';
var ASK = 8 * 60;             // seconds an answer does for
var FRESH = 75 * 60;          // that a report stands for now, as on the watch (core/c/data.h)
var STEP = 5 * 60;            // how old one is goes in these, a digit in base 36
var DAYS = 3;                 // of the sun's

var kept = {};                // by airport, { asked, report }

function digits(n, wide) { return ('000' + Math.round(n)).slice(-wide); }

// "WIND\tAIRPORTS" as faces/sectional/src/c/life.h reads them: the wind as three digits it's from, two of knots, and its report's age;
// and for each airport its category's first letter and its report's age, or "--" for no report.
function said(ports, now) {
  function fresh(id) { var r = kept[id] && kept[id].report; return r && now - r.obsTime < FRESH ? r : null; }
  function age(r) { return Math.max(0, Math.floor((now - r.obsTime) / STEP)).toString(36); }
  var windy = ports.filter(function (p) { var r = fresh(p[0]), w = r && runways.wind(r); return w && (w.speed === 0 || w.direction !== null); })
    .sort(function (a, b) { return Math.hypot(a[1] - 0.5, a[2] - 0.5) - Math.hypot(b[1] - 0.5, b[2] - 0.5); })[0];
  var wind = windy && runways.wind(kept[windy[0]].report);
  return (wind && wind.speed ? digits(wind.direction % 360, 3) + digits(Math.min(99, wind.speed), 2) + age(kept[windy[0]].report) : '') + '\t' +
    ports.map(function (p) { var r = fresh(p[0]), c = r && metar.flight(r); return c ? c.charAt(0) + age(r) : '--'; }).join('');
}

// Gives done(that) for a chart's airports (chart.js build), asking for the reports that are due.
function weather(get, ports, now, done) {
  var ids = ports.map(function (p) { return p[0]; });
  if (!ids.length || ids.every(function (id) { return kept[id] && now - kept[id].asked < ASK; })) { done(said(ports, now)); return; }
  get(REPORTS + ids.join(','), false, function (text) {
    var list = null;
    try { list = JSON.parse(text); } catch (e) { /* none came */ }
    if (list) {
      ids.forEach(function (id) { kept[id] = { asked: now, report: (kept[id] || {}).report }; });
      list.forEach(function (m) { if (kept[m.icaoId]) kept[m.icaoId].report = m; });
    }
    done(said(ports, now));
  });
}

// The sunrises and sunsets at a place, for SUN (core/c/data.h).
function sun(at, now) { return schedule.encode(daylight.events(at.lat, at.lon, now, DAYS)); }

module.exports = { weather: weather, sun: sun };
