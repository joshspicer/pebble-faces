// Pattern's phone side: the airport's report and its runways, when the sun rises and sets, the calendar, and the settings.
var phone = require('./core/phone');
var essentials = require('./core/config').essentials;

phone.run({
  name: 'Pattern',
  sections: [{ title: 'Airport', settings: [phone.AIRPORT] },
    essentials([['Under the leg', 'date'], ['At the bottom', 'event']], true)],
  needs: { report: true, runways: true, sun: true, events: true }
});
