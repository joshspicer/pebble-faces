// The Google Calendar plugin: upcoming events from Google Calendar via OAuth + incremental syncToken
// polling, serving the standard calendar/event source (and optional watch timeline pins).
var auth = require('./auth');
var format = require('./format');
var pins = require('./pins');
var settings = require('./settings');
var sync = require('./sync');

var SOURCE_KEY = 'calendar/event';
var VALID_FOR_MS = 90 * 1000;

function syncOptions(s, extra) {
  var opts = {
    calendars: s.calendars || [],
    showDeclined: s.declined === 'show'
  };
  if (extra) {
    Object.keys(extra).forEach(function (k) { opts[k] = extra[k]; });
  }
  return opts;
}

function pinOptions(s) {
  return {
    enabled: s.pins === 'on',
    reminders: s.reminders !== 'off'
  };
}

function loadSettings(signedIn) {
  var cals = sync.storedCalendars().items;
  return settings({ signedIn: signedIn, calendars: cals }).load();
}

function buildConfig(signedIn, internetBlocked, timelineDenied) {
  var cals = sync.storedCalendars().items;
  var state = sync.storedState();
  var s = settings({ signedIn: signedIn, calendars: cals }).load();
  var upcoming = signedIn ? sync.cachedUpcoming(syncOptions(s)) : [];
  var cfg = settings({
    signedIn: signedIn,
    email: auth.email(),
    calendars: cals,
    lastSyncAt: state.lastSyncAt,
    lastError: state.lastError,
    upcomingCount: upcoming.length,
    timelineDenied: timelineDenied
  });
  cfg.notice(internetBlocked ? {
    title: 'Permission needed',
    text: 'Allow Google Calendar to connect to ' + sync.API_HOST + ' under Permissions on this plugin\'s page.'
  } : null);
  return cfg;
}

function queryPermissions() {
  var net = sync.queryInternetPermission();
  var tl = (Pebble && Pebble.permissions && typeof Pebble.permissions.query === 'function')
    ? Promise.resolve(Pebble.permissions.query('Timeline')).catch(function () { return null; })
    : Promise.resolve(null);
  return Promise.all([net, tl]).then(function (pair) {
    return {
      internetBlocked: pair[0] !== null && pair[0] !== 'granted',
      timelineDenied: pair[1] === 'denied'
    };
  });
}

function errorCode(err) {
  var code = err && err.code;
  if (code === 'AUTH_REQUIRED' || code === 'PERMISSION_DENIED' || code === 'RATE_LIMITED' || code === 'PLUGIN_UNAVAILABLE') {
    return code;
  }
  return 'UNKNOWN';
}

Pebble.registerSourceHandler(function (request, respond) {
  if (!request || request.category !== 'calendar' || request.item !== 'event') {
    respond.error('PLUGIN_UNAVAILABLE');
    return;
  }
  auth.hasTokens().then(function (signedIn) {
    if (!signedIn) {
      respond.error('AUTH_REQUIRED', 'Sign in to Google Calendar in plugin settings.');
      return;
    }
    var s = loadSettings(true);
    return sync.sync(syncOptions(s, {
      fastFirst: !!request.first,
      fallbackToCache: true
    })).then(function (result) {
      var nowSec = Math.floor(Date.now() / 1000);
      return pins.syncPins(result.events, nowSec, pinOptions(s)).catch(function () {}).then(function () {
        respond.data({
          validUntilMs: Date.now() + VALID_FOR_MS,
          instances: format.instances(result.events, request)
        });
      });
    });
  }).catch(function (err) {
    console.error('Google Calendar source failed: ' + auth.redact(err && err.message || err));
    respond.error(errorCode(err), auth.redact(err && err.message || 'Google Calendar is unavailable.'));
  });
});

// Settings page (tools/plugin.js): asks what to show, saves choices, and handles Sign in / Sync / Sign out buttons.
Pebble.registerConfigHandler(function (message, respond) {
  function show() {
    return Promise.all([auth.hasTokens(), queryPermissions()]).then(function (both) {
      respond(buildConfig(both[0], both[1].internetBlocked, both[1].timelineDenied).shown());
    });
  }

  if (!message || (!message.save && !message.press)) {
    show();
    return;
  }

  auth.hasTokens().then(function (wasSignedIn) {
    var cfg = buildConfig(wasSignedIn, false, false);
    if (wasSignedIn && message.save) {
      cfg.save(encodeURIComponent(JSON.stringify(message.save)));
    }
    var s = cfg.load();

    function note(id, text, warn) {
      cfg.note(id, '', { text: text, warn: !!warn });
    }

    if (message.press === 'signin') {
      return auth.signIn().then(function () {
        var prevEmail = auth.email();
        var nextCfg = buildConfig(true, false, false);
        var nextSettings = nextCfg.load();
        return sync.sync(syncOptions(nextSettings, { forceFull: true, refreshCalendars: true })).then(function (res) {
          if (prevEmail && auth.email() && prevEmail !== auth.email()) pins.clearPins();
          var nowSec = Math.floor(Date.now() / 1000);
          return pins.syncPins(res.events, nowSec, pinOptions(nextSettings)).catch(function () {}).then(function () {
            nextCfg.note('signin', '', { text: '' });
            nextCfg.note('sync', '', {
              text: 'Connected: ' + res.events.length + ' upcoming ' + (res.events.length === 1 ? 'event' : 'events')
            });
            Pebble.refreshSources([SOURCE_KEY]);
          });
        });
      }).catch(function (err) {
        note('signin', auth.redact(err && err.message || 'Google sign-in failed.'), true);
      });
    }

    if (message.press === 'signout') {
      pins.clearPins();
      sync.clearCache();
      localStorage.removeItem('notes');
      return auth.clear().then(function () {
        Pebble.refreshSources([SOURCE_KEY]);
      });
    }

    if (!wasSignedIn) return null;

    if (message.press === 'sync') {
      return sync.sync(syncOptions(s, { forceFull: true, refreshCalendars: true })).then(function (res) {
        var nowSec = Math.floor(Date.now() / 1000);
        return pins.syncPins(res.events, nowSec, pinOptions(s)).then(function (pinRes) {
          var msg = 'Synced ' + res.events.length + ' upcoming ' + (res.events.length === 1 ? 'event' : 'events');
          if (s.pins === 'on' && pinRes.permission === 'denied') {
            msg += '. Timeline permission is off';
          }
          note('sync', msg, s.pins === 'on' && pinRes.permission === 'denied');
          Pebble.refreshSources([SOURCE_KEY]);
        });
      }).catch(function (err) {
        note('sync', auth.redact(err && err.message || 'Sync failed.'), true);
      });
    }

    // Settings saved (calendar selection, declined toggle, or timeline pin toggle).
    return sync.sync(syncOptions(s, { forceFull: false, fallbackToCache: true })).then(function (res) {
      var nowSec = Math.floor(Date.now() / 1000);
      return pins.syncPins(res.events, nowSec, pinOptions(s)).catch(function () {});
    }).catch(function () {}).then(function () {
      Pebble.refreshSources([SOURCE_KEY]);
    });
  }).then(show, function () { return show(); });
});
