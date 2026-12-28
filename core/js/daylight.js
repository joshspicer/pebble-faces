// When the sun rises and sets, worked out here, so it needs no network and is right wherever a chart is.
var RISES = -0.833; // degrees: the height of the sun's middle as it rises or sets, with the air's bending (gml.noaa.gov/grad/solcalc/calcdetails.html)
var HOUR = 3600, DAY = 24 * HOUR;

// The sun's height in degrees at `t` (unix seconds), by the Astronomical Almanac's low-precision formulas
// (aa.usno.navy.mil/faq/sun_approx), good to about an arcminute.
function height(lat, lon, t) {
  var rad = Math.PI / 180, d = t / DAY - 10957.5; // days since 2000-01-01 12:00
  var g = (357.529 + 0.98560028 * d) * rad, q = 280.459 + 0.98564736 * d;
  var l = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * rad, e = (23.439 - 0.00000036 * d) * rad;
  var ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), dec = Math.asin(Math.sin(e) * Math.sin(l));
  var sidereal = (280.46062 + 360.98564737 * d + lon) * rad;
  return Math.asin(Math.sin(lat * rad) * Math.sin(dec) + Math.cos(lat * rad) * Math.cos(dec) * Math.cos(sidereal - ra)) / rad;
}

function up(lat, lon, t) { return height(lat, lon, t) > RISES; }

// [unix s, 'R' or 'S'] for the last sunrise or sunset, then those of the next `days`. Where there hasn't been one for a day, the first says
// how it has been since then: 'R' while the sun stays up, 'S' while it doesn't come up.
function events(lat, lon, now, days) {
  var out = [[now - DAY, up(lat, lon, now - DAY) ? 'R' : 'S']];
  for (var t = now - DAY; t < now + days * DAY; t += HOUR / 4) {
    var is = up(lat, lon, t);
    if (is === up(lat, lon, t + HOUR / 4)) continue;
    var from = t, to = t + HOUR / 4;
    while (to - from > 1) { var mid = (from + to) / 2; if (up(lat, lon, mid) === is) from = mid; else to = mid; }
    out.push([Math.round(to), is ? 'S' : 'R']);
  }
  while (out.length > 1 && out[1][0] <= now) out.shift();
  return out;
}

module.exports = { events: events, height: height };
