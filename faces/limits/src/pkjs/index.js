// Solo limits' phone side: the airport's report, the calendar, and the wearer's own limits, in the order of the face's
// columns.
var phone = require('./core/phone');
var config = require('./core/config');

phone.run({
  name: 'Solo limits',
  sections: [
    { title: 'Airport', settings: [phone.AIRPORT] },
    { title: 'Your limits, from your endorsement', settings: [
      config.knots('wind', 'Wind', 'The steady wind'),
      config.knots('cross', 'Crosswind', 'Gusts included'),
      config.knots('gust', 'Gust', 'How far the gusts are over the steady wind')] },
    config.essentials([['At the top', 'date'], ['At the bottom', 'event']])],
  needs: { report: true, runways: true, events: true },
  data: function (got, s) { return [s.wind, s.cross, s.gust].join('\t'); }
});
