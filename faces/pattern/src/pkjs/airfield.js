// Whose runway the face shows: the wearer's airport's, or each hour another's near it, if they like. Those have their turns at random
// (core/deal.js). One counts if the wind favours a runway there: in a calm it could be any.
var deal = require('./core/deal');
var parse = require('./core/config').parse;

var STATE = 'airfields'; // localStorage: whose turn it is
var FRESH = 75 * 60;     // seconds a report stands for now, as on the watch (core/c/data.h)
var HOURS = 2;           // this one and the next, which the watch turns to by itself

// `place` as the phone found it, with the next hour's airport too: { here, next: { at, here } }.
function turn(place, now) {
  var state = parse(localStorage.getItem(STATE)) || {}, shown = state.shown || {}, dealt = state.dealt || {};
  function find(id) { return place.near.filter(function (s) { return s.id === id; })[0]; }
  var good = place.near.filter(function (s) { return now - s.at < FRESH && (s.runway || s.id === shown.id && dealt[Math.floor(now / 3600) * 3600] === s.id); });
  var hours = deal.hourly(state, good.map(function (s) { return s.id; }), now, HOURS);
  if (!hours.length) return { here: place.here };
  var here = find(hours[0].one), next = find(hours[1].one);
  if (here.runway) state.shown = { id: here.id, runway: here.runway, heading: here.heading };
  else { here.runway = shown.runway; here.heading = shown.heading; } // the wind has dropped since the hour began
  localStorage.setItem(STATE, JSON.stringify(state));
  return next.runway ? { here: here, next: { at: hours[1].at, here: next } } : { here: here };
}

module.exports = turn;
