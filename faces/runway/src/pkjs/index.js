// Runway's phone side: the airport's report and the wearer's own crosswind limit.
var phone = require('./core/phone');
var knots = require('./core/config').knots;

phone.run({
  name: 'Runway',
  sections: [{ title: 'Wind', settings: [phone.AIRPORT,
    knots('limit', 'Your crosswind limit', 'The crosswind gets a solid block over it, gusts included')] }],
  needs: { report: true, runways: true },
  data: function (got, s) { return s.limit; }
});
