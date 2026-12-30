// Google Calendar API v3 incremental sync engine.
//
// Each enabled calendar keeps a Google Calendar syncToken (initialized with timeMin = now - 24h and
// fields=nextPageToken,nextSyncToken, so zero event bodies are downloaded on init). Every 60 s poll
// sends a tiny syncToken check (~60 bytes when unchanged). Only when items change, a token expires
// (HTTP 410), or the cached 7-day window ages out (6 h) do we fetch the expanded 7-day window with
// singleEvents=true so recurring rules, exceptions and DST transitions match Google Calendar exactly.
var auth = require('./auth');
var parse = require('../../../../core/js/config').parse;

var API_HOST = 'www.googleapis.com';
var API_ROOT = 'https://' + API_HOST + '/calendar/v3';
var CALENDARS_KEY = 'gcal_calendars';
var STATE_KEY = 'gcal_state';

var WINDOW_PAST_SEC = 12 * 3600;
var WINDOW_AHEAD_SEC = 7 * 86400;
var TOKEN_PAST_SEC = 24 * 3600;
var WINDOW_REFRESH_SEC = 6 * 3600;
var CALENDARS_TTL_SEC = 12 * 3600;
var FIRST_CACHE_FRESH_SEC = 25;
var MAX_PAGES = 5;
var MAX_DESCRIPTION = 300;
var EVENT_FIELDS = 'nextPageToken,items(id,status,eventType,summary,location,description,start,end,attendees(self,responseStatus),reminders,recurringEventId)';

function readJson(key, fallback) {
  return parse(localStorage.getItem(key)) || fallback;
}

function writeJson(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function clearCache() {
  localStorage.removeItem(CALENDARS_KEY);
  localStorage.removeItem(STATE_KEY);
}

function storedCalendars() {
  return readJson(CALENDARS_KEY, { fetchedAt: 0, items: [] });
}

function storedState() {
  return readJson(STATE_KEY, { calendars: {}, lastSyncAt: 0, lastChangeAt: 0, lastError: '' });
}

function iso(sec) {
  return new Date(sec * 1000).toISOString();
}

function qs(params) {
  return Object.keys(params).filter(function (k) {
    return params[k] !== undefined && params[k] !== null && params[k] !== '';
  }).map(function (k) {
    return encodeURIComponent(k) + '=' + encodeURIComponent(String(params[k]));
  }).join('&');
}

// Local midnight for YYYY-MM-DD (all-day Google Calendar dates), never UTC midnight.
function parseDateOnly(str) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str || ''));
  if (!m) return null;
  return Math.floor(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0).getTime() / 1000);
}

function parseWhen(obj) {
  if (!obj) return null;
  if (obj.dateTime) {
    var ms = Date.parse(obj.dateTime);
    return isFinite(ms) ? { sec: Math.floor(ms / 1000), allDay: false } : null;
  }
  if (obj.date) {
    var sec = parseDateOnly(obj.date);
    return sec !== null ? { sec: sec, allDay: true } : null;
  }
  return null;
}

// Strip HTML tags and common entities Google Calendar puts in descriptions; cap at 300 chars.
function cleanDescription(raw) {
  if (!raw) return '';
  var s = String(raw)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, '\'')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (s.length <= MAX_DESCRIPTION) return s;
  return s.substring(0, MAX_DESCRIPTION - 1).replace(/[\ud800-\udbff]$/, '').trim() + '\u2026';
}

function extractReminders(raw, calendar) {
  var r = raw && raw.reminders;
  var list = r && r.useDefault === false ? (r.overrides || []) : (calendar.defaultReminders || []);
  var mins = [];
  list.forEach(function (item) {
    if (!item || (item.method && item.method !== 'popup')) return;
    var m = Number(item.minutes);
    if (isFinite(m) && m >= 0 && m <= 10080 && mins.indexOf(Math.floor(m)) < 0) {
      mins.push(Math.floor(m));
    }
  });
  return mins.sort(function (a, b) { return a - b; });
}

