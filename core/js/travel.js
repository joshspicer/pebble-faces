// What today's positions say: where the wearer is, which way and how fast they're going, where they last stopped, and the way
// they came. Positions are kept on the phone, as places [lat, lon, first there, last there] (seconds), the newest last.
var NM = 60, DEG = Math.PI / 180;
var SAME = 0.8;           // NM: nearer than this is the same place (the phone's position is rounded to about half that)
var STOP = 20 * 60;       // this long in a place is a stop
var GAP = 45 * 60;        // too long between two places to say how fast
var RESTED = 12 * 60;     // this long in a place isn't moving
var KEPT = 80;

function off(a, b) { return { x: (b[1] - a[1]) * Math.cos((a[0] + b[0]) / 2 * DEG) * NM, y: (b[0] - a[0]) * NM }; }
function course(a, b) { var o = off(a, b); return Math.round((Math.atan2(o.x, o.y) / DEG + 360) % 360); }
function distance(a, b) { var o = off(a, b); return Math.sqrt(o.x * o.x + o.y * o.y); }

// The places with a new position: those since `midnight`, and the last stop before.
function add(places, at, now, midnight) {
  var out = places.filter(function (p) { return p[2] <= now; }).map(function (p) { return p.slice(); }), last = out[out.length - 1];
  if (last && distance(last, [at.lat, at.lon]) < SAME) last[3] = now;
  else out.push([at.lat, at.lon, now, now]);
  var before = out.filter(function (p) { return p[3] < midnight && p[3] - p[2] >= STOP; }).slice(-1);
  return before.concat(out.filter(function (p) { return p[3] >= midnight; })).slice(-KEPT);
}

// { speed (kt), heading (degrees; null when still), stop (the last place stopped at before this, or null), trail }.
function now(places, time) {
  var here = places[places.length - 1], last = places[places.length - 2], out = { speed: 0, heading: null, stop: null, trail: [] };
  if (!here) return out;
  if (last && here[2] - last[3] < GAP && time - here[2] < RESTED) {
    out.speed = distance(last, here) / Math.max(60, here[2] - last[3]) * 3600;
    out.heading = course(last, here);
  }
  for (var i = places.length - 2; i >= 0 && !out.stop; i--) if (places[i][3] - places[i][2] >= STOP) out.stop = places[i];
  out.trail = places.slice();
  return out;
}

module.exports = { add: add, now: now, distance: distance, course: course };
