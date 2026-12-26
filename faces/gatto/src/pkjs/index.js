// Il gatto's phone side: the calendar, and the settings.
var phone = require('./core/phone');
var essentials = require('./core/config').essentials;

phone.run({
  name: 'Il gatto',
  sections: [essentials([['By the time', 'date', { only: ['date', 'utc', 'none'] }], ['At the bottom', 'event']])],
  needs: { events: true }
});
