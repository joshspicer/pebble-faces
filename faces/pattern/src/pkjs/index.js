// Pattern's phone side: the airport's report, its runways and which way their patterns turn, or each hour those of another near it; when
// the sun rises and sets, the calendar, and the settings.
var phone = require('./core/phone');
var config = require('./core/config');
var traffic = require('./core/traffic');
var turn = require('./airfield');

var MOST = 40; // airports to take turns

function near(s) { return s.turns === 'hour'; }

phone.run({
  name: 'Pattern',
  sections: [
    { title: 'Airport', settings: [phone.AIRPORT,
      config.turns('This airport', 'One nearby', 'At random, wherever the wind favors a runway. Its code is at the top.'),
      config.choice('round', 'How near', [['10', '10 NM'], ['25', '25 NM'], ['50', '50 NM']], { def: '25', when: ['turns', ['hour']] })] },
    { title: 'Runway', settings: [
      config.choice('runway', 'If several suit the wind', [['long', 'Longest'], ['short', 'Shortest']]),
      config.choice('number', 'Its number', [['shown', 'Shown'], ['hidden', 'Hidden']], { watch: true })] },
    config.essentials([['Under the time', 'event'], ['At the bottom', 'date']], true)],
  needs: function (s) {
    return { report: true, runways: true, lately: true, traffic: traffic, sun: true, events: true, short: s.runway === 'short',
      near: near(s) && MOST, round: near(s) && Number(s.round) };
  },
  airport: function (place, s, settings) {
    if (!near(s)) return place;
    var now = turn(place, Date.now() / 1000);
    settings.note('turns', 'hour', { text: 'Now ' + (now.here.whole || now.here.name) });
    return now;
  },
  // The next hour's airport, for the watch to turn to: from when, and its report.
  data: function (got) {
    var next = got.airport && got.airport.next;
    return next ? next.at + '\n' + phone.report(next.here, '', traffic) : '';
  }
});
