// The Airport weather plugin: an airport's report, its forecast by hour and the reports near it, and the wearer's own limits, for any
// face or app (core/js/source.js has the names; developer.repebble.com/guides/plugins). It keeps nothing between requests but what's
// in localStorage.
var airports = require('../../../../core/js/airport');
var net = require('../../../../core/js/net');
var source = require('../../../../core/js/source');
var traffic = require('../../../../core/js/traffic');
var settings = require('./settings');

var POSITION_AGE = 10 * 60, GOOD_FOR = 15 * 60, PART_FOR = 5 * 60; // seconds; the last for an answer with something missing
// ms: Pebble waits 20 s for an answer, and the service can take as long over the first of its kind. One that's after a part is quick
// to answer, and may be the Index assistant, which waits 10 s (guides/plugins/targeting-index).
var ANSWER_BY = 17000, PART_BY = 9000, POSITION_BY = 4000, SAVE_BY = 30000;

function answer(respond, instances, good) {
  respond.data({ validUntilMs: Date.now() + good * 1000, instances: instances });
}

// done(place, whole) by `until` (ms): what hasn't come by then, or fails, is left out, and it isn't whole.
function gather(id, at, want, until, done) {
  var whole = true, ask = net.asker(net.fetcher(until, function () { whole = false; }));
  airports.gather(ask, id, at, want, Date.now() / 1000, function (place) { done(place, whole); });
}

// What to get for a request, which may say the properties it's after and the most instances it takes.
function wanted(request) {
  function any(names) { return !request.properties || request.properties.some(function (p) { return names.test(p); }); }
  return { runways: any(/runway|wind$|crosswind/), forecast: any(/^hourly_|^forecast/), near: request.limit ? request.limit - 1 : true };
}

function airport(request, respond) {
  var id = settings.load().airport, want = wanted(request), until = Date.now() + (request.properties || request.limit ? PART_BY : ANSWER_BY);
  function done(place, whole) {
    if (place) answer(respond, source.instances(place, traffic), whole ? GOOD_FOR : PART_FOR);
    else respond.error('UNKNOWN', 'aviationweather.gov didn\'t answer');
  }
  if (id) { gather(id, null, want, until, done); return; }
  net.position(POSITION_AGE, function (at) {
    if (at) gather('', at, want, until, done); else respond.error('UNKNOWN', 'The phone gave no position');
  }, POSITION_BY);
}

Pebble.registerSourceHandler(function (request, respond) {
  if (request.category === source.CATEGORY && request.item === source.AIRPORT) airport(request, respond);
  else if (request.category === source.CATEGORY && request.item === source.LIMITS) answer(respond, source.limitInstances(settings.load()), 24 * 3600);
  else respond.error('PLUGIN_UNAVAILABLE');
});

// The settings page (tools/plugin.js) asks what to show, and sends what's saved.
Pebble.registerConfigHandler(function (message, respond) {
  if (!message || !message.save) { respond(settings.shown()); return; }
  settings.save(encodeURIComponent(JSON.stringify(message.save)));
  Pebble.refreshSources([source.CATEGORY + '/' + source.AIRPORT, source.CATEGORY + '/' + source.LIMITS]);
  var id = settings.load().airport;
  if (!id) { respond(settings.shown()); return; }
  gather(id, null, {}, Date.now() + SAVE_BY, function (place) {
    if (place) settings.note('airport', id, place.here ? { text: place.here.name } : { text: 'No reports from here', warn: true });
    respond(settings.shown());
  });
});
