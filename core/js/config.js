// A face's settings: `sections` as the settings page draws them (settings_page.js), kept in localStorage on the phone.
// Each setting is a choice, a text, many of a list or a button, made with the functions below; a text is cleaned by its `clean`, and empty if it
// isn't valid. One with `when: [id, [options]]` shows only while that choice is at one of those, or with several such for any of them, and so
// does a section; `unless` is the other way round.
var deal = require('./deal');
var page = require('./settings_page');

var FARTHEST = '24'; // hours: how far ahead the watch looks for an event (core/c/data.c)
var KEY = 'settings', NOTES = 'notes', NOTICE = 'notice', TURN = 'turn';

function add(s, extra) { for (var k in extra) s[k] = extra[k]; return s; }

function choice(id, name, options, extra) {
  return add({ id: id, kind: 'choice', name: name, def: options[0][0],
    options: options.map(function (o) { return add({ id: o[0], name: o[1], sub: o[2] }, o[3]); }) }, extra);
}
function text(id, name, sub, clean, extra) {
  return add({ id: id, kind: 'text', name: name, sub: sub, def: '', clean: clean }, extra);
}
// Any of a list of names; none is all of them. A name that's not on the list for now stays picked.
function many(id, name, names) {
  return { id: id, kind: 'many', name: name, def: [], options: names.map(function (n) { return { id: n, name: n }; }) };
}
// Something to press, on a plugin's page; `pick` has the wearer pick a file for it, and `sure` is what it asks before it's pressed again.
function button(id, name, sub, extra) { return add({ id: id, kind: 'button', name: name, sub: sub, def: '' }, extra); }
// A whole number of knots the wearer enters; there's no default, as only they know it.
function knots(id, name, sub) {
  return text(id, name, sub, function (v) { return /^\s*[1-9]\d?\s*$/.test(v) ? String(Number(v)) : ''; },
    { number: true, placeholder: 'kt' });
}

// What the watch gets of a choice is its option's place in the list, so these lists are in the watch's order.

// A face's styles, first of all its settings: [id, name, sub, { picture }] each, then what only one of them needs. They can take turns, a
// new one each hour (`turn` below): the watch asks as it begins (core/c/app.h Face.turns, the first of the face's own options).
function style(options, own) {
  return { title: 'Style', settings: [choice('style', '', options, { watch: true }),
    turns('This style', 'Another style', 'The ticked ones, at random, each once before any comes again', { watch: true }),
    { id: 'styles', kind: 'many', def: [], when: ['turns', ['hour']], within: 'style' }].concat(own || []) };
}

// The essentials (core/c/spots.h): one or two spots, [name, default, extra] each (extra.id for one that isn't in the watch's order), with those
// of the options it has room for (all of them, unless extra.only lists some), the status icons, and whether it moves, if it can: true, or an
// extra. `day` is how the face writes one, if it isn't in English, and `cards` whether it says how many are due itself (phone.js).
function essentials(spots, moves, day, cards) {
  var date = day || 'SAT 26', all = [['date', date], ['utc', '18:10Z'], ['date_utc', date + ' \u00b7 18:10Z'], ['event', 'Next event'], ['none', 'Nothing'],
    ['picks', 'My picks', undefined, { means: 'Chosen in the Pebble app: Settings, Plugins, Complications' }],
    ['auto', 'Automatic', undefined, { means: 'An event that\u2019s near, ' + (cards ? '' : 'then flashcards if any are due, ') + 'or else:' }]];
  var chosen = spots.map(function (s, i) { return choice('spot' + (i + 1), s[0], all, add({ watch: true, def: s[1], sub: i ? '' : '18:10Z is the time in UTC' }, s[2])); });
  function at(option) { return chosen.map(function (s) { return [s.id, [option]]; }); }
  // What each shows when it picks for itself and there's neither.
  var otherwise = chosen.map(function (s) {
    return choice('else' + s.id.slice(-1), 'Otherwise', [['date_utc', date + ' \u00b7 18:10Z', undefined, { means: 'Written your way with our Date and Zulu plugin' }]].concat(
      ['date', 'utc', 'picks', 'none'].map(function (id) { return all.filter(function (o) { return o[0] === id; })[0]; })),
      { when: [s.id, ['auto']] });
  });
  // How many hours before it an event is near: for a spot set to the next event as far ahead as the watch looks, unless the wearer says
  // otherwise, and then it goes for one that picks for itself beside it too (nearness).
  var hours = [['1', '1 hour'], ['3', '3 hours'], ['6', '6 hours'], ['12', '12 hours'], [FARTHEST, 'A day']].map(function (o) { return [o[0], o[1] + ' before']; });
  var ahead = choice('ahead', 'An event is near', hours, { def: FARTHEST, when: at('event'), sub: 'Farther off, its spot is empty' });
  var near = choice('near', 'An event is near', hours, { def: '3', when: at('auto'), unless: at('event') });
  return { title: 'On the face', settings: [].concat.apply([], chosen.map(function (s, i) { return [s, otherwise[i]]; })).concat([ahead, near, choice('icons', 'Status icons', [
    ['problems', 'Problems only', undefined, { means: 'Watch battery low, phone disconnected' }],
    ['all', 'All', undefined, { means: 'Watch battery low, phone disconnected, Quiet Time, alarm, charging' }],
    ['off', 'Off']], { watch: true })]).concat(moves ? [add(choice('still', 'Movement', [['moves', 'On'], ['still', 'Off']],
    { watch: true, sub: 'While the backlight is on. Never on a low battery.' }), moves)] : []) };
}

