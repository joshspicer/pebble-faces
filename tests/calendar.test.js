// node tests/calendar.test.js — Google Calendar plugin: OAuth token lifecycle, incremental syncToken
// polling, calendar/event schema & edge cases, settings UI, and optional watch timeline pin sync.
process.env.TZ = 'America/Los_Angeles';
var assert = require('assert');
var path = require('path');
var watchCalendar = require('../core/js/calendar');
var manifest = require('../plugins/calendar/package.json').pebble;
var P = '../plugins/calendar/src/plugin/';

var kept = {}, secret = {}, perms = {}, calls = [], insertedPins = [], deletedPins = [], stale = [];
var oauthImpl = null, fetchImpl = null, on = {}, realNow = Date.now;
var nowMs = Date.parse('2026-12-30T18:00:00Z'); // 10:00 local (PST)
var tests = [], failed = 0;

global.localStorage = {
  getItem: function (k) { return k in kept ? kept[k] : null; },
  setItem: function (k, v) { kept[k] = String(v); },
  removeItem: function (k) { delete kept[k]; }
};

global.fetch = function (url, opts) {
  calls.push({ url: url, opts: opts });
  return Promise.resolve().then(function () { return fetchImpl(url, opts); });
};

global.Pebble = {
  secureStorage: {
    getItem: function (k) { return Promise.resolve(k in secret ? secret[k] : null); },
    setItem: function (k, v) { secret[k] = String(v); return Promise.resolve(); },
    removeItem: function (k) { delete secret[k]; return Promise.resolve(); }
  },
  oauth: {
    authorize: function (slug) { return Promise.resolve().then(function () { return oauthImpl.authorize(slug); }); },
    refresh: function (slug, token) { return Promise.resolve().then(function () { return oauthImpl.refresh(slug, token); }); }
  },
  permissions: {
    query: function (name) { return Promise.resolve(name in perms ? perms[name] : 'granted'); }
  },
  insertTimelinePin: function (pin) { insertedPins.push(pin); },
  deleteTimelinePin: function (id) { deletedPins.push(id); },
  refreshSources: function (keys) { stale.push(keys); },
  registerSourceHandler: function (f) { on.source = f; },
  registerConfigHandler: function (f) { on.config = f; }
};

function reset() {
  kept = {};
  secret = {};
  perms = { 'Internet/www.googleapis.com': 'granted', 'Timeline': 'granted' };
  calls = [];
  insertedPins = [];
  deletedPins = [];
  stale = [];
  nowMs = Date.parse('2026-12-30T18:00:00Z');
  Date.now = function () { return nowMs; };
  oauthImpl = {
    authorize: function () {
      return { access_token: 'ya29.initial-token', broker_refresh: 'br-1', expires_in: 3600 };
    },
    refresh: function () {
      return { access_token: 'ya29.refreshed-token', broker_refresh: 'br-2', expires_in: 3600 };
    }
  };
  fetchImpl = function () { throw new Error('unexpected fetch'); };
}

function loadFresh() {
  on = {};
  Object.keys(require.cache).forEach(function (k) {
    if (k.indexOf(path.join('plugins', 'calendar', 'src', 'plugin')) >= 0) delete require.cache[k];
  });
  var origError = console.error;
  console.error = function () {};
  require(P + 'index');
  console.error = origError;
}

function runSource(req) {
  loadFresh();
  var origError = console.error;
  console.error = function () {};
  return new Promise(function (resolve) {
    on.source(req || { category: 'calendar', item: 'event' }, {
      data: function (env) { console.error = origError; resolve({ ok: true, env: env }); },
      error: function (code, msg) { console.error = origError; resolve({ ok: false, code: code, message: msg }); }
    });
  });
}

function runConfig(msg) {
  loadFresh();
  return new Promise(function (resolve) {
    on.config(msg, resolve);
  });
}

function httpJson(status, body) {
  return {
    status: status,
    ok: status >= 200 && status < 300,
    text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); }
  };
}

function parseUrl(u) {
  var q = u.indexOf('?'), pathPart = q >= 0 ? u.slice(0, q) : u, params = {};
  if (q >= 0) {
    u.slice(q + 1).split('&').forEach(function (pair) {
      var eq = pair.indexOf('=');
      if (eq >= 0) params[decodeURIComponent(pair.slice(0, eq))] = decodeURIComponent(pair.slice(eq + 1));
    });
  }
  return { path: pathPart, params: params };
}

