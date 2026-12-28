// The phone's calendar, from the Pebble app's calendar/event plugin source (Pebble app 2.0 and later):
// Pebble.subscribeToSource({ category, item, properties, onData, onError }), where onData gets { instances:
// [{ properties: { name {shortText}, starts_at and ends_at {timestamp: {value: unix s}}, all_day {boolean} } }] }
// (developer.repebble.com/guides/communication/using-pebblekit-js "Plugins"). It needs the Calendar permission.
var TITLE = 36;         // characters kept: the watch cuts a title to fit
var KEY = 'last-event'; // localStorage: the last event that started, which the source drops once it's over

var events = null;

function text(p) { return p && (p.shortText || p.longText) ? (p.shortText || p.longText).text : null; }
// Never half an emoji.
function title(s) { return s.length <= TITLE ? s : s.substring(0, TITLE - 1).replace(/[\ud800-\udbff]$/, '').trim() + '\u2026'; }
function time(p) { return p && p.timestamp ? p.timestamp.value : null; }

// The source's instances → [start, title, end], timed events, soonest first.
function timed(instances) {
  var out = [];
  (instances || []).forEach(function (i) {
    var p = i.properties || {}, start = time(p.starts_at);
    if (!start || (p.all_day && p.all_day.boolean && p.all_day.boolean.value)) return;
    out.push([start, title(String(text(p.name) || 'Event').replace(/[\t\n]/g, ' ')), time(p.ends_at) || start]);
  });
  return out.sort(function (a, b) { return a[0] - b[0]; });
}

// Calls `changed` whenever the calendar does; nothing on a Pebble app without sources.
function subscribe(changed) {
  if (typeof Pebble.subscribeToSource !== 'function') return;
  Pebble.subscribeToSource({
    category: 'calendar', item: 'event', properties: ['name', 'starts_at', 'ends_at', 'all_day'],
    onData: function (env) { events = timed(env && env.instances); changed(); },
    onError: function (e) { console.log('calendar: ' + (e && e.code + ' ' + e.message)); }
  });
}

// The last event that started and those to come; null while the calendar hasn't answered.
function list(now) {
  if (!events) return null;
  var kept = null;
  try { kept = JSON.parse(localStorage.getItem(KEY)); } catch (e) { kept = null; }
  // A kept one still to come was moved or cancelled, unless the calendar says so itself.
  var begun = (kept && kept[0] <= now ? [kept] : []).concat(events.filter(function (e) { return e[0] <= now; }))
    .sort(function (a, b) { return a[0] - b[0]; }).slice(-1);
  var next = events.filter(function (e) { return e[0] > now; });
  if (begun.length || next.length) localStorage.setItem(KEY, JSON.stringify(begun.concat(next)[0]));
  return begun.concat(next);
}

module.exports = { subscribe: subscribe, list: list, timed: timed };
