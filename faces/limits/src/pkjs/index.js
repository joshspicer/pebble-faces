// Solo limits' phone side: the airport's report, its forecast, the reports near it and the calendar, against the wearer's own limits.
var ahead = require('./ahead');
var phone = require('./core/phone');
var config = require('./core/config');

phone.run({
  name: 'Solo limits',
  sections: [
    { title: 'Airport', settings: [phone.AIRPORT] },
    { title: 'Your limits, from your endorsement', settings: config.limits() },
    config.essentials([['At the top', 'date'], ['At the bottom', 'event']])],
  needs: { report: true, runways: true, forecast: true, near: true, events: true },
  data: function (got, s, events) {
    var shared = got.limits || {};
    return ahead.encode(['wind', 'cross', 'gust'].map(function (id) { return s[id] || shared[id] || ''; }), got.airport, events, Date.now() / 1000);
  }
});
