// Sectional's phone side: the chart under the wearer, the airport's report, and the calendar.
var phone = require('./core/phone');
var config = require('./core/config');

var MOST = 40; // airports to take turns

phone.run({
  name: 'Sectional',
  sections: [{ title: 'Airport', settings: [phone.AIRPORT] },
    { title: 'The chart', settings: config.nearby('Around me', 'An airport nearby', 'At random, while you\u2019re still. It follows you as you move.', '50', { watch: true }) },
    config.essentials([['Under the airport', 'date_utc'], ['Over the time', 'event']], true),
    { title: 'About the chart', settings: [], text: 'Not for navigation. Water \u00a9 OpenStreetMap contributors, \u00a9 OpenMapTiles, from OpenFreeMap. ' +
      'Terrain Tiles on AWS (Mapzen; USGS 3DEP and others). Airports from aviationweather.gov, airspace from the FAA (United States only). ' +
      'To draw it, your phone asks them for the area round you.' }],
  needs: function (s) { return { report: true, events: true, near: s.turns === 'hour' && MOST, round: s.turns === 'hour' && Number(s.round) }; },
  place: require('./following').follow
});
