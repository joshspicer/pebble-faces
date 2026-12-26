// Solo limits' phone side: the airport's report, and the wearer's own limits, in the order of the face's columns.
var phone = require('./core/phone');
var knots = require('./core/config').knots;

phone.run({
  name: 'Solo limits',
  sections: [
    { title: 'Airport', settings: [phone.AIRPORT] },
    { title: 'Your limits, from your endorsement', settings: [
      knots('wind', 'Wind', 'The steady wind'),
      knots('cross', 'Crosswind', 'Gusts included'),
      knots('gust', 'Gust', 'How far the gusts are over the steady wind')] }],
  needs: { report: true, runways: true },
  data: function (got, s) { return [s.wind, s.cross, s.gust].join('\t'); }
});
