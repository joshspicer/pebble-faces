// Where the moon is in a place's sky, from the low-precision formulae of the Astronomical Almanac (page D22, "Low-precision formulas
// for geocentric coordinates of the Moon", good to about 0.3°). Pure, so tests/horizon.test.js runs it in node.
var RAD = Math.PI / 180;
var RISEN = 0.125;          // degrees up, at its rising, the moon's middle is by geometry (Meeus, Astronomical Algorithms, ch. 15)

function sin(d) { return Math.sin(d * RAD); }
function cos(d) { return Math.cos(d * RAD); }

// Its right ascension and declination, degrees.
function place(at) {
  var t = (at / 86400 - 10957.5) / 36525; // centuries since J2000
  var lon = 218.32 + 481267.881 * t + 6.29 * sin(135 + 477198.87 * t) - 1.27 * sin(259.3 - 413335.36 * t) + 0.66 * sin(235.7 + 890534.22 * t) +
    0.21 * sin(269.9 + 954397.74 * t) - 0.19 * sin(357.5 + 35999.05 * t) - 0.11 * sin(186.5 + 966404.03 * t);
  var lat = 5.13 * sin(93.3 + 483202.02 * t) + 0.28 * sin(228.2 + 960400.89 * t) - 0.28 * sin(318.3 + 6003.15 * t) - 0.17 * sin(217.6 - 407332.21 * t);
  var tilt = 23.439 - 0.013 * t;
  var x = cos(lat) * cos(lon), y = cos(tilt) * cos(lat) * sin(lon) - sin(tilt) * sin(lat), z = sin(tilt) * cos(lat) * sin(lon) + cos(tilt) * sin(lat);
  return { ra: (Math.atan2(y, x) / RAD + 360) % 360, dec: Math.asin(z) / RAD };
}

// How far it is from its rising (0) to its setting (1); null while it's down.
function across(at, latitude, longitude) {
  var p = place(at), sidereal = 280.46062 + 360.98564737 * (at / 86400 - 10957.5) + longitude;
  var past = ((sidereal - p.ra + 180) % 360 + 360) % 360 - 180; // degrees past its highest
  var half = (sin(RISEN) - sin(latitude) * sin(p.dec)) / (cos(latitude) * cos(p.dec));
  half = half >= 1 ? 0 : half <= -1 ? 180 : Math.acos(half) / RAD;
  return Math.abs(past) < half ? (past / half + 1) / 2 : null;
}

module.exports = { place: place, across: across };
