// Solo limits' DATA, a line each (src/c/ahead.c reads it):
//   the wearer's limits, "wind\tcross\tgust", empty for one that isn't set
//   the forecast, "issued\tstart\tlesson's start\tits end\thours": unix seconds, and per hour from the start two digits each of the
//     worst wind, crosswind and gust spread, "--" for unknown; empty without one
//   the worst of the reports near the airport, "at\twind\tairport\tcross\tairport\tgust\tairport", at the oldest of the three's time;
//     empty for none
var topics = require('./core/topics');

var COLUMNS = ['wind', 'cross', 'gust'];
var OLD = 75 * 60; // seconds: a report that's no longer the current one (core/c/data.h REPORT_FOR)

function two(n) { return n === null || n === undefined ? '--' : ('0' + Math.min(n, 99)).slice(-2); }

// The next event, if it's a flight lesson: when it starts and ends.
function lesson(events, now) {
  var next = events.filter(function (e) { return e[0] > now; })[0];
  return next && topics.topic(next[1]) === 'volo' ? [next[0], next[2] || next[0]] : [0, 0];
}

function forecast(f, events, now) {
  if (!f) return '';
  return [f.issued, f.start].concat(lesson(events, now), f.wind.map(function (w, i) {
    return COLUMNS.map(function (c) { return two(f[c][i]); }).join('');
  }).join('')).join('\t');
}

function spread(s) { return s.wind === null ? null : s.gust ? s.gust - s.wind : 0; }

function worst(place, now) {
  var all = [place.here].concat(place.near).filter(function (s) { return s && now - s.at < OLD; });
  var found = COLUMNS.map(function (c) {
    var of = c === 'gust' ? spread : function (s) { return s[c]; };
    return all.filter(function (s) { return of(s) !== null; }).map(function (s) { return { value: of(s), at: s.at, faa: s.faa }; })
      .sort(function (a, b) { return b.value - a.value; })[0]; // a tie is the nearest's, as the sort keeps their order
  });
  if (!place.near.length || !found[0]) return '';
  return [Math.min.apply(null, found.filter(Boolean).map(function (w) { return w.at; }))].concat(found.map(function (w) {
    return w ? Math.min(w.value, 99) + '\t' + w.faa : '\t';
  })).join('\t');
}

function encode(limits, place, events, now) {
  var p = place && place.here ? place : null;
  return [limits.join('\t'), p ? forecast(p.forecast, events, now) : '', p ? worst(p, now) : ''].join('\n');
}

module.exports = { encode: encode };