function isDeclined(raw) {
  var list = raw && raw.attendees;
  if (!Array.isArray(list)) return false;
  for (var i = 0; i < list.length; i++) {
    if (list[i] && list[i].self && list[i].responseStatus === 'declined') return true;
  }
  return false;
}

function normalizeEvent(raw, calendar) {
  if (!raw || raw.status === 'cancelled' || raw.eventType === 'workingLocation') return null;
  var start = parseWhen(raw.start), end = parseWhen(raw.end);
  if (!start) return null;
  var endSec = end ? end.sec : (start.allDay ? start.sec + 86400 : start.sec);
  if (endSec < start.sec) endSec = start.sec;
  return {
    id: String(raw.id || ''),
    calId: calendar.id,
    calName: calendar.name,
    calColor: calendar.color || '',
    title: String(raw.summary || '(No title)').replace(/[\t\r\n]+/g, ' ').trim() || '(No title)',
    location: raw.location ? String(raw.location).replace(/[\t\r\n]+/g, ' ').trim() : '',
    desc: cleanDescription(raw.description),
    start: start.sec,
    end: endSec,
    allDay: start.allDay,
    declined: isDeclined(raw),
    recurring: !!raw.recurringEventId,
    reminders: extractReminders(raw, calendar)
  };
}

function queryInternetPermission() {
  if (!Pebble || !Pebble.permissions || typeof Pebble.permissions.query !== 'function') {
    return Promise.resolve(null);
  }
  return Promise.resolve(Pebble.permissions.query('Internet/' + API_HOST)).catch(function () { return null; });
}

function apiGet(path, params, retryOn401) {
  var query = qs(params || {});
  var url = API_ROOT + path + (query ? '?' + query : '');
  return auth.ensureAccessToken(false).then(function (token) {
    return doFetch(url, token, retryOn401 !== false);
  });
}

function doFetch(url, token, allowRetry) {
  return fetch(url, {
    method: 'GET',
    headers: {
      'Authorization': 'Bearer ' + token,
      'Accept': 'application/json'
    }
  }).then(function (res) {
    var status = Number(res.status || 0);
    return Promise.resolve(res.text()).then(function (text) {
      var json = null;
      try { json = text ? JSON.parse(text) : null; } catch (e) { json = null; }
      if (status === 401 && allowRetry) {
        return auth.ensureAccessToken(true).then(function (fresh) {
          return doFetch(url, fresh, false);
        });
      }
      if (status === 410) return { status: 410, gone: true, json: json };
      if (status >= 200 && status < 300) return { status: status, ok: true, json: json || {} };
      var apiMsg = json && json.error && json.error.message ? json.error.message : ('Google Calendar HTTP ' + status);
      if (status === 401) throw auth.errorOf('AUTH_REQUIRED', 'Google authorization expired. Sign in again in plugin settings.');
      if (status === 403) throw auth.errorOf('FORBIDDEN', apiMsg);
      if (status === 404) throw auth.errorOf('NOT_FOUND', apiMsg);
      if (status === 429) throw auth.errorOf('RATE_LIMITED', 'Google Calendar rate limit reached. Trying again soon.');
      throw auth.errorOf('PLUGIN_UNAVAILABLE', apiMsg);
    });
  }, function (err) {
    if (err && err.name === 'NotAllowedError') {
      throw auth.errorOf('PERMISSION_DENIED', 'Allow Google Calendar to connect to ' + API_HOST + ' in Permissions.');
    }
    return queryInternetPermission().then(function (perm) {
      if (perm && perm !== 'granted') {
        throw auth.errorOf('PERMISSION_DENIED', 'Allow Google Calendar to connect to ' + API_HOST + ' in Permissions.');
      }
      throw auth.errorOf('PLUGIN_UNAVAILABLE', 'Could not reach Google Calendar.');
    });
  });
}

