var launches = require('./core/launches');

// DATA for T-minus: when the schedule was asked, liftoff, how exact, the state, the mission, the site and the date.
module.exports = function (all, now) {
  var l = launches.ahead(all, now)[0];
  if (!l) return String(Math.floor(all.heard || now));
  return [Math.floor(all.heard), l.at, l.exact, l.state, l.name.substring(0, 38), l.site.substring(0, 38), l.date].join('\t').replace(/\n/g, ' ');
};
