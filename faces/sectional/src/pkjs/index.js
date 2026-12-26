// Sectional's phone side: the chart under the wearer, the airport's report, and the calendar.
var phone = require('./core/phone');
var essentials = require('./core/config').essentials;

phone.run({
  name: 'Sectional',
  sections: [{ title: 'Airport', settings: [phone.AIRPORT] },
    essentials([['Under the airport', 'date_utc'], ['Over the time', 'event']], true),
    { title: 'About the chart', settings: [], text: 'Not for navigation. Water \u00a9 OpenStreetMap contributors, \u00a9 OpenMapTiles, from OpenFreeMap. ' +
      'Terrain Tiles on AWS (Mapzen; USGS 3DEP and others). Airports from aviationweather.gov, airspace from the FAA (United States only). ' +
      'To draw it, your phone asks them for the area round you.' }],
  needs: { report: true, events: true },
  place: require('./following').follow
});
