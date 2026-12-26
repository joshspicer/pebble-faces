// Keeps a chart under the wearer: a new one only when they've come far enough, or changed pace; else just where they are on it.
var charts = require('./core/chart');
var parse = require('./core/config').parse;
var travel = require('./core/travel');

var PLACES = 'places', CHART = 'chart', LAST = 'following'; // localStorage
var PACES = [[80, 50], [20, 25], [0, 15]]; // from this many kt, NM from the middle of the screen to its side
var ROOM = 46;                // px the wearer may be from the chart's middle: past that its side could show (core/c/chart.h, face.c)
var FINE = 4095;              // places on a chart are sent as this many steps across it
var TRAIL = 24;               // the most places the trail has
var STOP_FROM = 2;            // NM: nearer than this isn't worth saying

function pace(speed) { return PACES.filter(function (p) { return speed >= p[0]; })[0][1]; }

function hex(n) { return ('00' + Math.max(0, Math.min(FINE, Math.round(n * FINE))).toString(16)).slice(-3); }

// DATA, as faces/sectional/src/c/face.c reads it: when, the chart's id, where on it, where the last place was, the heading
// (none when still), the last stop, and today's way.
function data(at, now, chart, been, places) {
  var square = charts.square(chart, chart.radius), here = places[places.length - 1], before = places[places.length - 2] || here;
  function spot(p) { var xy = square.place(p[0], p[1]); return hex(xy[0]) + hex(xy[1]); }
  function seen(p) { var xy = square.place(p[0], p[1]); return xy[0] >= 0 && xy[0] <= 1 && xy[1] >= 0 && xy[1] <= 1; }
  var from = been.stop && travel.distance(been.stop, here);
  return [Math.round(now), chart.id, spot(here), spot(before), been.heading === null ? '' : been.heading,
    from >= STOP_FROM ? 'LAST STOP ' + Math.round(from) + ' NM' : '', been.trail.filter(seen).slice(-TRAIL).map(spot).join('')].join('\t');
}

function store(key, value) { localStorage.setItem(key, JSON.stringify(value)); }

function follow(at, live, get, done) {
  var now = Date.now() / 1000, chart = parse(localStorage.getItem(CHART)), last = parse(localStorage.getItem(LAST));
  // No position now: what was true when there was one stands, with its own time on it.
  if (!at || !live) { done(chart && last ? { data: last, chart: chart } : null); return; }
  var midnight = new Date(now * 1000).setHours(0, 0, 0, 0) / 1000;
  var places = travel.add(parse(localStorage.getItem(PLACES)) || [], at, now, midnight), been = travel.now(places, now);
  store(PLACES, places);
  var radius = pace(been.speed), spot = chart && charts.square(chart, chart.radius).place(at.lat, at.lon);
  // Slowing for a light isn't stopping: the closer view waits until they've stopped.
  if (chart && radius < chart.radius && been.heading !== null) radius = chart.radius;
  var off = spot && Math.max(Math.abs(spot[0] - 0.5), Math.abs(spot[1] - 0.5)) * 2 * charts.HALF;
  function tell(on) {
    var text = data(at, now, on, been, places);
    store(LAST, text);
    done({ data: text, chart: on });
  }
  if (chart && chart.whole && radius === chart.radius && off <= ROOM) { tell(chart); return; }
  charts.build(get, Math.round(now), at, radius, function (bytes, whole) {
    if (bytes) {
      var next = { id: Math.round(now), lat: at.lat, lon: at.lon, radius: radius, whole: whole, bytes: bytes };
      store(CHART, next);
      tell(next);
    } else if (chart && off <= ROOM) tell(chart);
    else done(chart && last ? { data: last, chart: chart } : null);
  });
}

module.exports = { follow: follow, pace: pace };
