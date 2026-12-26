// Sectional's phone side: the airport's report, and the calendar.
var phone = require('./core/phone');
var essentials = require('./core/config').essentials;

phone.run({
  name: 'Sectional',
  sections: [{ title: 'Airport', settings: [phone.AIRPORT] }, essentials([['Under the airport', 'date_utc'], ['Over the time', 'event']])],
  needs: { report: true, events: true }
});
