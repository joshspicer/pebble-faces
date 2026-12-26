// Pattern's phone side: the calendar, and the settings.
var phone = require('./core/phone');
var essentials = require('./core/config').essentials;

phone.run({ name: 'Pattern', sections: [essentials([['Under the leg', 'date'], ['At the bottom', 'event']])], needs: { events: true } });
