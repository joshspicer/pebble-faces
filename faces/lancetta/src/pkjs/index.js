// La lancetta's phone side: its styles, the sun for Ora italica, the weather for Una frase, and for the styles that choose their
// words, the words that go with what's on (words.js).
var phone = require('./core/phone');
var config = require('./core/config');
var pictures = require('./pictures');
var words = require('./words');

function style(id, name, sub) { return [id, name, sub, { picture: pictures[id] }]; }

phone.run({
  name: 'La lancetta',
  sections: [
    config.style([
      style('lancetta', 'La lancetta', '“E” down the right, “meno” up the left'),
      style('parole', 'A parole', 'The time in words. Two flicks for the exact minute.'),
      style('frase', 'Una frase', 'Time, weather and next event in sentences'),
      style('carta', 'Carta', 'A card an hour, to fill in. Two flicks for the answer.'),
      style('italica', 'Ora italica', 'Hours counted from sunset'),
      style('coniugazione', 'Coniugazione', 'A verb an hour, a person every ten minutes'),
      style('mercato', 'Al mercato', 'The hour is how many you bought'),
      style('tombola', 'Tombola', 'The minute, and what it means in Naples')]),
    config.essentials([['First line', 'date'], ['Second line', 'event', { sub: 'La lancetta’s own dial has room for the first only' }]], { when: ['style', ['mercato']] }, 'SAB 26')],
  needs: function (s) { return { events: true, weather: s.style === 'frase' || words.has(s.style), sun: s.style === 'italica' }; },
  data: function (got, s, events) {
    if (words.has(s.style)) return words.plan(s.style, got.weather, events, Date.now() / 1000, config.near(s));
    var w = got.weather && got.weather.current;
    return w ? [w.time, w.weather_code, Math.round(w.temperature_2m), w.is_day].join('\t') : '';
  }
});
