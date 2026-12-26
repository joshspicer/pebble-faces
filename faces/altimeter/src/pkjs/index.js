// Altimeter's phone side: the airport's altimeter setting, and the calendar for the mark at the edge.
var phone = require('./core/phone');

phone.run({
  name: 'Altimeter',
  sections: [{ title: 'Airport', settings: [phone.AIRPORT] }],
  needs: { report: true, events: true }
});
