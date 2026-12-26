// Una frase's phone side: the weather now, and the calendar.
require('./core/phone').run({
  name: 'Una frase',
  needs: { weather: true, events: true },
  data: function (got) {
    var w = got.weather && got.weather.current;
    return w ? [w.time, w.weather_code, Math.round(w.temperature_2m), w.is_day].join('\t') : '';
  }
});
