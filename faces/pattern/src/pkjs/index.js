// Pattern's phone side: the airport's report, its runways and which way their patterns turn, or each hour those of another near it; when
// the sun rises and sets, the calendar, and the settings.
var phone = require('./core/phone');
var config = require('./core/config');
var traffic = require('./core/traffic');
var turn = require('./airfield');

var MOST = 40; // airports to take turns
var MILES = [1, 3, 5], FEET = [500, 1000, 3000]; // where the flight categories part (core/js/metar.js)

// What counts as low.
function low(id, name, limits, unit, def, sub) {
  return config.choice(id, name, [['off', 'Off']].concat(limits.map(function (n) { return [String(n), 'Under ' + String(n).replace(/(?=000$)/, ',') + ' ' + unit(n)]; })), { def: def, sub: sub });
}
var EITHER = [['visibility', MILES.map(String)], ['ceiling', FEET.map(String)]]; // what the rest needs: one of those on
function look(id, name, options, sub) { return config.choice(id, name, options, { watch: true, when: EITHER, sub: sub }); }
function limits(s) {
  return s.visibility === 'off' && s.ceiling === 'off' ? null : { visibility: Number(s.visibility) || 0, ceiling: Number(s.ceiling) || 0 };
}

function near(s) { return s.turns === 'hour'; }

function needs(s) {
  return { report: true, runways: true, lately: true, traffic: traffic, low: limits(s), sun: true, events: true, short: s.runway === 'short',
    near: near(s) && MOST, round: near(s) && Number(s.round) };
}

phone.run({
  name: 'Pattern',
  sections: [
    { title: 'Airport', settings: [phone.AIRPORT].concat(
      config.nearby('This airport', 'One nearby', 'At random, wherever the wind favors a runway. Its code is at the top.', '25')) },
    { title: 'Runway', settings: [
      config.choice('runway', 'If several suit the wind', [['long', 'Longest'], ['short', 'Shortest']]),
      config.choice('number', 'Its number', [['shown', 'Shown'], ['hidden', 'Hidden']], { watch: true })] },
    { title: 'Low weather', settings: [
      low('visibility', 'Low visibility', MILES, function (n) { return n === 1 ? 'mile' : 'miles'; }, '3', 'Fog, closing in on the plane'),
      low('ceiling', 'Low ceiling', FEET, function () { return 'ft'; }, '1000', 'Gray from the top, with gaps if it\u2019s broken'),
      look('strength', 'Strength', [['weather', 'By the weather'], ['light', 'Light'], ['medium', 'Medium'], ['heavy', 'Heavy']], 'Heavier the lower it gets'),
      look('lights', 'Runway lights', [['on', 'On'], ['off', 'Off']], 'At night they\u2019re always on'),
      look('beacon', 'Airport beacon', [['on', 'On'], ['off', 'Off']]),
      look('ring', 'Sky cover ring', [['off', 'Off'], ['on', 'On']], 'Round the edge: whole if overcast, in parts if broken, soft in fog')] },
    config.essentials([['Under the time', 'event'], ['At the bottom', 'date']], true)],
  needs: needs,
  airport: function (place, s, settings) {
    if (!near(s)) return place;
    var now = turn(place, Date.now() / 1000);
    settings.note('turns', 'hour', { text: 'Now ' + (now.here.whole || now.here.name) });
    return now;
  },
  // The next hour's airport, for the watch to turn to: from when, and its report.
  data: function (got, s) {
    var next = got.airport && got.airport.next;
    return next ? next.at + '\n' + phone.report(next.here, '', needs(s)) : '';
  }
});
