// Sky's weather and moon by the hour for src/c/weather.c, the weather from Open-Meteo's weather_code (WMO code table 4677 as its docs list it:
// open-meteo.com/en/docs).
var moon = require('./moon');

var CLEAR = 1, FEW = 2, SOME = 3, OVERCAST = 4, FOG = 5, RAIN = 6, SNOW = 7, THUNDER = 8, UNSAID = 0;
var HOURS = 48;

function kind(code) {
  if (code === 0) return CLEAR;
  if (code === 1) return FEW;
  if (code === 2) return SOME;
  if (code === 3) return OVERCAST;
  if (code === 45 || code === 48) return FOG;
  if (code >= 51 && code <= 67 || code >= 80 && code <= 82) return RAIN;
  if (code >= 71 && code <= 77 || code === 85 || code === 86) return SNOW;
  return code >= 95 && code <= 99 ? THUNDER : UNSAID;
}

// '0' while the moon's down, else how far across the sky it is, '1' to 'z'.
function across(at, w) {
  var a = moon.across(at, w.latitude, w.longitude);
  return a === null ? '0' : (1 + Math.round(a * 34)).toString(36);
}

// DATA: "sky" and the first hour, whether it's south of the equator, the hours' weather and their moon (at the half hour);
// undefined without a forecast.
function data(weather, now) {
  var h = weather && weather.hourly, first = 0;
  if (!h || !h.time.length) return undefined;
  while (first + 1 < h.time.length && h.time[first + 1] <= now) first++;
  return ['sky' + h.time[first], weather.latitude < 0 ? 1 : 0, h.weather_code.slice(first, first + HOURS).map(kind).join(''),
    h.time.slice(first, first + HOURS).map(function (t) { return across(t + 1800, weather); }).join('')].join('\t');
}

module.exports = { data: data };
