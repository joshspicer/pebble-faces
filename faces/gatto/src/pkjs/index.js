// Il gatto's phone side: the calendar and the weather, and the plan of scenes they make (core/js/moments.js).
var phone = require('./core/phone');
var moments = require('./core/moments');
var config = require('./core/config');
var scenes = require('./scenes');

var STATE = 'moments'; // localStorage: which cards are dealt

phone.run({
  name: 'Il gatto',
  sections: [{ title: 'The cat', settings: [config.choice('every', 'Moves', [['60', 'Every hour'], ['30', 'Every half hour'], ['120', 'Every 2 hours']],
    { sub: 'And as your events come near, begin and end' })] },
  config.essentials([['Under the time', 'event', { id: 'spot2' }],
    ['At the bottom', 'date', { id: 'spot1', only: ['date', 'utc', 'date_utc', 'none', 'picks', 'auto'] }]], true, 'SAB 26')],
  needs: { events: true, weather: true },
  data: function (got, s, events) {
    var plan = moments.plan({ now: Date.now() / 1000, near: config.near(s), weather: moments.hours(got.weather), south: !!got.weather && got.weather.latitude < 0,
      events: events.map(function (e) { return { start: e[0], title: e[1], end: e[2] || e[0] }; }) }, { decks: scenes.decks, outdoors: scenes.outdoors, every: s.every * 60 }, config.parse(localStorage.getItem(STATE)));
    localStorage.setItem(STATE, JSON.stringify(plan.state));
    return moments.encode(plan.scenes);
  }
});