function makeMockGoogle(state) {
  return function (url, opts) {
    assert.ok(opts && opts.headers && opts.headers.Authorization && opts.headers.Authorization.indexOf('Bearer ') === 0, 'sends bearer token');
    if (state.onAuth && state.onAuth(opts.headers.Authorization) === 401) {
      return httpJson(401, { error: { message: 'Invalid Credentials' } });
    }
    var u = parseUrl(url);
    if (u.path.endsWith('/users/me/calendarList')) {
      return httpJson(200, { items: state.calendars });
    }
    var m = /\/calendars\/([^/]+)\/events$/.exec(u.path);
    if (!m) return httpJson(404, { error: { message: 'Unknown path' } });
    var calId = decodeURIComponent(m[1]);
    var cal = state.eventsByCal[calId];
    if (!cal) return httpJson(404, { error: { message: 'Not Found' } });
    if (cal.status && cal.status !== 200) return httpJson(cal.status, { error: { message: cal.error || 'Error' } });
    if (u.params.syncToken) {
      if (cal.goneOnToken && u.params.syncToken === cal.goneOnToken) {
        return httpJson(410, { error: { message: 'Sync token is no longer valid' } });
      }
      var delta = cal.delta || [];
      cal.delta = [];
      return httpJson(200, { items: delta, nextSyncToken: cal.syncToken });
    }
    if (u.params.singleEvents === 'true') {
      return httpJson(200, { items: cal.window || [] });
    }
    // Lightweight syncToken init (no singleEvents, fields=nextPageToken,nextSyncToken)
    assert.strictEqual(u.params.fields, 'nextPageToken,nextSyncToken');
    return httpJson(200, { nextSyncToken: cal.syncToken });
  };
}

function sampleGoogleState() {
  return {
    calendars: [
      { id: 'alex@example.com', summary: 'Personal', primary: true, selected: true, backgroundColor: '#4285f4', defaultReminders: [{ method: 'popup', minutes: 10 }] },
      { id: 'work@group.calendar.google.com', summary: 'Work', primary: false, selected: true, backgroundColor: '#0b8043', defaultReminders: [{ method: 'popup', minutes: 15 }] },
      { id: 'holidays@group.calendar.google.com', summary: 'Holidays', primary: false, selected: false, backgroundColor: '#f6bf26' }
    ],
    eventsByCal: {
      'alex@example.com': {
        syncToken: 'tok-p-1',
        window: [
          {
            id: 'ev-past',
            status: 'confirmed',
            summary: 'Already Over',
            start: { dateTime: '2026-12-30T08:00:00-08:00' },
            end: { dateTime: '2026-12-30T09:00:00-08:00' }
          },
          {
            id: 'ev-ongoing',
            status: 'confirmed',
            summary: 'Morning Standup',
            location: 'Room 4B',
            description: '<p>Daily sync &amp; <b>demo</b><br>Zoom link</p>',
            start: { dateTime: '2026-12-30T09:45:00-08:00' },
            end: { dateTime: '2026-12-30T10:15:00-08:00' },
            recurringEventId: 'standup-master'
          },
          {
            id: 'ev-allday',
            status: 'confirmed',
            summary: 'New Year Eve Prep',
            start: { date: '2026-12-30' },
            end: { date: '2026-12-31' }
          },
          {
            id: 'ev-declined',
            status: 'confirmed',
            summary: 'Optional Sync',
            start: { dateTime: '2026-12-30T11:00:00-08:00' },
            end: { dateTime: '2026-12-30T11:30:00-08:00' },
            attendees: [{ email: 'alex@example.com', self: true, responseStatus: 'declined' }]
          },
          {
            id: 'ev-wfh',
            status: 'confirmed',
            eventType: 'workingLocation',
            summary: 'Home',
            start: { date: '2026-12-30' },
            end: { date: '2026-12-31' }
          }
        ]
      },
      'work@group.calendar.google.com': {
        syncToken: 'tok-w-1',
        window: [
          {
            id: 'ev-lunch',
            status: 'confirmed',
            summary: 'Design Review',
            location: 'Cafe',
            start: { dateTime: '2026-12-30T12:00:00-08:00' },
            end: { dateTime: '2026-12-30T13:00:00-08:00' },
            reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 30 }, { method: 'email', minutes: 60 }] }
          }
        ]
      },
      'holidays@group.calendar.google.com': {
        syncToken: 'tok-h-1',
        window: [
          {
            id: 'ev-hol',
            status: 'confirmed',
            summary: 'Holiday Special',
            start: { date: '2026-12-31' },
            end: { date: '2027-01-01' }
          }
        ]
      }
    }
  };
}

