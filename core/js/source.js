// A place's weather (airport.js) as a Pebble plugin source, aviation/airport, and back: instances[0] is the airport, then the ones
// near it, the nearest first (developer.repebble.com/guides/plugins). plugins/airport/package.json declares the same names.
var CATEGORY = 'aviation', AIRPORT = 'airport', LIMITS = 'limits';

// Each property's name, its shape, what of a station it is, and its unit.
var STATION = [
  ['ident', 'shortText', 'faa'], ['name', 'longText', 'name'], ['observed', 'timestamp', 'at'],
  ['flight_category', 'shortText', 'category'], ['altimeter', 'shortText', 'altimeter'],
  ['wind_direction', 'numericValue', 'direction', '°'], ['wind_speed', 'numericValue', 'wind', 'knots'], ['wind_gust', 'numericValue', 'gust', 'knots'],
  ['runway', 'shortText', 'runway'], ['runway_heading', 'numericValue', 'heading', '°'], ['traffic_pattern', 'shortText', 'traffic'],
  ['headwind', 'numericValue', 'head', 'knots'], ['crosswind', 'numericValue', 'cross', 'knots'], ['distance', 'numericValue', 'away', 'NM']];
var HOURLY = [['hourly_wind_speed', 'wind'], ['hourly_crosswind', 'cross'], ['hourly_gust_spread', 'gust']];
var LIMIT = [['wind_speed', 'wind'], ['crosswind', 'cross'], ['gust_spread', 'gust']]; // the wearer's own

function shape(kind, value, unit) {
  var out = {};
  if (value === null || value === undefined || value === '') return undefined;
  if (kind === 'numericValue') {
    out.numericValue = { value: value, unit: unit };
    out.shortText = { text: value + (!unit ? '' : unit === '°' ? unit : ' ' + (unit === 'knots' ? 'kt' : unit)) };
  } else if (kind === 'timestamp') {
    out.timestamp = { value: value };
    out.shortText = { text: new Date(value * 1000).toISOString().substring(11, 16) + 'Z' };
  } else {
    if (kind === 'shortText') out.shortText = { text: value };
    out.longText = { text: value };
  }
  return out;
}

// `traffic` says which way a runway's pattern turns (traffic.js).
function instances(place, traffic) {
  if (!place || !place.here) return [];
  return [place.here].concat(place.near).map(function (s, i) {
    var p = {}, f = !i && place.forecast;
    STATION.forEach(function (d) { var v = shape(d[1], d[2] === 'traffic' ? traffic(s.id, s.runway) : s[d[2]], d[3]); if (v) p[d[0]] = v; });
    if (f) {
      p.forecast_issued = shape('timestamp', f.issued);
      HOURLY.forEach(function (d) { p[d[0]] = { series: { start: f.start, stepSec: 3600, numericValue: { values: f[d[1]], unit: 'knots' } } }; });
    }
    return { instanceId: s.id, properties: p };
  });
}

function place(list) {
  var all = (list || []).map(function (one) {
    var s = { id: one.instanceId };
    STATION.forEach(function (d) {
      var p = (one.properties || {})[d[0]], v = p && p[d[1]];
      s[d[2]] = !v ? (d[1] === 'shortText' || d[1] === 'longText' ? '' : null) : v.text !== undefined ? v.text : v.value;
    });
    return s;
  });
  var p = (list && list[0] && list[0].properties) || {}, forecast = null;
  if (p.forecast_issued && p.hourly_wind_speed) {
    forecast = { issued: p.forecast_issued.timestamp.value, start: p.hourly_wind_speed.series.start };
    HOURLY.forEach(function (d) { forecast[d[1]] = p[d[0]] ? p[d[0]].series.numericValue.values : forecast.wind.map(function () { return null; }); });
  }
  return { here: all[0] || null, near: all.slice(1), forecast: forecast };
}

// The wearer's limits, { wind, cross, gust } in knots ('' for one that isn't set).
function limitInstances(limits) {
  var p = {};
  LIMIT.forEach(function (d) { var v = shape('numericValue', limits[d[1]] === '' ? null : Number(limits[d[1]]), 'knots'); if (v) p[d[0]] = v; });
  return [{ instanceId: 'mine', properties: p }];
}
function limits(list) {
  var out = {}, p = (list && list[0] && list[0].properties) || {};
  LIMIT.forEach(function (d) { out[d[1]] = p[d[0]] ? String(p[d[0]].numericValue.value) : ''; });
  return out;
}

module.exports = { shape: shape, CATEGORY: CATEGORY, AIRPORT: AIRPORT, LIMITS: LIMITS, instances: instances, place: place, limitInstances: limitInstances, limits: limits };
