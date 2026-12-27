// The Launches plugin: the next rocket launches, for any face or app (core/js/launches.js has the names;
// developer.repebble.com/guides/plugins). It keeps nothing between requests but what's in localStorage.
var launches = require('../../../../core/js/launches');
var net = require('../../../../core/js/net');
var settings = require('./settings');

var ANSWER_BY = 9000;                     // ms: the Index assistant waits 10 s for an answer (guides/plugins/targeting-index)
var ASK_AGAIN = 240;                      // seconds the schedule stands before it's asked again
var GOOD_FOR = 30 * 60, SOON_FOR = 5 * 60, SOON = 90 * 60; // seconds; the second with a launch this near

// done(all, or null if it can't be had)
function schedule(done) {
  var name = settings.load().mission;
  net.asker(net.fetcher(Date.now() + ANSWER_BY))('launches', launches.url(name), function (answer, heard) {
    done(answer && launches.read(answer, heard));
  }, ASK_AGAIN);
}

Pebble.registerSourceHandler(function (request, respond) {
  if (request.category !== launches.CATEGORY || request.item !== launches.ITEM) { respond.error('PLUGIN_UNAVAILABLE'); return; }
  schedule(function (all) {
    var now = Date.now() / 1000;
    if (!all) { respond.error('UNKNOWN', 'The launch schedule didn\'t answer'); return; }
    var soon = launches.ahead(all, now).some(function (l) { return l.exact && Math.abs(l.at - now) < SOON; });
    respond.data({ validUntilMs: Date.now() + (soon ? SOON_FOR : GOOD_FOR) * 1000, instances: launches.instances(all, now) });
  });
});

// The settings page (tools/plugin.js) asks what to show, and sends what's saved.
Pebble.registerConfigHandler(function (message, respond) {
  if (!message || !message.save) { respond(settings.shown()); return; }
  settings.save(encodeURIComponent(JSON.stringify(message.save)));
  Pebble.refreshSources([launches.CATEGORY + '/' + launches.ITEM]);
  var name = settings.load().mission;
  if (!name) { respond(settings.shown()); return; }
  schedule(function (all) {
    var next = all && launches.ahead(all, Date.now() / 1000)[0];
    if (all) settings.note('mission', name, next ? { text: next.name + ', ' + next.date } : { text: 'No launch by that name', warn: true });
    respond(settings.shown());
  });
});
