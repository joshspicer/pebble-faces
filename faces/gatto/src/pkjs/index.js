// Il gatto's phone side: the calendar and the weather, and the plan of scenes they make (core/js/moments.js).
var phone = require('./core/phone');
var moments = require('./core/moments');
var config = require('./core/config');
var scenes = require('./scenes');

var STATE = 'moments'; // localStorage: which cards are dealt

// The forecast by the hour; [] without one.
function hours(w) {
  var h = w && w.hourly;
  return h ? h.time.map(function (t, i) { return { start: t, code: h.weather_code[i], temp: h.temperature_2m[i], day: !!h.is_day[i] }; }) : [];
}

phone.run({
  name: 'Il gatto',
  sections: [config.essentials([['By the time', 'date', { only: ['date', 'utc', 'none'] }], ['At the bottom', 'event']], true)],
  needs: { events: true, weather: true },
  data: function (got, s, events) {
    var plan = moments.plan({ now: Date.now() / 1000, weather: hours(got.weather), south: !!got.weather && got.weather.latitude < 0,
      events: events.map(function (e) { return { start: e[0], title: e[1], end: e[2] || e[0] }; }) }, scenes, config.parse(localStorage.getItem(STATE)));
    localStorage.setItem(STATE, JSON.stringify(plan.state));
    return moments.encode(plan.scenes);
  }
});