function fetchCalendarList(nowSec) {
  var collected = [];
  function page(pageToken, count) {
    if (count >= MAX_PAGES) return Promise.resolve(collected);
    return apiGet('/users/me/calendarList', {
      minAccessRole: 'reader',
      maxResults: 250,
      pageToken: pageToken || undefined,
      fields: 'nextPageToken,items(id,summary,summaryOverride,primary,selected,hidden,deleted,backgroundColor,defaultReminders)'
    }).then(function (res) {
      var items = (res.json && res.json.items) || [];
      items.forEach(function (c) {
        if (!c || c.deleted || c.hidden || !c.id) return;
        collected.push({
          id: String(c.id),
          name: String(c.summaryOverride || c.summary || c.id).trim(),
          primary: !!c.primary,
          selected: !!c.selected,
          color: c.backgroundColor ? String(c.backgroundColor) : '',
          defaultReminders: Array.isArray(c.defaultReminders) ? c.defaultReminders : []
        });
      });
      if (res.json && res.json.nextPageToken) return page(res.json.nextPageToken, count + 1);
      return collected;
    });
  }
  return page(null, 0).then(function (items) {
    items.sort(function (a, b) {
      if (a.primary !== b.primary) return a.primary ? -1 : 1;
      return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    });
    var primary = items.filter(function (c) { return c.primary; })[0];
    if (primary && primary.id) auth.setEmail(primary.id);
    var saved = { fetchedAt: nowSec, items: items };
    writeJson(CALENDARS_KEY, saved);
    return items;
  });
}

function enabledCalendars(all, pickedIds) {
  if (!all || !all.length) return [];
  if (Array.isArray(pickedIds) && pickedIds.length) {
    var picked = all.filter(function (c) { return pickedIds.indexOf(c.id) >= 0; });
    if (picked.length) return picked;
  }
  var selected = all.filter(function (c) { return c.selected; });
  if (selected.length) return selected;
  var primary = all.filter(function (c) { return c.primary; });
  return primary.length ? primary : [all[0]];
}

// Acquires a lightweight syncToken covering all events ending >= now - 24h (no event bodies fetched).
function initSyncToken(calendarId, nowSec) {
  var path = '/calendars/' + encodeURIComponent(calendarId) + '/events';
  function page(pageToken, count) {
    if (count >= MAX_PAGES) return Promise.resolve('');
    return apiGet(path, {
      timeMin: iso(nowSec - TOKEN_PAST_SEC),
      maxResults: 2500,
      pageToken: pageToken || undefined,
      fields: 'nextPageToken,nextSyncToken'
    }).then(function (res) {
      if (res.json && res.json.nextSyncToken) return String(res.json.nextSyncToken);
      if (res.json && res.json.nextPageToken) return page(res.json.nextPageToken, count + 1);
      return '';
    });
  }
  return page(null, 0);
}

// Tiny incremental diff poll using syncToken. Returns { changed, syncToken, gone }.
function checkIncremental(calendarId, syncToken) {
  var path = '/calendars/' + encodeURIComponent(calendarId) + '/events';
  var changed = false;
  function page(pageToken, count) {
    if (count >= MAX_PAGES) return Promise.resolve({ changed: true, syncToken: '', gone: false });
    return apiGet(path, {
      syncToken: syncToken,
      maxResults: 250,
      pageToken: pageToken || undefined,
      fields: 'nextPageToken,nextSyncToken,items(id,status)'
    }).then(function (res) {
      if (res.gone) return { changed: true, syncToken: '', gone: true };
      var items = (res.json && res.json.items) || [];
      if (items.length > 0) changed = true;
      if (res.json && res.json.nextSyncToken) {
        return { changed: changed, syncToken: String(res.json.nextSyncToken), gone: false };
      }
      if (res.json && res.json.nextPageToken) return page(res.json.nextPageToken, count + 1);
      return { changed: changed, syncToken: syncToken, gone: false };
    });
  }
  return page(null, 0);
}

