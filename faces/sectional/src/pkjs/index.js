// Sectional's phone side: the airport's report.
var phone = require('./core/phone');

phone.run({
  name: 'Sectional',
  sections: [{ title: 'Airport', settings: [phone.AIRPORT] }],
  needs: { report: true }
});
