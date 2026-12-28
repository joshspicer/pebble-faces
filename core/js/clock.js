// The date and the time in UTC (Zulu) as Pebble plugin sources (developer.repebble.com/guides/plugins): clock/now is the text at this
// minute, and clock/format the same properties as formats, for a watch that writes them by its own clock (core/c/clock.c), right at any
// minute with no phone. plugins/zulu/package.json declares the same names.
//
// "U;L:%a %d \u00b7 |0:%H:%MZ" is a format: U for capitals and I for Italian, a semicolon, then its pieces, each its zone, a colon and
// its text. A zone is L, the wearer's own, or minutes from UTC; "60>1806195600>120" has them change then. In the text %a and %b are the day
// and the month in three letters, %d %m %y %Y %H %M as in strftime, and %+ how far the day there is from the wearer's: "+1", "-1" or nothing.
var CATEGORY = 'clock', NOW = 'now', FORMAT = 'format';
var DAYS = { en: 'Sun Mon Tue Wed Thu Fri Sat', it: 'Dom Lun Mar Mer Gio Ven Sab' };
var MONTHS = { en: 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec', it: 'Gen Feb Mar Apr Mag Giu Lug Ago Set Ott Nov Dic' };
var MINUTE = 60;

function two(n) { return ('0' + n).slice(-2); }

// The text a format says at `now` (seconds).
function say(format, now) {
  var at = format.indexOf(';'), flags = format.slice(0, at), names = flags.indexOf('I') >= 0 ? 'it' : 'en';
  function wearers(d) { return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); }
  var today = wearers(new Date(now * 1000)), out = format.slice(at + 1).split('|').map(function (piece) {
    var colon = piece.indexOf(':'), zone = piece.slice(0, colon).split('>'), here = new Date(now * 1000), minutes;
    if (zone[0] === 'L') minutes = (Date.UTC(here.getFullYear(), here.getMonth(), here.getDate(), here.getHours(), here.getMinutes()) / 1000 - now + now % MINUTE) / MINUTE;
    else minutes = Number(zone.length > 1 && now >= Number(zone[1]) ? zone[2] : zone[0]);
    var d = new Date((now + minutes * MINUTE) * 1000), days = (Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - today) / 86400000;
    return piece.slice(colon + 1).replace(/%([abdmyYHM+])/g, function (all, c) {
      switch (c) {
        case 'a': return DAYS[names].split(' ')[d.getUTCDay()];
        case 'b': return MONTHS[names].split(' ')[d.getUTCMonth()];
        case 'd': return two(d.getUTCDate());
        case 'm': return two(d.getUTCMonth() + 1);
        case 'y': return two(d.getUTCFullYear() % 100);
        case 'Y': return String(d.getUTCFullYear());
        case 'H': return two(d.getUTCHours());
        case 'M': return two(d.getUTCMinutes());
        default: return days > 0 ? '+' + days : days ? String(days) : '';
      }
    });
  }).join('');
  return flags.indexOf('U') >= 0 ? out.toUpperCase() : out;
}

module.exports = { CATEGORY: CATEGORY, NOW: NOW, FORMAT: FORMAT, say: say };