function test(name, fn) { tests.push([name, fn]); }

test('signed out returns AUTH_REQUIRED and unknown source returns PLUGIN_UNAVAILABLE', function () {
  return runSource({ category: 'weather', item: 'location' }).then(function (r) {
    assert.strictEqual(r.ok, false);
    assert.strictEqual(r.code, 'PLUGIN_UNAVAILABLE');
    return runSource({ category: 'calendar', item: 'event' });
  }).then(function (r) {
    assert.strictEqual(r.ok, false);
    assert.strictEqual(r.code, 'AUTH_REQUIRED');
  });
});

test('sign-in stores tokens in secureStorage only, syncs events, and exposes exact calendar/event schema', function () {
  var g = sampleGoogleState();
  fetchImpl = makeMockGoogle(g);
  return runConfig({}).then(function (view) {
    assert.strictEqual(view.sections[0].settings[0].id, 'signin');
    return runConfig({ save: {}, press: 'signin' });
  }).then(function (view) {
    assert.strictEqual(secret.gcal_access_token, 'ya29.initial-token');
    assert.strictEqual(secret.gcal_broker_refresh, 'br-1');
    assert.strictEqual(JSON.stringify(kept).indexOf('ya29.'), -1, 'access token never in localStorage');
    assert.strictEqual(JSON.stringify(kept).indexOf('br-1'), -1, 'refresh token never in localStorage');
    assert.ok(view.sections[0].text.indexOf('alex@example.com') >= 0, view.sections[0].text);
    assert.strictEqual(view.sections[1].title, 'Calendars');
    assert.strictEqual(view.sections[1].settings[0].options.length, 3);
    assert.deepStrictEqual(stale[stale.length - 1], ['calendar/event']);

    // Read calendar/event source and validate against manifest + watchface core/js/calendar.js
    return runSource({ category: 'calendar', item: 'event' });
  }).then(function (r) {
    assert.strictEqual(r.ok, true);
    var inst = r.env.instances;
    // Order: All-day (00:00 local), Morning Standup (09:45), Design Review (12:00). Past, declined, workingLocation, unselected Holiday excluded.
    assert.deepStrictEqual(inst.map(function (i) { return i.properties.name.shortText.text; }), [
      'New Year Eve Prep', 'Morning Standup', 'Design Review'
    ]);
    // Validate every property & shape against package.json manifest
    var declared = manifest.plugin.sources[0].properties;
    inst.forEach(function (i, idx) {
      assert.strictEqual(i.instanceId, String(idx));
      Object.keys(i.properties).forEach(function (prop) {
        assert.ok(declared[prop], 'declared property: ' + prop);
        Object.keys(i.properties[prop]).forEach(function (shape) {
          assert.ok(declared[prop].indexOf(shape) >= 0, 'declared shape: ' + prop + '.' + shape);
        });
      });
    });

    // Check all-day local midnight parsing & labels
    var allday = inst[0].properties;
    assert.strictEqual(allday.all_day.boolean.value, true);
    assert.strictEqual(allday.starts_at.shortText.text, 'All day');
    assert.strictEqual(allday.ends_at.shortText.text, 'All day');
    assert.strictEqual(allday.starts_at.timestamp.value, Math.floor(new Date(2026, 11, 30, 0, 0, 0).getTime() / 1000));

    // Check timed event formatting & cleaned HTML description
    var standup = inst[1].properties;
    assert.strictEqual(standup.all_day.boolean.value, false);
    assert.strictEqual(standup.starts_at.shortText.text, '09:45');
    assert.strictEqual(standup.ends_at.shortText.text, '10:15');
    assert.strictEqual(standup.location.shortText.text, 'Room 4B');
    assert.strictEqual(standup.description.longText.text, 'Daily sync & demo\nZoom link');
    assert.strictEqual(standup.calendar.shortText.text, 'Personal');

    // Check core/js/calendar.js (used by all watchfaces in this repo) reads our instances cleanly
    var timed = watchCalendar.timed(inst);
    assert.strictEqual(timed.length, 2, 'watchface filters out all-day and keeps 2 timed events');
    assert.strictEqual(timed[0][1], 'Morning Standup');
    assert.strictEqual(timed[1][1], 'Design Review');

    // Check request.properties omitting description + request.limit
    return runSource({ category: 'calendar', item: 'event', properties: ['name', 'starts_at'], limit: 2 });
  }).then(function (r) {
    assert.strictEqual(r.ok, true);
    assert.strictEqual(r.env.instances.length, 2);
    assert.strictEqual(r.env.instances[1].properties.description, undefined);
  });
});