// From settings, how many hours before an event it's near: { event, for a spot set to the next one, '' for as far as the watch looks,
// auto, for one that picks for itself }, '' for one there isn't.
function nearness(v) {
  function any(option) { return v.spot1 === option || v.spot2 === option; }
  var event = any('event') && v.ahead !== FARTHEST ? v.ahead : '';
  return { event: event, auto: any('auto') ? event || v.near : '' };
}
// The one of those there is, for what a face shows round an event besides.
function near(v) { var n = nearness(v); return n.event || n.auto; }

// For a face that can change by itself, on the hour: what stays (`same`) unless the wearer has it take turns (`other`, core/js/deal.js).
function turns(same, other, means, extra) {
  return choice('turns', 'Each hour', [['same', same], ['hour', other, undefined, { means: means }]], extra);
}
// The same for airports, and how near they are (airport.js `round`).
function nearby(same, other, means, round, extra) {
  return [turns(same, other, means, extra),
    choice('round', 'How near', ['10', '25', '50'].map(function (n) { return [n, n + ' NM']; }), { def: round, when: ['turns', ['hour']] })];
}

function parse(s) { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } }

// The wind limits a student or a pilot keeps to, the same wherever they're entered.
function limits() {
  return [knots('wind', 'Wind', 'The steady wind'), knots('cross', 'Crosswind', 'Gusts included'),
    knots('gust', 'Gust', 'How far the gusts are over the steady wind')];
}

var ORDER = ['date', 'utc', 'date_utc', 'event', 'none', 'picks', 'auto']; // what a spot can show, as core/c/spots.h has them

