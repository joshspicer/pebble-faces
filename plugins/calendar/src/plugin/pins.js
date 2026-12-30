// Optional watch Timeline pin sync via Pebble.insertTimelinePin / Pebble.deleteTimelinePin.
// Tracks inserted pin fingerprints in localStorage so only new, edited or removed events touch the watch.
var parse = require('../../../../core/js/config').parse;

var PINS_KEY = 'gcal_pins';
var HORIZON_SEC = 3 * 86400;
var MAX_PINS = 50;
var ICON = 'system://images/TIMELINE_CALENDAR';

function loadMap() {
  return parse(localStorage.getItem(PINS_KEY)) || {};
}

function saveMap(map) {
  if (Object.keys(map).length) localStorage.setItem(PINS_KEY, JSON.stringify(map));
  else localStorage.removeItem(PINS_KEY);
}

// Short, deterministic backingId safe for Pebble timeline pins.
function hash(str) {
  var h1 = 0x811c9dc5, h2 = 0x01000193;
  for (var i = 0; i < str.length; i++) {
    var c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return ('00000000' + h1.toString(16)).slice(-8) + ('00000000' + h2.toString(16)).slice(-8);
}

function pinId(ev) {
  return 'gcal-' + hash(ev.calId + '|' + ev.id + '|' + ev.start);
}

function hexColor(color) {
  return /^#[0-9a-fA-F]{6}$/.test(String(color || '')) ? String(color) : '';
}

function buildPin(ev, nowSec, includeReminders) {
  var duration = ev.allDay ? 0 : Math.max(0, Math.min(1440, Math.round((ev.end - ev.start) / 60)));
  var layout = {
    type: 'calendarPin',
    title: ev.title,
    tinyIcon: ICON
  };
  if (ev.location) layout.locationName = ev.location;
  if (ev.desc) layout.body = ev.desc;
  var bg = hexColor(ev.calColor);
  if (bg) layout.backgroundColor = bg;
  if (ev.calName) {
    layout.headings = ['Calendar'];
    layout.paragraphs = [ev.calName];
  }
  if (ev.recurring) layout.displayRecurring = 'recurring';

  var pin = {
    id: pinId(ev),
    time: new Date(ev.start * 1000).toISOString(),
    duration: duration,
    layout: layout
  };

  if (includeReminders && !ev.allDay && Array.isArray(ev.reminders) && ev.reminders.length) {
    var reminders = [];
    ev.reminders.forEach(function (mins) {
      var at = ev.start - mins * 60;
      if (at <= nowSec) return;
      var remLayout = {
        type: 'genericReminder',
        tinyIcon: ICON,
        title: ev.title
      };
      if (ev.location) remLayout.locationName = ev.location;
      reminders.push({
        time: new Date(at * 1000).toISOString(),
        layout: remLayout
      });
    });
    if (reminders.length) pin.reminders = reminders;
  }
  return pin;
}

function queryTimelinePermission() {
  if (!Pebble || !Pebble.permissions || typeof Pebble.permissions.query !== 'function') {
    return Promise.resolve('granted');
  }
  return Promise.resolve(Pebble.permissions.query('Timeline')).catch(function () { return 'granted'; });
}

function clearPins() {
  var prev = loadMap();
  var ids = Object.keys(prev);
  if (typeof Pebble !== 'undefined' && typeof Pebble.deleteTimelinePin === 'function') {
    ids.forEach(function (id) { Pebble.deleteTimelinePin(id); });
  }
  localStorage.removeItem(PINS_KEY);
  return { inserted: 0, deleted: ids.length, permission: 'granted' };
}

function syncPins(events, nowSec, opts) {
  opts = opts || {};
  if (!opts.enabled) return Promise.resolve(clearPins());
  if (typeof Pebble === 'undefined' || typeof Pebble.insertTimelinePin !== 'function') {
    return Promise.resolve({ inserted: 0, deleted: 0, permission: 'unsupported' });
  }
  return queryTimelinePermission().then(function (perm) {
    if (perm === 'denied') {
      return { inserted: 0, deleted: 0, permission: 'denied' };
    }
    var prev = loadMap();
    var next = {};
    var inserted = 0, deleted = 0;
    var horizon = nowSec + HORIZON_SEC;
    var eligible = (events || []).filter(function (ev) {
      return ev.end > nowSec && ev.start <= horizon;
    }).slice(0, MAX_PINS);

    eligible.forEach(function (ev) {
      var pin = buildPin(ev, nowSec, !!opts.reminders);
      var stamp = JSON.stringify(pin);
      next[pin.id] = stamp;
      if (prev[pin.id] !== stamp) {
        Pebble.insertTimelinePin(pin);
        inserted++;
      }
    });

    Object.keys(prev).forEach(function (id) {
      if (!(id in next)) {
        if (typeof Pebble.deleteTimelinePin === 'function') Pebble.deleteTimelinePin(id);
        deleted++;
      }
    });

    saveMap(next);
    return { inserted: inserted, deleted: deleted, permission: perm || 'granted' };
  });
}

module.exports = {
  PINS_KEY: PINS_KEY,
  HORIZON_SEC: HORIZON_SEC,
  MAX_PINS: MAX_PINS,
  pinId: pinId,
  buildPin: buildPin,
  clearPins: clearPins,
  syncPins: syncPins
};