test('incremental syncToken poll makes tiny delta requests only, and refetches immediately on change or 410 Gone', function () {
  var g = sampleGoogleState();
  fetchImpl = makeMockGoogle(g);
  return runConfig({ save: {}, press: 'signin' }).then(function () {
    calls = [];
    // Advance 60 s: unchanged poll -> ONLY 2 syncToken checks (Personal + Work), NO singleEvents window fetches!
    nowMs += 60 * 1000;
    return runSource({ category: 'calendar', item: 'event' });
  }).then(function (r) {
    assert.strictEqual(r.ok, true);
    assert.strictEqual(calls.length, 2, 'only 2 incremental syncToken calls');
    calls.forEach(function (c) { assert.ok(c.url.indexOf('syncToken=') >= 0, c.url); });

    // Now user adds an urgent meeting on Google Calendar -> next poll sees delta item -> refetches Personal immediately!
    calls = [];
    g.eventsByCal['alex@example.com'].syncToken = 'tok-p-2';
    g.eventsByCal['alex@example.com'].delta = [{ id: 'ev-urgent', status: 'confirmed' }];
    g.eventsByCal['alex@example.com'].window.push({
      id: 'ev-urgent',
      status: 'confirmed',
      summary: 'Urgent Call',
      start: { dateTime: '2026-12-30T10:30:00-08:00' },
      end: { dateTime: '2026-12-30T11:00:00-08:00' }
    });
    nowMs += 60 * 1000;
    return runSource({ category: 'calendar', item: 'event' });
  }).then(function (r) {
    assert.strictEqual(r.ok, true);
    var names = r.env.instances.map(function (i) { return i.properties.name.shortText.text; });
    assert.ok(names.indexOf('Urgent Call') >= 0, 'new event appears immediately: ' + names.join(', '));
    // Personal did syncToken + window; Work did syncToken only -> 3 requests total!
    assert.strictEqual(calls.length, 3, 'only changed calendar refetched window');

    // Now simulate 410 Gone on Work calendar -> clears token, re-acquires token + refreshes window!
    calls = [];
    g.eventsByCal['work@group.calendar.google.com'].goneOnToken = 'tok-w-1';
    g.eventsByCal['work@group.calendar.google.com'].syncToken = 'tok-w-2';
    g.eventsByCal['work@group.calendar.google.com'].window = [];
    nowMs += 60 * 1000;
    return runSource({ category: 'calendar', item: 'event' });
  }).then(function (r) {
    assert.strictEqual(r.ok, true);
    var names = r.env.instances.map(function (i) { return i.properties.name.shortText.text; });
    assert.strictEqual(names.indexOf('Design Review'), -1, 'cancelled Work event removed after 410 full resync');
    assert.strictEqual(JSON.parse(kept.gcal_state).calendars['work@group.calendar.google.com'].syncToken, 'tok-w-2');

    // fastFirst right after sync (10s later) uses cache with 0 HTTP requests
    calls = [];
    nowMs += 10 * 1000;
    return runSource({ category: 'calendar', item: 'event', first: true });
  }).then(function (r) {
    assert.strictEqual(r.ok, true);
    assert.strictEqual(calls.length, 0, 'first request within freshness window answers from cache');

    // Advance past Morning Standup end (10:15 local) -> dropped even from cache!
    calls = [];
    nowMs = Date.parse('2026-12-30T18:16:00Z');
    return runSource({ category: 'calendar', item: 'event' });
  }).then(function (r) {
    assert.strictEqual(r.ok, true);
    var names = r.env.instances.map(function (i) { return i.properties.name.shortText.text; });
    assert.strictEqual(names.indexOf('Morning Standup'), -1, 'ended event filtered out');
  });
});

