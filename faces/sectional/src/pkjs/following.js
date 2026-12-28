// Keeps a chart under the wearer: a new one only when they've come far enough, or changed pace; else just where they are on it. Or, if they
// like, while they're still, each hour that of an airport near them.
var charts = require('./core/chart');
var deal = require('./core/deal');
var parse = require('./core/config').parse;
var sky = require('./sky');
var travel = require('./core/travel');

var PLACES = 'places', CHART = 'sheet', LAST = 'following', TURN = 'turn', AROUND = 'sheets'; // localStorage
var PACES = [[80, 50], [20, 25], [0, 15]]; // from this many kt, NM from the middle of the screen to its side
var ROOM = 46;                // px the wearer may be from the chart's middle: past that its side could show (core/c/chart.h, face.c)
var FINE = 4095;              // places on a chart are sent as this many steps across it
var TRAIL = 24;               // the most places the trail has
var STOP_FROM = 2;            // NM: nearer than this isn't worth saying

function pace(speed) { return PACES.filter(function (p) { return speed >= p[0]; })[0][1]; }

function hex(n) { return ('00' + Math.max(0, Math.min(FINE, Math.round(n * FINE))).toString(16)).slice(-3); }

// DATA, as faces/sectional/src/c/face.c reads it: when, the chart's id, where on it, where the last place was, the heading
// (none when still), the last stop, today's way, nothing, and the weather (sky.js). Of another airport's chart: how far it is
// instead of the stop, no way, and then where the wearer is on it, or 'off'.
function data(at, now, chart, been, places) {
  var square = charts.square(chart, chart.radius), here = places[places.length - 1], before = places[places.length - 2] || here;
  function spot(p) { var xy = square.place(p[0], p[1]); return hex(xy[0]) + hex(xy[1]); }
  function seen(p) { var xy = square.place(p[0], p[1]); return xy[0] >= 0 && xy[0] <= 1 && xy[1] >= 0 && xy[1] <= 1; }
  var from = been.stop && travel.distance(been.stop, here);
  return [Math.round(now), chart.id, spot(here), spot(before), been.heading === null ? '' : been.heading,
    from >= STOP_FROM ? 'LAST STOP ' + Math.round(from) + ' NM' : '', been.trail.filter(seen).slice(-TRAIL).map(spot).join(''), ''].join('\t');
}

var KEPT_FOR = 28 * 24 * 3600; // seconds an airport's chart stands: how long the FAA's own do
var KEPT = 24;                // of them, some 8 KB each
var WINDS = ['NORTH', 'NE', 'EAST', 'SE', 'SOUTH', 'SW', 'WEST', 'NW'];
var FRESH = 75 * 60;          // seconds a report stands for now, as on the watch (core/c/data.h)

// The chart of the airport whose hour it is, of those `near`: done(null) if there's none, or it can't be had.
function visit(at, near, now, get, weather, done) {
  var state = parse(localStorage.getItem(TURN)) || {}, kept = parse(localStorage.getItem(AROUND)) || {}, hour = now + deal.EARLY;
  var fresh = near.filter(function (s) { return now - s.at < FRESH || (state.dealt || {})[Math.floor(hour / 3600) * 3600] === s.id; });
  var turn = deal.hourly(state, fresh.map(function (s) { return s.id; }), hour, 1)[0];
  if (!turn) { done(null); return; }
  store(TURN, state);
  var one = fresh.filter(function (s) { return s.id === turn.one; })[0], had = kept[one.id];
  function tell(chart) {
    var square = charts.square(chart, chart.radius), you = at ? square.place(at.lat, at.lon) : [-1, -1], here = [one.lat, one.lon];
    var spot = hex(0.5) + hex(0.5), seen = you.every(function (n) { return n >= 0 && n <= 1; }), far = at && travel.distance([at.lat, at.lon], here);
    weather(chart, function (said) { done({ large: chart, airport: { here: one, near: near }, data: [Math.round(now), chart.id, spot, spot, '',
      far >= STOP_FROM ? Math.round(far) + ' NM ' + WINDS[Math.round(travel.course([at.lat, at.lon], here) / 45) % 8] + ' OF YOU' : '', '',
      seen ? hex(you[0]) + hex(you[1]) : 'off', said].join('\t') }); });
  }
  if (had && now - had.id < KEPT_FOR) { tell(had); return; }
  charts.build(get, Math.round(now), one, PACES[PACES.length - 1][1], function (bytes, whole, ports) {
    if (!bytes) { if (had) tell(had); else done(null); return; }
    var chart = { id: Math.round(now), lat: one.lat, lon: one.lon, radius: PACES[PACES.length - 1][1], whole: whole, ports: ports, bytes: bytes };
    if (whole) {
      kept[one.id] = chart;
      Object.keys(kept).sort(function (a, b) { return kept[b].id - kept[a].id; }).slice(KEPT).forEach(function (id) { delete kept[id]; });
      store(AROUND, kept);
    }
    tell(chart);
  });
}

function store(key, value) { localStorage.setItem(key, JSON.stringify(value)); }

// `reports`: whether to say the weather at the chart's airports.
function follow(at, live, get, done, near, reports) {
  var now = Date.now() / 1000;
  function weather(chart, then) { if (reports) sky.weather(get, chart.ports, now, then); else then('\t'); }
  function place(p) {
    if (p) p.sun = sky.sun(p.large, now);
    done(p);
  }
  if (near && !(at && live && moving(at, now))) visit(at, near, now, get, weather, function (p) { if (p) place(p); else around(at, live, get, weather, place); });
  else around(at, live, get, weather, place);
}

// Today's places with this one.
function visited(at, now) {
  return travel.add(parse(localStorage.getItem(PLACES)) || [], at, now, new Date(now * 1000).setHours(0, 0, 0, 0) / 1000);
}

function moving(at, now) {
  var places = visited(at, now);
  store(PLACES, places);
  return travel.now(places, now).heading !== null;
}

function around(at, live, get, weather, done) {
  var now = Date.now() / 1000, chart = parse(localStorage.getItem(CHART)), last = parse(localStorage.getItem(LAST));
  // No position now: what was true when there was one stands, with its own time on it.
  if (!at || !live) { done(chart && last ? { data: last, large: chart } : null); return; }
  var places = visited(at, now), been = travel.now(places, now);
  store(PLACES, places);
  var radius = pace(been.speed), spot = chart && charts.square(chart, chart.radius).place(at.lat, at.lon);
  // Slowing for a light isn't stopping: the closer view waits until they've stopped.
  if (chart && radius < chart.radius && been.heading !== null) radius = chart.radius;
  var off = spot && Math.max(Math.abs(spot[0] - 0.5), Math.abs(spot[1] - 0.5)) * 2 * charts.HALF;
  function tell(on) {
    weather(on, function (said) {
      var text = data(at, now, on, been, places) + '\t' + said;
      store(LAST, text);
      done({ data: text, large: on });
    });
  }
  if (chart && chart.whole && radius === chart.radius && off <= ROOM) { tell(chart); return; }
  charts.build(get, Math.round(now), at, radius, function (bytes, whole, ports) {
    if (bytes) {
      var next = { id: Math.round(now), lat: at.lat, lon: at.lon, radius: radius, whole: whole, ports: ports, bytes: bytes };
      store(CHART, next);
      tell(next);
    } else if (chart && off <= ROOM) tell(chart);
    else done(chart && last ? { data: last, large: chart } : null);
  });
}

module.exports = { follow: follow, pace: pace };
