// Horizon's phone side: its styles, and for the two that need them the sun (Sky) or the launch schedule (T-minus).
var phone = require('./core/phone');
var config = require('./core/config');
var launches = require('./launches');
var pictures = require('./pictures');

var ASK_AGAIN = 240; // seconds the schedule stands before it's asked again

function style(id, name, sub) { return [id, name, sub, { picture: pictures[id] }]; }

phone.run({
  name: 'Horizon',
  sections: [
    config.style([
      style('sky', 'Sky', 'The sun where it is, and when it sets or rises'),
      style('calipers', 'Calipers', 'The gap to your next event, closing'),
      style('station', 'Next stop', 'A Japanese station sign, your next event the next stop'),
      style('tminus', 'T-minus', 'The countdown to a rocket launch')
    ], [config.text('launch', 'Mission', 'A name, such as Artemis. Empty is the next launch.',
      function (v) { return v.trim().substring(0, 40); }, { words: true, placeholder: 'Next launch', when: ['style', ['tminus']] })]),
    config.essentials([['First line', 'date'], ['Second line', 'event', { sub: 'Calipers and Next stop show your next event already' }]])],
  needs: function (s) { return { events: true, sun: s.style === 'sky' }; },
  fetch: function (ask, s) { if (s.style === 'tminus') ask('launches', launches.url(s.launch), null, ASK_AGAIN); },
  data: function (got, s) {
    if (s.style !== 'tminus' || !got.launches) return undefined; // the watch keeps what it has
    return launches.data(got.launches, got.launchesAt, Date.now() / 1000);
  }
});
