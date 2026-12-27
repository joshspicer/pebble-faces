// Rocket launches: the next ones, or the next whose name has some words in it. The schedule is The Space Devs' Launch Library 2
// (ll.thespacedevs.com/docs), which needs no account: 15 requests an hour from one address. Horizon and the plugin (plugins/launches)
// both get it here. Pure functions, so tests/launches.test.js runs them in node.
//
// A launch is { id, name (the mission), rocket, site, at (unix s), exact (2: to the minute, 1: about an hour, 0: only a date), state
//   (STATES), date (as far as it's known: "30 JUN", "Q2 2027") }. All of them are { heard (when the schedule was asked), list }.
var shape = require('./source').shape;

var CATEGORY = 'space', ITEM = 'launch';
var AFTER = 3600;           // seconds a launch stays once its time has passed
var MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
// net_precision ids: how much of `net` is meant. To the second or minute; the hour; morning, afternoon, day; week.
var EXACT = [0, 1], ABOUT = [2], DAY = [3, 4, 5, 6];
var STATES = ['go', 'unconfirmed', 'hold', 'flown', 'failed'], EXACTLY = ['date', 'hour', 'minute'];
var STATUS = { 1: 0, 2: 1, 8: 1, 5: 2, 6: 3, 3: 3, 9: 3, 7: 3, 4: 4 }; // the schedule's ids for them

function url(search) {
  return 'https://ll.thespacedevs.com/2.3.0/launches/upcoming/?format=json&mode=normal&limit=4' +
    (search ? '&search=' + encodeURIComponent(search) : '');
}

function precision(l) { return l.net_precision ? l.net_precision.id : 14; }
function exact(l) { return EXACT.indexOf(precision(l)) >= 0 ? 2 : ABOUT.indexOf(precision(l)) >= 0 ? 1 : 0; }

// What a date that isn't a time comes to: "30 JUN", "JUN 2027", "Q2 2027", "2027".
function date(l) {
  var d = new Date(l.net), p = precision(l), y = d.getUTCFullYear();
  if (exact(l)) return d.getDate() + ' ' + MONTHS[d.getMonth()];
  if (DAY.indexOf(p) >= 0) return d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()];
  if (p === 7) return MONTHS[d.getUTCMonth()] + ' ' + y;
  if (p >= 8 && p <= 11) return 'Q' + (p - 7) + ' ' + y;
  if (p === 12 || p === 13) return 'H' + (p - 11) + ' ' + y;
  return p === 16 ? y + 'S' : String(y);
}

// "Falcon 9 Block 5 | Starlink Group 15-21" → the mission, as the rocket is drawn already.
function mission(l) { return String(l.name || '').split('|').pop().trim(); }

// "Kennedy Space Center, FL, USA" and "Launch Complex 39B" → "KENNEDY, LC 39B".
function site(l) {
  var pad = l.pad || {}, place = String((pad.location && pad.location.name) || '').split(',')[0]
    .replace(/\s+(Space (Center|Centre|Force (Station|Base))|SFS|SFB|(Satellite )?Launch (Center|Site|Complex \d+)|Space Launch Site|Cosmodrome|Spaceport)\b.*$/i, '');
  var at = String(pad.name || '').replace(/^Space Launch Complex /, 'SLC ').replace(/^Launch Complex /, 'LC ').replace(/\s*\(.*\)$/, '');
  return (place + (at && !/unknown/i.test(at) ? ', ' + at : '')).toUpperCase();
}

function read(answer, heard) {
  return { heard: heard, list: ((answer && answer.results) || []).filter(function (l) { return l.net; }).map(function (l) {
    var state = STATUS[l.status && l.status.id];
    return { id: String(l.id), name: mission(l), rocket: String(l.name || '').split('|')[0].trim(), site: site(l),
      at: Date.parse(l.net) / 1000, exact: exact(l), state: state === undefined ? 1 : state, date: date(l) };
  }) };
}

// Those still ahead, or only just gone, the next first.
function ahead(all, now) {
  return all.list.filter(function (l) { return !l.exact || l.at > now - AFTER; }).sort(function (a, b) { return a.at - b.at; });
}

// As a Pebble plugin source, space/launch, and back (developer.repebble.com/guides/plugins): instances[0] is the next.
// plugins/launches/package.json declares the same names.
function instances(all, now) {
  return ahead(all, now).map(function (l) {
    var p = { liftoff: shape('timestamp', l.at), checked: shape('timestamp', all.heard) };
    if (l.exact < 2) delete p.liftoff.shortText; // no minute to tell anyone
    var texts = { name: l.name, rocket: l.rocket, site: l.site, precision: EXACTLY[l.exact], status: STATES[l.state], date: l.date };
    for (var k in texts) if (texts[k]) p[k] = shape('shortText', texts[k]);
    return { instanceId: l.id, properties: p };
  });
}
function from(given) {
  var heard, list = [];
  (given || []).forEach(function (one) {
    function part(name, shape, of) { var v = (one.properties || {})[name]; return v && v[shape] ? v[shape][of] : ''; }
    function text(name) { return part(name, 'shortText', 'text'); }
    function place(names, name, other) { var n = names.indexOf(text(name)); return n < 0 ? other : n; }
    var at = part('liftoff', 'timestamp', 'value');
    if (!at) return;
    heard = part('checked', 'timestamp', 'value') || Date.now() / 1000;
    list.push({ id: one.instanceId, name: text('name'), rocket: text('rocket'), site: text('site'), at: at,
      exact: place(EXACTLY, 'precision', 0), state: place(STATES, 'status', 1), date: text('date') });
  });
  return { heard: heard, list: list };
}

module.exports = { CATEGORY: CATEGORY, ITEM: ITEM, url: url, read: read, ahead: ahead, instances: instances, from: from, site: site, date: date };
