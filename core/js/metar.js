// What a METAR says, from the aviationweather.gov Data API (aviationweather.gov/data/schema/openapi.yaml,
// /api/data/metar?format=json): fltCat, visib in statute miles, clouds [{cover, base}] in ft, altim in hPa and the
// report itself, rawOb. Pure functions, so tests/core.test.js runs them in node.
var CATEGORIES = ['VFR', 'MVFR', 'IFR', 'LIFR'];

// The flight categories as aviationweather.gov draws them: LIFR, ceiling below 500 ft or visibility below
// 1 SM; IFR below 1,000 ft or 3 SM; MVFR 1,000 to 3,000 ft or 3 to 5 SM; VFR above both.
function category(ceiling, vis) {
  var c = ceiling === null ? Infinity : ceiling, v = vis === null ? 10 : vis;
  if (c < 500 || v < 1) return 'LIFR';
  if (c < 1000 || v < 3) return 'IFR';
  if (c <= 3000 || v <= 5) return 'MVFR';
  return 'VFR';
}

// A group's or METAR's clouds; an obscured sky's height is apart from them, in vertVis ("VV003": 300 ft).
function layers(p) {
  return (p.clouds || []).map(function (c) {
    return c.cover === 'OVX' && typeof c.base !== 'number' ? { cover: c.cover, base: p.vertVis } : c;
  });
}

// The ceiling: the lowest broken, overcast or obscured (vertical visibility) layer, and of two as low the one that hides more; null for none.
var COVERS = ['BKN', 'OVC', 'OVX'];
function lowest(clouds) {
  return clouds.filter(function (c) { return COVERS.indexOf(c.cover) >= 0 && typeof c.base === 'number'; })
    .sort(function (a, b) { return a.base - b.base || COVERS.indexOf(b.cover) - COVERS.indexOf(a.cover); })[0] || null;
}
function ceiling(clouds) { var c = lowest(clouds); return c && c.base; }

// visib is a number of miles, or "6+" (more than 6); null when the period doesn't give one.
function miles(visib) {
  if (typeof visib === 'number') return visib;
  var v = parseFloat(String(visib === undefined || visib === null ? '' : visib).replace('+', ''));
  return isNaN(v) ? null : v;
}

// The flight category the report gives, or what its clouds and visibility come to.
function flight(m) {
  return CATEGORIES.indexOf(m.fltCat) >= 0 ? m.fltCat : category(ceiling(layers(m)), miles(m.visib));
}

// How far under a limit a value is: 0 when it isn't, or isn't known, then 1, 2 from half the limit down and 3 from a quarter.
function under(value, limit) { return value === null || value >= limit ? 0 : 1 + (value <= limit / 2) + (value <= limit / 4); }

// Visibility to an eighth of a mile, as one that's reported in metres comes as 0.99 for 1600 or 4.97 for 8000, which stand for 1 and 5.
function visibility(m) {
  var v = miles(m.visib);
  return v === null ? null : Math.round(v * 8) / 8;
}

// How far its visibility and its ceiling are under the wearer's limits, { visibility (miles), ceiling (ft) }, 0 for one that's off; and
// what the ceiling is, if it's low: 'BKN', 'OVC' or 'OVX'.
function low(m, limits) {
  var clouds = layers(m), far = under(ceiling(clouds), limits.ceiling);
  return { visibility: under(visibility(m), limits.visibility), ceiling: far, cover: far ? lowest(clouds).cover : '' };
}

// The altimeter setting as the report has it: "29.95" (inHg, A2995) or "1013" (hPa, Q1013); '' for none.
function altimeter(m) {
  var inches = /\bA(\d{2})(\d{2})\b/.exec(m.rawOb || ''), hpa = /\bQ(\d{4})\b/.exec(m.rawOb || '');
  if (inches) return inches[1] + '.' + inches[2];
  return hpa ? String(Number(hpa[1])) : '';
}

// "Everett/Paine Fld, WA, US" → "PAINE": the airport's own name, less what kind of place it is.
var KINDS = /\s+(Fld|Field|Intl|International|Arpt|Airport|Muni|Municipal|Rgnl|Regional|Co|County|Exec|Executive|AFB|NAS|Aerodrome)\b.*$/i;
function name(m) {
  var own = String(m.name || '').split(',')[0].split('/').pop().trim();
  return own.replace(KINDS, '').toUpperCase();
}

// ICAO identifiers are four letters or digits; a three-letter US one gets its K. Anything else: none.
function airport(id) {
  var s = String(id || '').trim().toUpperCase();
  if (/^[A-Z]{3}$/.test(s)) s = 'K' + s;
  return /^[A-Z0-9]{4}$/.test(s) ? s : '';
}

module.exports = { flight: flight, low: low, altimeter: altimeter, name: name, airport: airport };