// Fetches the exact Google-expanded 7-day window for one calendar.
function fetchWindow(calendar, nowSec) {
  var path = '/calendars/' + encodeURIComponent(calendar.id) + '/events';
  var collected = [];
  function page(pageToken, count) {
    if (count >= MAX_PAGES) return Promise.resolve(collected);
    return apiGet(path, {
      singleEvents: 'true',
      orderBy: 'startTime',
      timeMin: iso(nowSec - WINDOW_PAST_SEC),
      timeMax: iso(nowSec + WINDOW_AHEAD_SEC),
      maxResults: 250,
      pageToken: pageToken || undefined,
      fields: EVENT_FIELDS
    }).then(function (res) {
      var items = (res.json && res.json.items) || [];
      items.forEach(function (raw) {
        var ev = normalizeEvent(raw, calendar);
        if (ev) collected.push(ev);
      });
      if (res.json && res.json.nextPageToken) return page(res.json.nextPageToken, count + 1);
      return collected;
    });
  }
  return page(null, 0);
}

function syncOneCalendar(calendar, prev, nowSec, forceFull) {
  var entry = prev || { syncToken: '', windowAt: 0, events: [] };
  var windowStale = forceFull || !entry.windowAt || (nowSec - entry.windowAt >= WINDOW_REFRESH_SEC);
  var check = (!forceFull && entry.syncToken)
    ? checkIncremental(calendar.id, entry.syncToken)
    : Promise.resolve({ changed: true, syncToken: '', gone: false });

  return check.then(function (delta) {
    var needToken = !delta.syncToken;
    var needWindow = delta.changed || delta.gone || windowStale;
    if (!needToken && !needWindow) {
      return {
        changed: false,
        entry: { syncToken: delta.syncToken, windowAt: entry.windowAt, events: entry.events || [] }
      };
    }
    var tokenPromise = needToken ? initSyncToken(calendar.id, nowSec) : Promise.resolve(delta.syncToken);
    var windowPromise = needWindow ? fetchWindow(calendar, nowSec) : Promise.resolve(entry.events || []);
    return Promise.all([tokenPromise, windowPromise]).then(function (both) {
      return {
        changed: needWindow,
        entry: { syncToken: both[0], windowAt: needWindow ? nowSec : entry.windowAt, events: both[1] }
      };
    });
  });
}

function upcomingFromState(state, calendars, nowSec, showDeclined) {
  var merged = [];
  calendars.forEach(function (c) {
    var entry = state.calendars && state.calendars[c.id];
    if (!entry || !Array.isArray(entry.events)) return;
    entry.events.forEach(function (ev) {
      if (ev.end <= nowSec) return;
      if (!showDeclined && ev.declined) return;
      merged.push(ev);
    });
  });
  return merged.sort(function (a, b) {
    return (a.start - b.start) || (a.end - b.end) || a.title.localeCompare(b.title);
  });
}

