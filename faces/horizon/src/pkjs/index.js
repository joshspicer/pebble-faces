// Horizon's phone side: its styles, and what each needs: the sun and the weather (Sky), the kind of each event (Calipers, Next stop) or the
// next launch (T-minus): from the Launches plugin, if the wearer has it and names no mission here, or else from the schedule itself.
var phone = require('./core/phone');
var config = require('./core/config');
var launches = require('./core/launches');
var countdown = require('./countdown');
var kinds = require('./kinds');
var pictures = require('./pictures');
var skies = require('./skies');

var DAY = 24 * 3600;
var ASK_AGAIN = 240; // seconds the schedule stands before it's asked again

function style(id, name, sub) { return [id, name, sub, { picture: pictures[id] }]; }

phone.run({
  name: 'Horizon',
  sections: [
    config.style([
      style('sky', 'Sky', 'The sun and moon where they are, in the weather there is'),
      style('calipers', 'Calipers', 'The gap to your next event, closing, in its color'),
      style('station', 'Next stop', 'A Japanese station sign, your next event the next stop on its line'),
      style('tminus', 'T-minus', 'The countdown to a rocket launch')
    ], [config.text('launch', 'Mission', 'A name, such as Artemis. Empty is the next launch.',
      function (v) { return v.trim().substring(0, 40); }, { words: true, placeholder: 'Next launch', when: ['style', ['tminus']] })]),
    config.essentials([['First line', 'date'], ['Second line', 'event', { sub: 'Calipers and Next stop show your next event already' }]], true)],
  // Calipers and Next stop are for an event that's still to come through this hour.
  idle: function (style, events, live, now) {
    var next = events.filter(function (e) { return e[0] > now; })[0];
    return (style === 'calipers' || style === 'station') && !(next && next[0] >= Math.ceil(now / 3600) * 3600 && next[0] < now + DAY);
  },
  needs: function (s) { return { events: true, sun: s.style === 'sky' }; },
  sources: function (s) { return s.style === 'tminus' && !s.launch ? { launches: { category: launches.CATEGORY, item: launches.ITEM, read: launches.from } } : {}; },
  fetch: function (ask, s, got) {
    if (s.style === 'tminus' && (s.launch || !got.plugins.launches)) ask('launches', launches.url(s.launch), null, ASK_AGAIN);
  },
  data: function (got, s, events) {
    if (s.style === 'sky') return skies.data(got.weather, Date.now() / 1000);
    if (s.style === 'station' || s.style === 'calipers') return kinds.data(events, Date.now() / 1000);
    var all = got.launches ? launches.read(got.launches, got.launchesAt) : !s.launch && got.plugins.launches;
    return s.style === 'tminus' && all ? countdown(all, Date.now() / 1000) : undefined; // the watch keeps what it has
  }
});
