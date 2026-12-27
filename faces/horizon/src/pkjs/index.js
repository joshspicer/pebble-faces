// Horizon's phone side: its styles, and what each needs: the sun and the weather (Sky), the kind of each event (Calipers, Next stop) or the
// launch schedule (T-minus).
var phone = require('./core/phone');
var config = require('./core/config');
var launches = require('./launches');
var kinds = require('./kinds');
var pictures = require('./pictures');
var skies = require('./skies');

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
  needs: function (s) { return { events: true, sun: s.style === 'sky' }; },
  fetch: function (ask, s) { if (s.style === 'tminus') ask('launches', launches.url(s.launch), null, ASK_AGAIN); },
  data: function (got, s, events) {
    if (s.style === 'sky') return skies.data(got.weather, Date.now() / 1000);
    if (s.style === 'station' || s.style === 'calipers') return kinds.data(events, Date.now() / 1000);
    if (s.style !== 'tminus' || !got.launches) return undefined; // the watch keeps what it has
    return launches.data(got.launches, got.launchesAt, Date.now() / 1000);
  }
});