// Runs incremental sync across enabled calendars.
// opts: { calendars: string[], showDeclined: boolean, forceFull: boolean, refreshCalendars: boolean, fastFirst: boolean }
function sync(opts) {
  opts = opts || {};
  var nowSec = Math.floor(Date.now() / 1000);
  var cachedCals = storedCalendars();
  var state = storedState();

  // Fast path for a watchface's first read right after another recent sync.
  if (opts.fastFirst && cachedCals.items.length && state.lastSyncAt && (nowSec - state.lastSyncAt < FIRST_CACHE_FRESH_SEC)) {
    var fastActive = enabledCalendars(cachedCals.items, opts.calendars);
    return Promise.resolve({
      calendars: cachedCals.items,
      active: fastActive,
      events: upcomingFromState(state, fastActive, nowSec, !!opts.showDeclined),
      fromCache: true,
      changed: false,
      lastSyncAt: state.lastSyncAt
    });
  }

  var needList = opts.refreshCalendars || !cachedCals.items.length || (nowSec - cachedCals.fetchedAt >= CALENDARS_TTL_SEC);
  var listPromise = needList ? fetchCalendarList(nowSec) : Promise.resolve(cachedCals.items);

  return listPromise.then(function (allCalendars) {
    var active = enabledCalendars(allCalendars, opts.calendars);
    var nextCalendarsState = {};
    // Preserve state for known calendars so toggling one off/on doesn't drop its token immediately.
    allCalendars.forEach(function (c) {
      if (state.calendars && state.calendars[c.id]) nextCalendarsState[c.id] = state.calendars[c.id];
    });

    var anyChanged = false;
    var primaryError = null;
    return Promise.all(active.map(function (cal) {
      return syncOneCalendar(cal, nextCalendarsState[cal.id], nowSec, !!opts.forceFull).then(function (res) {
        nextCalendarsState[cal.id] = res.entry;
        if (res.changed) anyChanged = true;
      }, function (err) {
        // A removed or inaccessible secondary calendar should not break the primary calendar.
        if (!cal.primary && (err.code === 'NOT_FOUND' || err.code === 'FORBIDDEN')) {
          delete nextCalendarsState[cal.id];
          return;
        }
        primaryError = primaryError || err;
      });
    })).then(function () {
      if (primaryError) throw primaryError;
      var updated = {
        calendars: nextCalendarsState,
        lastSyncAt: nowSec,
        lastChangeAt: anyChanged ? nowSec : (state.lastChangeAt || nowSec),
        lastError: ''
      };
      writeJson(STATE_KEY, updated);
      return {
        calendars: allCalendars,
        active: active,
        events: upcomingFromState(updated, active, nowSec, !!opts.showDeclined),
        fromCache: false,
        changed: anyChanged,
        lastSyncAt: nowSec
      };
    });
  }).catch(function (err) {
    var msg = auth.redact(err && err.message ? err.message : String(err));
    state.lastError = msg;
    writeJson(STATE_KEY, state);
    // On transient network/rate-limit hiccups during background source polling, serve cached events rather than blanking the watch.
    var transient = err && (err.code === 'PLUGIN_UNAVAILABLE' || err.code === 'RATE_LIMITED');
    if (opts.fallbackToCache && transient && cachedCals.items.length && state.lastSyncAt) {
      var active = enabledCalendars(cachedCals.items, opts.calendars);
      return {
        calendars: cachedCals.items,
        active: active,
        events: upcomingFromState(state, active, nowSec, !!opts.showDeclined),
        fromCache: true,
        changed: false,
        lastSyncAt: state.lastSyncAt,
        warning: msg
      };
    }
    throw err;
  });
}

function cachedUpcoming(opts) {
  opts = opts || {};
  var nowSec = Math.floor(Date.now() / 1000);
  var cals = storedCalendars().items;
  var state = storedState();
  var active = enabledCalendars(cals, opts.calendars);
  return upcomingFromState(state, active, nowSec, !!opts.showDeclined);
}

module.exports = {
  API_HOST: API_HOST,
  API_ROOT: API_ROOT,
  CALENDARS_KEY: CALENDARS_KEY,
  STATE_KEY: STATE_KEY,
  WINDOW_AHEAD_SEC: WINDOW_AHEAD_SEC,
  WINDOW_REFRESH_SEC: WINDOW_REFRESH_SEC,
  FIRST_CACHE_FRESH_SEC: FIRST_CACHE_FRESH_SEC,
  parseDateOnly: parseDateOnly,
  parseWhen: parseWhen,
  cleanDescription: cleanDescription,
  normalizeEvent: normalizeEvent,
  enabledCalendars: enabledCalendars,
  storedCalendars: storedCalendars,
  storedState: storedState,
  clearCache: clearCache,
  queryInternetPermission: queryInternetPermission,
  cachedUpcoming: cachedUpcoming,
  sync: sync
};