test('OAuth token expiry refresh, 401 retry, REFRESH_REVOKED sign-out, and token redaction', function () {
  var g = sampleGoogleState();
  var refreshes = 0;
  oauthImpl.refresh = function (slug, br) {
    refreshes++;
    assert.strictEqual(slug, 'google-calendar');
    return { access_token: 'ya29.fresh-' + refreshes, broker_refresh: 'br-next-' + refreshes, expires_in: 3600 };
  };
  fetchImpl = makeMockGoogle(g);

  return runConfig({ save: {}, press: 'signin' }).then(function () {
    // Expire token by advancing 2 hours -> automatic proactive refresh
    nowMs += 2 * 3600 * 1000;
    return runSource({ category: 'calendar', item: 'event' });
  }).then(function (r) {
    assert.strictEqual(r.ok, true);
    assert.strictEqual(refreshes, 1);
    assert.strictEqual(secret.gcal_access_token, 'ya29.fresh-1');
    assert.strictEqual(secret.gcal_broker_refresh, 'br-next-1');

    // Server returns 401 for current token -> forces refresh and retries once!
    g.onAuth = function (hdr) { return hdr === 'Bearer ya29.fresh-1' ? 401 : 200; };
    nowMs += 60 * 1000;
    return runSource({ category: 'calendar', item: 'event' });
  }).then(function (r) {
    assert.strictEqual(r.ok, true);
    assert.strictEqual(refreshes, 2);
    assert.strictEqual(secret.gcal_access_token, 'ya29.fresh-2');

    // Refresh token revoked -> clears secureStorage and returns AUTH_REQUIRED
    g.onAuth = null;
    oauthImpl.refresh = function () {
      var e = new Error('Refresh revoked for ya29.secret-leak');
      e.code = 'REFRESH_REVOKED';
      throw e;
    };
    nowMs += 2 * 3600 * 1000;
    return runSource({ category: 'calendar', item: 'event' });
  }).then(function (r) {
    assert.strictEqual(r.ok, false);
    assert.strictEqual(r.code, 'AUTH_REQUIRED');
    assert.strictEqual(secret.gcal_access_token, undefined);
    assert.strictEqual(secret.gcal_broker_refresh, undefined);
    assert.strictEqual(r.message.indexOf('ya29.'), -1, 'token redacted');
  });
});

test('calendar picker, declined toggle, transient error fallback, and permission banners', function () {
  var g = sampleGoogleState();
  fetchImpl = makeMockGoogle(g);
  return runConfig({ save: {}, press: 'signin' }).then(function () {
    // Tick only Holidays + show declined -> wait: pick Personal + Holidays and show declined
    return runConfig({ save: { calendars: ['alex@example.com', 'holidays@group.calendar.google.com'], declined: 'show', pins: 'off', reminders: 'on' } });
  }).then(function () {
    return runSource({ category: 'calendar', item: 'event' });
  }).then(function (r) {
    assert.strictEqual(r.ok, true);
    var names = r.env.instances.map(function (i) { return i.properties.name.shortText.text; });
    assert.ok(names.indexOf('Optional Sync') >= 0, 'declined event shown');
    assert.ok(names.indexOf('Holiday Special') >= 0, 'ticked Holiday calendar synced');
    assert.strictEqual(names.indexOf('Design Review'), -1, 'unticked Work calendar excluded');

    // Transient 503 during background poll -> serves cached events instead of failing
    fetchImpl = function () { return httpJson(503, { error: { message: 'Backend Error' } }); };
    nowMs += 60 * 1000;
    return runSource({ category: 'calendar', item: 'event' });
  }).then(function (r) {
    assert.strictEqual(r.ok, true);
    assert.ok(r.env.instances.length > 0, 'falls back to cached events');

    // Missing Internet permission -> PERMISSION_DENIED and top notice in settings
    perms['Internet/www.googleapis.com'] = 'denied';
    fetchImpl = function () { var e = new Error('blocked'); e.name = 'NotAllowedError'; throw e; };
    return runSource({ category: 'calendar', item: 'event' });
  }).then(function (r) {
    assert.strictEqual(r.ok, false);
    assert.strictEqual(r.code, 'PERMISSION_DENIED');
    return runConfig({});
  }).then(function (view) {
    assert.strictEqual(view.sections[0].title, 'Permission needed');
  });
});

