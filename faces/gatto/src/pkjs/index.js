// Il gatto's phone side: the calendar and the weather, and the plan of scenes they make (core/js/moments.js).
var phone = require('./core/phone');
var moments = require('./core/moments');
var config = require('./core/config');
var scenes = require('./scenes');

var STATE = 'moments'; // localStorage: which cards are dealt

phone.run({
  name: 'Il gatto',
  sections: [config.essentials([['Under the time', 'event', { id: 'spot2' }],
    ['At the bottom', 'date', { id: 'spot1', only: ['date', 'utc', 'date_utc', 'none', 'picks'] }]], true, 'SAB 26')],
  needs: { events: true, weather: true },
  data: function (got, s, events) {
    var plan = moments.plan({ now: Date.now() / 1000, weather: moments.hours(got.weather), south: !!got.weather && got.weather.latitude < 0,
      events: events.map(function (e) { return { start: e[0], title: e[1], end: e[2] || e[0] }; }) }, scenes, config.parse(localStorage.getItem(STATE)));
    localStorage.setItem(STATE, JSON.stringify(plan.state));
    return moments.encode(plan.scenes);
  }
});
