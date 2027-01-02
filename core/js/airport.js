// An airport's weather: what its report says, the worst its forecast gives for each hour, and the reports round it. From the
// aviationweather.gov Data API (aviationweather.gov/data/api). The faces and the plugin (plugins/airport) both get it here.
//
// A place is { here: station, near: [stations, the nearest first], forecast }.
// A station is { id, faa, name, at (unix s), category, altimeter, direction (degrees true; null: variable), wind (kt; null: not
//   given), gust (null: none), runway, heading, head, cross (kt on the runway it favours; null: its runways aren't known), away (NM) }.
// One that's asked for with limits is also { low: { visibility, ceiling, cover } }, how far it's under each, 0 to 3, and what
//   the ceiling is (metar.js).
// A forecast is { issued, start (unix s), wind, cross, gust }, the last three the worst of each hour from start: the steady wind,
//   the wind across the runway it favours, gusts and all, and how far the gusts are over the steady wind.
var metar = require('./metar');
var runways = require('./runways');

var API = 'https://aviationweather.gov/api/data/';
var LOOK = 0.8;                 // degrees each way to look for the nearest airport
var ROUND = 25;                 // NM: what's near it, unless it's asked for more or less
var RUNWAYS_FOR = 7 * 24 * 3600; // an airport's runways aren't asked for again within this
var REPORTS_FOR = 5 * 60;
var FORECAST_FOR = 10 * 60;
var HOUR = 3600, HOURS = 18;    // the most of a forecast that's kept
var MOST = 12;                  // stations near it, unless it's asked for more
var PAST = 24, PAST_FOR = 30 * 60; // hours of reports to find the last wind that favoured a runway; seconds they stand

function away(a, b) {
  var x = (b.lon - a.lon) * Math.cos(a.lat * Math.PI / 180), y = b.lat - a.lat;
  return Math.sqrt(x * x + y * y) * 60;
}

// Charts and pilots use the FAA's code of a contiguous US airport. Where that has a number in it the airport has no ICAO code of its own
// (they're four letters: ICAO Doc 7910), and the API puts the K there.
function short(id) { return /^K[A-Z0-9]{3}$/.test(id) ? id.substring(1) : id; }

// `least`: the shortest of the runways that are as good (runways.js).
function station(m, ends, least) {
  var wind = runways.wind(m), f = runways.favoured(ends, wind, least), known = Boolean(wind && ends.length);
  var runway = f && f.id && ends.filter(function (e) { return e.id === f.id; })[0];
  return { id: m.icaoId, faa: short(m.icaoId), name: metar.name(m), at: m.obsTime, category: metar.flight(m), altimeter: metar.altimeter(m),
    direction: wind ? wind.direction : null, wind: wind ? wind.speed : null, gust: wind ? wind.gust : null,
    runway: runway ? runway.id : '', heading: runway ? Math.round(runway.heading) : null,
    head: known ? (f ? f.head : 0) : null, cross: known ? runways.most(f) : null };
}

// The stretches of a TAF that have a wind, [from, to, wind]. A change with no wind of its own keeps the one before; while one is
// becoming another (BECMG), both count. TEMPO and PROB groups stand beside what prevails.
function stretches(taf) {
  var out = [], prevailing = null;
  (taf.fcsts || []).forEach(function (g) {
    var wind = runways.wind(g), aside = g.fcstChange === 'TEMPO' || g.fcstChange === 'PROB' || g.probability;
    if (aside) { if (wind) out.push([g.timeFrom, g.timeTo, wind]); return; }
    if (prevailing) prevailing[1] = Math.max(g.timeFrom, g.timeBec || 0);
    wind = wind || (prevailing && prevailing[2]);
    if (wind) out.push(prevailing = [g.timeFrom, taf.validTimeTo, wind]);
  });
  return out;
}

function forecast(taf, ends, now) {
  if (!taf || !taf.validTimeTo) return null;
  var start = Math.floor(now / HOUR) * HOUR, all = stretches(taf);
  var out = { issued: Date.parse(taf.issueTime) / 1000, start: start, wind: [], cross: [], gust: [] };
  for (var t = start; t < Math.min(taf.validTimeTo, start + HOURS * HOUR); t += HOUR) {
    var winds = all.filter(function (s) { return s[0] < t + HOUR && s[1] > t; }).map(function (s) { return s[2]; });
    var worst = function (of) { return winds.length ? Math.max.apply(null, winds.map(of)) : null; };
    out.wind.push(worst(function (w) { return w.speed; }));
    out.gust.push(worst(function (w) { return w.gust ? w.gust - w.speed : 0; }));
    out.cross.push(ends.length ? worst(function (w) { return runways.most(runways.favoured(ends, w)); }) : null);
  }
  return out.wind.some(function (w) { return w !== null; }) ? out : null;
}