function config(name, sections) {
  var all = [].concat.apply([], sections.map(function (s) { return s.settings; }));

  // Anything missing or unknown goes back to its default.
  function checked(v) {
    var out = {};
    all.forEach(function (s) {
      var x = v && v[s.id];
      if (s.kind === 'many') out[s.id] = Array.isArray(x) ? x.filter(function (n) { return typeof n === 'string'; }) : s.def;
      else if (s.kind === 'button') out[s.id] = '';
      else if (s.kind === 'text') out[s.id] = s.clean(typeof x === 'string' ? x : s.def);
      else out[s.id] = s.options.some(function (o) { return o.id === x; }) ? x : s.def;
    });
    return out;
  }
  function saved() { return checked(parse(localStorage.getItem(KEY))); }
  // The styles that take turns; none if they don't.
  function turning(v) {
    if (v.turns !== 'hour' || !v.styles) return [];
    var every = named('style').options.map(function (o) { return o.id; }), some = every.filter(function (id) { return v.styles.indexOf(id) >= 0; });
    return some.length ? some : every;
  }
  function named(id) { return all.filter(function (s) { return s.id === id; })[0]; }
  // The settings as they are for now: with styles taking turns, `style` is the one whose turn it is.
  function load() {
    var v = saved(), one = (parse(localStorage.getItem(TURN)) || {}).style;
    if (turning(v).indexOf(one) >= 0) v.style = one;
    return v;
  }
  // Whose turn it is this hour. One that's idle(style), with nothing to show, waits, but it's not taken away within its hour.
  function turn(now, idle) {
    var kept = parse(localStorage.getItem(TURN)) || {}, ticked = turning(saved()), had = (kept.dealt || {})[Math.floor(now / 3600) * 3600];
    if (!ticked.length) return;
    var can = ticked.indexOf(had) >= 0 ? ticked : ticked.filter(function (id) { return !idle(id); });
    kept.style = can.length ? deal.hourly(kept, can, now, 1)[0].one : null;
    localStorage.setItem(TURN, JSON.stringify(kept));
    note('turns', 'hour', { text: kept.style ? 'Now ' + named('style').options.filter(function (o) { return o.id === kept.style; })[0].name : '' });
  }
  function save(response) {
    var v = null;
    try { v = JSON.parse(decodeURIComponent(response)); } catch (e) { return false; }
    localStorage.setItem(KEY, JSON.stringify(checked(v)));
    return true;
  }
  // OPTIONS for the watch (core/c/app.h app_option): style, icons, both spots, movement, then the face's own `watch` settings.
  function options() {
    var v = load(), digit = function (id) {
      var s = named(id);
      return s ? String(s.options.map(function (o) { return o.id; }).indexOf(v[id])) : '0';
    }, shared = ['style', 'icons', 'spot1', 'spot2', 'still'];
    return shared.concat(all.filter(function (s) { return s.watch && shared.indexOf(s.id) < 0; })
      .map(function (s) { return s.id; })).map(digit).join('');
  }
  // What picks.js needs to know of each spot, the first first: the setting that has it show one of the wearer's picks, if one does; whether it
  // picks for itself (`auto`), and what it shows otherwise, by its place among the options and whether that's the date and UTC. And how near an event is.
  function spots() {
    var v = load();
    return { near: nearness(v), each: ['1', '2'].map(function (n) {
      var auto = v['spot' + n] === 'auto', spot = named('spot' + n);
      return { auto: auto, dated: auto && v['else' + n] === 'date_utc', picks: auto ? v['else' + n] === 'picks' && 'else' + n : v['spot' + n] === 'picks' && 'spot' + n,
        otherwise: spot ? ORDER.indexOf(v['else' + n]) : 0 };
    }) };
  }
  // Keeps what was found for a text setting's value, { text, warn }, to show under it while it has that value.
  function note(id, value, n) {
    var notes = parse(localStorage.getItem(NOTES)) || {};
    notes[id] = { value: value, text: n.text, warn: n.warn };
    localStorage.setItem(NOTES, JSON.stringify(notes));
  }
  // Keeps what the page says on top, { title, text }; null is nothing. It's kept as the page may open before the phone knows again.
  function notice(n) { localStorage.setItem(NOTICE, JSON.stringify(n && { title: n.title, text: n.text })); }
  // What a page needs to draw them: their values, and each with what was found for the value it has.
  function shown() {
    var v = saved(), notes = parse(localStorage.getItem(NOTES)) || {}, first = parse(localStorage.getItem(NOTICE));
    return { values: v, sections: (first ? [{ title: first.title, text: first.text, settings: [] }] : []).concat(sections.map(function (sec) {
      return { title: sec.title, text: sec.text, live: sec.live, when: sec.when, unless: sec.unless, settings: sec.settings.map(function (s) {
        return add(add({}, s), notes[s.id] && notes[s.id].value === v[s.id] ? { note: notes[s.id] } : {});
      }) };
    })) };
  }
  function url() { var now = shown(); return page.url(name, now.values, now.sections); }
  return { load: load, turn: turn, save: save, note: note, notice: notice, options: options, spots: spots, shown: shown, url: url };
}

module.exports = { config: config, style: style, essentials: essentials, near: near, turns: turns, nearby: nearby, choice: choice, many: many, button: button, text: text, knots: knots, limits: limits, parse: parse };
