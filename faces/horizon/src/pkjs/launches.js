// The launch T-minus counts down to: the next one, or the next whose name has what the settings say. The schedule is The
// Space Devs' Launch Library 2 (ll.thespacedevs.com/docs), which needs no account: 15 requests an hour from one address.
// Pure functions, so tests/launches.test.js runs them in node.
var AFTER = 3600;           // seconds a launch stays once its time has passed
var MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
// net_precision ids: how much of `net` is meant. To the second or minute; the hour; morning, afternoon, day; week.
var EXACT = [0, 1], ABOUT = [2], DAY = [3, 4, 5, 6];
// status ids, as the watch's LaunchState: go, unconfirmed, hold, flown, failed.
var STATES = { 1: 0, 2: 1, 8: 1, 5: 2, 6: 3, 3: 3, 9: 3, 7: 3, 4: 4 };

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

function pick(answer, now) {
  return ((answer && answer.results) || []).filter(function (l) {
    var t = Date.parse(l.net) / 1000;
    return l.net && (!exact(l) || t > now - AFTER);
  }).sort(function (a, b) { return Date.parse(a.net) - Date.parse(b.net); })[0] || null;
}

// DATA: when the schedule was asked, liftoff, how exact, the state, the mission, the site and the date.
function data(answer, heard, now) {
  var l = pick(answer, now);
  if (!l) return String(Math.floor(heard || now));
  var state = STATES[l.status && l.status.id];
  return [Math.floor(heard), Date.parse(l.net) / 1000, exact(l), state === undefined ? 1 : state,
    mission(l).substring(0, 38), site(l).substring(0, 38), date(l)].join('\t').replace(/\n/g, ' ');
}

module.exports = { url: url, data: data, site: site, date: date };