function nearest(list, at) {
  return (list || []).slice().sort(function (a, b) { return away(at, a) - away(at, b); })[0] || null;
}

function box(at, tall) {
  var wide = tall / Math.max(0.2, Math.cos(at.lat * Math.PI / 180));
  return 'bbox=' + [at.lat - tall, at.lon - wide, at.lat + tall, at.lon + wide].map(function (n) { return n.toFixed(2); }).join(',');
}

// In a calm or a variable wind the runway in use is most likely still the last one the wind favoured, by the reports before it.
function lately(here, past, ends, least) {
  (past || []).slice().sort(function (a, b) { return b.obsTime - a.obsTime; }).some(function (m) {
    var s = station(m, ends, least);
    here.runway = s.runway;
    here.heading = s.heading;
    return s.runway;
  });
}

// Gathers a place: the airport called `id`, or the nearest to `at` that reports. want: { runways, forecast, near (true, or the most),
// round (NM, for near), short (station), lately (a runway in a calm, too), low (the limits, for how far it's under them) }.
// ask(name, url, then, fresh) fetches JSON (net.js). done(place, its whole name: "Boise Arpt, ID, US"); a place has no `here` if there's
// no report, and there's none if nobody answered.
function gather(ask, id, at, want, now, done) {
  function reports(where) { return API + 'metar?' + where + '&format=json'; }
  function detailed(m) {
    var got = { near: [], ends: {}, taf: null }, waiting = 1;
    function settle() {
      if (--waiting) return;
      function ends(s) { return got.ends[s.icaoId] || []; }
      var here = station(m, ends(m), want.short);
      if (want.lately && !here.runway && ends(m).length && !got.past) {
        waiting = 1;
        get('past', reports('ids=' + m.icaoId + '&hours=' + PAST), function (list) { got.past = list; }, PAST_FOR);
        settle();
        return;
      }
      if (want.low) here.low = metar.low(m, want.low);
      if (got.past) lately(here, got.past, ends(m), want.short);
      done({ here: here, forecast: forecast(got.taf, ends(m), now), near: got.near.map(function (s) {
        var out = station(s, ends(s), want.short);
        out.away = Math.round(away(m, s));
        if (want.low) out.low = metar.low(s, want.low);
        if (want.round) { out.whole = s.name; out.lat = s.lat; out.lon = s.lon; }
        return out;
      }) }, m.name);
    }
    function get(name, url, then, fresh) { waiting++; ask(name, url, function (body) { then(body || []); settle(); }, fresh); }
    function airports() {
      var ids = [m].concat(got.near).map(function (s) { return s.icaoId; });
      get('details', API + 'airport?ids=' + ids.join(',') + '&format=json', function (list) {
        list.forEach(function (a) { got.ends[a.icaoId || 'K' + a.faaId] = runways.ends(a); }); // small fields have only the FAA's
      }, RUNWAYS_FOR);
    }
    if (want.near) {
      var round = want.round || ROUND;
      get('near', reports(box(m, round / 60)), function (list) {
        got.near = list.filter(function (s) { return s.icaoId !== m.icaoId && away(m, s) <= round; })
          .sort(function (a, b) { return away(m, a) - away(m, b); }).slice(0, want.near === true ? MOST : want.near);
        airports();
      }, REPORTS_FOR);
    } else if (want.runways) airports();
    if (want.forecast) get('taf', API + 'taf?ids=' + m.icaoId + '&format=json', function (list) { got.taf = list[0]; }, FORECAST_FOR);
    settle();
  }
  ask('reports', reports(id ? 'ids=' + id : box(at, LOOK)), function (list) {
    if (!list) { done(); return; }
    var m = id ? list[0] : nearest(list, at);
    if (m) detailed(m); else done({ here: null, near: [], forecast: null });
  }, REPORTS_FOR);
}

module.exports = { gather: gather, station: station, forecast: forecast, short: short };
