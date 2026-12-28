// The Date and Zulu plugin: the date and the time in UTC as the wearer likes them written, for any face or app (core/js/clock.js has the
// names; developer.repebble.com/guides/plugins). It needs no permission and no network.
//
// Pebble asks a plugin again a set time after its last answer, runs it only for that, and gives it 20 s (coredevices/mobileapp, JsPlugin.kt).
// So one asked shortly before a minute answers as it begins. Asked every 24 s (package.json), the first minutes may come up to that much late,
// and from then on it's asked twice a minute: 24 s into it, and 12 s before the next.
var clock = require('../../../../core/js/clock'), page = require('./settings');

var HOLD = 18000, MINUTE = 60000, JUST = 20; // ms: the longest wait, and past the minute, so it isn't still the last one

function instances(item, now) {
  var f = page.formats(page.settings().load(), now), p = {};
  Object.keys(f).forEach(function (k) { p[k] = { shortText: { text: item === clock.FORMAT ? f[k] : clock.say(f[k], now) } }; });
  return [{ instanceId: 'clock', properties: p }];
}

Pebble.registerSourceHandler(function (request, respond) {
  function answer() {
    var now = Date.now(), env = { instances: instances(request.item, now / 1000) };
    if (request.item === clock.NOW) env.validUntilMs = now - now % MINUTE + MINUTE;
    respond.data(env);
  }
  if (request.category !== clock.CATEGORY || [clock.NOW, clock.FORMAT].indexOf(request.item) < 0) { respond.error('PLUGIN_UNAVAILABLE'); return; }
  var left = MINUTE - Date.now() % MINUTE;
  if (request.item === clock.NOW && !request.first && left <= HOLD) setTimeout(answer, left + JUST);
  else answer();
});

// The settings page (tools/plugin.js) asks what to show, now or for what's on it, and sends what's saved.
Pebble.registerConfigHandler(function (message, respond) {
  if (message && message.draft) { respond(page.settings(message.draft).shown()); return; }
  if (message && message.save) {
    page.settings().save(encodeURIComponent(JSON.stringify(message.save)));
    Pebble.refreshSources([clock.CATEGORY + '/' + clock.NOW, clock.CATEGORY + '/' + clock.FORMAT]);
    var v = page.settings().load(), can = v.zone === 'none' || page.formats(v, Date.now() / 1000).other_zone;
    page.settings().note('zone', v.zone, { text: can ? '' : 'This phone can\u2019t say the time there', warn: true });
  }
  respond(page.settings().shown());
});
