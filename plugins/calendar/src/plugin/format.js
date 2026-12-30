// Formats normalized Google Calendar events into the Pebble calendar/event source schema,
// matching the built-in CalendarPlugin (name, location, description, starts_at, ends_at, all_day, calendar).
var DEFAULT_LIMIT = 10;
var MAX_LIMIT = 200;
var ALL_DAY_LABEL = 'All day';

function pad2(n) {
  return n < 10 ? '0' + n : String(n);
}

function localTime(sec) {
  var d = new Date(sec * 1000);
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

function textShapes(text) {
  var s = String(text);
  return { shortText: { text: s }, longText: { text: s } };
}

function limitOf(request) {
  var n = request && Number(request.limit);
  if (!isFinite(n) || n < 1) return DEFAULT_LIMIT;
  return Math.min(MAX_LIMIT, Math.floor(n));
}

function wantsDescription(request) {
  var props = request && request.properties;
  return !Array.isArray(props) || props.indexOf('description') >= 0;
}

function toInstance(ev, index, withDescription) {
  var startLabel = ev.allDay ? ALL_DAY_LABEL : localTime(ev.start);
  var endLabel = ev.allDay ? ALL_DAY_LABEL : localTime(ev.end);
  var props = {
    name: textShapes(ev.title),
    starts_at: {
      shortText: { text: startLabel },
      longText: { text: startLabel },
      timestamp: { value: ev.start }
    },
    ends_at: {
      shortText: { text: endLabel },
      timestamp: { value: ev.end }
    },
    all_day: { boolean: { value: !!ev.allDay } },
    calendar: { shortText: { text: ev.calName || 'Calendar' } }
  };
  if (ev.location) props.location = textShapes(ev.location);
  if (withDescription && ev.desc) props.description = { longText: { text: ev.desc } };
  return { instanceId: String(index), properties: props };
}

function instances(events, request) {
  var max = limitOf(request);
  var withDesc = wantsDescription(request);
  return (events || []).slice(0, max).map(function (ev, i) {
    return toInstance(ev, i, withDesc);
  });
}

module.exports = {
  DEFAULT_LIMIT: DEFAULT_LIMIT,
  MAX_LIMIT: MAX_LIMIT,
  localTime: localTime,
  instances: instances
};