test('optional watch timeline pin sync: diffing, reminders, updates, deletion, sign-out cleanup, and denied permission', function () {
  var g = sampleGoogleState();
  fetchImpl = makeMockGoogle(g);
  return runConfig({ save: {}, press: 'signin' }).then(function () {
    assert.strictEqual(insertedPins.length, 0, 'pins off by default');

    // Enable timeline pins with reminders
    return runConfig({ save: { calendars: [], declined: 'hide', pins: 'on', reminders: 'on' } });
  }).then(function () {
    assert.strictEqual(insertedPins.length, 3, 'inserts 3 upcoming pins');
    var reviewPin = insertedPins.filter(function (p) { return p.layout.title === 'Design Review'; })[0];
    assert.ok(reviewPin);
    assert.strictEqual(reviewPin.layout.type, 'calendarPin');
    assert.strictEqual(reviewPin.layout.tinyIcon, 'system://images/TIMELINE_CALENDAR');
    assert.strictEqual(reviewPin.layout.locationName, 'Cafe');
    assert.strictEqual(reviewPin.layout.backgroundColor, '#0b8043');
    assert.strictEqual(reviewPin.duration, 60);
    assert.strictEqual(reviewPin.reminders.length, 1, 'only popup reminder, not email');
    assert.strictEqual(reviewPin.reminders[0].layout.type, 'genericReminder');

    var standupPin = insertedPins.filter(function (p) { return p.layout.title === 'Morning Standup'; })[0];
    assert.strictEqual(standupPin.layout.displayRecurring, 'recurring');
    assert.strictEqual(standupPin.reminders, undefined, 'past reminder (09:35 < 10:00) skipped');

    // Subsequent unchanged poll inserts 0 new pins and deletes 0 pins
    insertedPins = [];
    deletedPins = [];
    nowMs += 60 * 1000;
    return runSource({ category: 'calendar', item: 'event' });
  }).then(function () {
    assert.strictEqual(insertedPins.length, 0, 'unchanged pins are not re-inserted');
    assert.strictEqual(deletedPins.length, 0);

    // Cancel Design Review -> its pin is deleted!
    g.eventsByCal['work@group.calendar.google.com'].syncToken = 'tok-w-2';
    g.eventsByCal['work@group.calendar.google.com'].delta = [{ id: 'ev-lunch', status: 'cancelled' }];
    g.eventsByCal['work@group.calendar.google.com'].window = [];
    nowMs += 60 * 1000;
    return runSource({ category: 'calendar', item: 'event' });
  }).then(function () {
    assert.strictEqual(insertedPins.length, 0);
    assert.strictEqual(deletedPins.length, 1, 'cancelled event pin deleted');

    // Denied Timeline permission does not break calendar/event source
    perms.Timeline = 'denied';
    nowMs += 60 * 1000;
    return runSource({ category: 'calendar', item: 'event' });
  }).then(function (r) {
    assert.strictEqual(r.ok, true);
    perms.Timeline = 'granted';

    // Turning pins off removes remaining tracked pins
    deletedPins = [];
    return runConfig({ save: { calendars: [], declined: 'hide', pins: 'off', reminders: 'on' } });
  }).then(function () {
    assert.strictEqual(deletedPins.length, 2, 'disabling pins clears remaining pins');
    assert.strictEqual(kept.gcal_pins, undefined);

    // Sign out clears tokens and cache cleanly
    return runConfig({ save: {}, press: 'signout' });
  }).then(function (view) {
    assert.strictEqual(secret.gcal_access_token, undefined);
    assert.strictEqual(kept.gcal_state, undefined);
    assert.strictEqual(view.sections[0].settings[0].id, 'signin');
  });
});

test('description truncation never splits emoji surrogate pairs and buttons always have subtext', function () {
  var sync = require(P + 'sync');
  var longDesc = new Array(299).join('a') + '\ud83d\udcc5!!';
  var clean = sync.cleanDescription(longDesc);
  assert.ok(clean.length <= 300);
  assert.ok(!/[\ud800-\udbff]$/.test(clean.slice(0, -1)), 'no dangling high surrogate');

  var settings = require(P + 'settings');
  [false, true].forEach(function (signedIn) {
    var shown = settings({ signedIn: signedIn, email: 'a@b.com', calendars: [{ id: 'a@b.com', name: 'Main', primary: true }] }).shown();
    shown.sections.forEach(function (sec) {
      sec.settings.forEach(function (s) {
        if (s.kind === 'button') assert.ok(s.sub && s.sub.length > 0, 'button ' + s.id + ' needs subtext for tools/plugin.js');
      });
    });
  });
});

// Run every async test sequentially and keep exit code accurate.
var chain = Promise.resolve();
tests.forEach(function (t) {
  chain = chain.then(function () {
    reset();
    return Promise.resolve().then(t[1]).then(function () {
      Date.now = realNow;
      console.log('ok ' + t[0]);
    }, function (e) {
      Date.now = realNow;
      failed++;
      process.exitCode = 1;
      console.log('not ok ' + t[0] + '\n  ' + (e && e.stack || e));
    });
  });
});
chain.then(function () {
  if (!failed) console.log('all ' + tests.length + ' calendar plugin tests passed');
});
