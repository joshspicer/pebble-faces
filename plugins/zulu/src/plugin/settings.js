// How the wearer wants the date and Zulu written: a look that's ready, or their own, and what goes for either. And that as formats (clock.js).
var clock = require('../../../../core/js/clock'), configs = require('../../../../core/js/config'), zones = require('./zones');

var LOOKS = {
  day: { weekday: 'yes' }, month: { month: 'name', colon: 'no', between: 'space' }, group: { whose: 'utc', between: 'none', colon: 'no' }, first: { order: 'time', weekday: 'yes' }
};
// What a look has unless it says otherwise: the first of each choice in `own` below, but for these.
var PLAIN = { order: 'date', weekday: 'no', month: 'none', year: 'none', colon: 'yes', mark: 'z', between: 'dot' };
var BETWEEN = { dot: ' \u00b7 ', space: ' ', slash: ' / ', dash: ' - ', none: '' };
var MARK = { z: 'Z', utc: ' UTC', none: '' };

// Everything a look says, with the settings that go for any.
function look(v) {
  var out = {};
  function take(from) { for (var k in from) out[k] = from[k]; }
  take(PLAIN);
  take(v);
  if (v.look !== 'own') { take(PLAIN); take({ first: 'day' }); take(LOOKS[v.look]); }
  return out;
}

// { property: its format }
function formats(v, now) {
  var l = look(v), flags = (l.capitals === 'yes' ? 'U' : '') + (l.language === 'it' ? 'I' : '') + ';', home = l.whose === 'utc' ? '0:' : 'L:';
  var hours = '%H' + (l.colon === 'yes' ? ':' : '') + '%M', next = l.whose === 'utc' || l.next === 'no' ? '' : '%+';
  var month = l.month === 'name' ? '%b' : l.month === 'number' ? '%m' : '', join = l.month === 'number' ? '/' : ' ';
  var day = [l.weekday === 'yes' ? '%a' : '', !month ? '%d' : l.first === 'month' ? month + join + '%d' : '%d' + join + month,
    l.year === 'short' ? '%y' : l.year === 'long' ? '%Y' : ''].filter(Boolean);
  day = day.length > 2 && join === '/' ? day[0] + ' ' + day[1] + '/' + day[2] : join === '/' && l.weekday !== 'yes' ? day.join('/') : day.join(' ');
  var date = home + day, zulu = '0:' + hours + MARK[l.mark] + next, between = BETWEEN[l.between];
  var there = zones.PLACES.filter(function (p) { return p[0] === l.zone; })[0], zone = there && zones.format(there[2], now);
  var out = {
    date_and_zulu: flags + (l.order === 'time' ? zulu + between + '|' + date : date + between + '|' + zulu),
    zulu: flags + zulu,
    zulu_short: flags + '0:%H%MZ' + next,
    date: flags + (day === '%d' ? home + '%a %d' : date)
  };
  if (zone) out.other_zone = flags + zone + ':' + (l.capitals === 'yes' ? (l.label || there[0]).toUpperCase() : l.label || there[0]) + ' ' + hours + '%+';
  return out;
}

// The page's settings; `draft` is what's on it now, before it's saved.
function settings(draft) {
  var now = Date.now() / 1000, c = configs.choice, own = ['look', ['own']];
  function config(looks, text) {
    return configs.config('Date and Zulu', [
      { title: 'Now', live: true, text: text, settings: [] },
      { title: 'Look', settings: [c('look', '', looks.concat([['own', 'My own', 'Choose each part']]))] },
      { title: 'My own', when: own, settings: [
        c('order', 'First', [['date', 'The date'], ['time', 'The time']]),
        c('weekday', 'Day of the week', [['yes', 'MON'], ['no', 'Hidden']]),
        c('month', 'Month', [['name', 'DEC'], ['number', '12'], ['none', 'Hidden']]),
        c('first', 'Day and month', [['day', '28 DEC'], ['month', 'DEC 28']], { when: ['month', ['name', 'number']] }),
        c('year', 'Year', [['none', 'Hidden'], ['short', '26'], ['long', '2026']]),
        c('between', 'Between them', [['dot', '\u00b7'], ['slash', '/'], ['dash', '-'], ['space', 'A space'], ['none', 'Nothing']]),
        c('colon', 'Time', [['yes', '14:05'], ['no', '1405']]),
        c('mark', 'After the time', [['z', 'Z'], ['utc', 'UTC'], ['none', 'Nothing']])] },
      { title: 'For any look', settings: [
        c('whose', 'The date is', [['local', 'Where you are'], ['utc', 'In UTC']]),
        c('next', 'Another day in UTC', [['yes', '+1'], ['no', 'Not marked']], { sub: 'After the time, when its day isn\u2019t yours', when: ['whose', ['local']] }),
        c('capitals', 'Letters', [['yes', 'MON'], ['no', 'Mon']]),
        c('language', 'Language', [['en', 'English'], ['it', 'Italiano']])] },
      { title: 'Another place', text: 'The time there is a complication of its own: other zone.', settings: [
        c('zone', 'Place', [['none', 'None']].concat(zones.PLACES.map(function (p) { return [p[0], p[1]]; }))),
        configs.text('label', 'Its name', 'Up to 6 letters. Empty is a short one.', function (s) { return s.replace(/[^\w\u00c0-\u017f .-]/g, '').trim().slice(0, 6); },
          { words: true, placeholder: 'LON' })] }]);
  }
  // Each look by how it writes the date and time now, with the settings that go for any.
  var looks = Object.keys(LOOKS), v = draft || config(looks.map(function (id) { return [id, id]; })).load();
  var f = formats(v, now);
  return config(looks.map(function (id) {
    var other = {};
    for (var k in v) other[k] = v[k];
    other.look = id;
    return [id, clock.say(formats(other, now).date_and_zulu, now)];
  }), Object.keys(f).map(function (k) { return k.replace(/_/g, ' ') + ': ' + clock.say(f[k], now); }).join('\n'));
}

module.exports = { settings: settings, formats: formats };
