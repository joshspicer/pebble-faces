// Sectional's phone side: the chart under the wearer, the airport's report, and the calendar.
var phone = require('./core/phone');
var config = require('./core/config');
var following = require('./following');

var MOST = 40; // airports to take turns

phone.run({
  name: 'Sectional',
  sections: [{ title: 'The chart', settings: config.nearby('Around me', 'An airport nearby',
    'At random, while you\u2019re still. It follows you as you move. The airport line says which it is.', '50', { watch: true })
    .concat([config.choice('line', 'Airport line', [['no', 'Off'], ['yes', 'On']], { watch: true, sub: 'Its name and weather, and how far you\u2019ve come' }),
      config.choice('colors', 'Colors', [['sun', 'Follow the sun'], ['light', 'Light'], ['dark', 'Dark']], { watch: true, sub: 'Dark from sunset to sunrise there' }),
      config.choice('ports', 'Airports', [['on', 'Weather', undefined, { means: 'Green is VFR, blue MVFR, red IFR, magenta LIFR, gray no report. Beacons flash after dark.' }],
        ['off', 'Plain', undefined, { means: 'Blue has a tower, magenta doesn\u2019t' }]], { watch: true }),
      config.choice('life', 'Life on the chart', [['on', 'On'], ['off', 'Off']], { watch: true,
        sub: 'A plane, ferries, and ripples with the wind, while the backlight is on. Decoration, not live traffic.' })]) },
    { title: 'Airport', when: [['line', ['yes']], ['turns', ['hour']]], settings: [phone.AIRPORT] },
    config.essentials([['Under the time', 'date_utc'], ['Over the time', 'event']], true),
    { title: 'About the chart', settings: [], text: 'Not for navigation. Water and ferries \u00a9 OpenStreetMap contributors, \u00a9 OpenMapTiles, from OpenFreeMap. ' +
      'Terrain Tiles on AWS (Mapzen; USGS 3DEP and others). Airports from aviationweather.gov, airspace from the FAA (United States only). ' +
      'To draw it, your phone asks them for the area round you.' }],
  needs: function (s) { 
    var hourly = s.turns === 'hour';
    return { report: s.line === 'yes' || hourly, events: true, near: hourly && MOST, round: hourly && Number(s.round) };
  },
  place: function (at, live, get, done, near, s) { following.follow(at, live, get, done, near, s.ports === 'on' || s.life === 'on'); }
});
