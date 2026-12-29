// The readings the wearer picked in the Pebble app (Settings, Plugins, Complications), up to five, of any plugin, for the spots set to
// show them. preferences/complications lists them in order, and each is then read from its own source, an instance by its place in
// it (developer.repebble.com/guides/plugins). One that can't be read or shown gives its place to the next. And what the spots that pick for
// themselves may show besides: how many cards are due, and the date and UTC as the wearer has them in the Date and Zulu plugin.
var cards = require('./cards');
var clock = require('./clock');
var plugins = require('./follow');
var schedule = require('./schedule');

var KEY = 'picks'; // localStorage: the last ones shown, until this time's have all answered
var ANSWER_BY = 8000;        // ms
var GOOD_FOR = 3600;         // seconds one stands once its source's word on it is over or an error came; the watch hides what it has then too
var MOST = 60;               // bytes of a text
var MOMENT = '\u0001';       // before a time, which the watch writes its own way
var DATED = 'date_and_zulu'; // what the clock has for the date and UTC
var FORMAT = '\u0002';       // before one of a clock's formats (clock.js), which the watch says by its own
var DENIED = 'PERMISSION_DENIED', GONE = 'PLUGIN_UNAVAILABLE';
// What a number is of, after it, where its property's own name doesn't say or says too much; "85%" could be of anything.
var OF = { battery_level: 'phone', uv_index: 'UV', precipitation: 'rain' };

var list = null, open = [];  // each { name, text (undefined until it answers, '' if there's nothing to show), until, denied }; the subscriptions to them
var besides = {};            // the cards and the clock: each { text, until }

function clean(s) {
  s = String(s).replace(/[\u0000-\u001f]+/g, ' ').trim();
  while (schedule.utf8Length(s) > MOST) s = s.slice(0, -1).replace(/[\ud800-\udbff]$/, '');
  return s;
}

// A property as a line of text, whichever shapes it has: the short one if it can, as some spots are narrow. `name` is the property's, and
// `title` what the thing it's of is called: a time alone doesn't say.
function words(p, name, title) {
  if (!p) return '';
  var text = p.shortText || p.longText, n = p.numericValue, when = p.timestamp, out;
  title = title && name !== 'name' ? ' ' + title : '';
  if (when && !(text && !/\d/.test(text.text))) return MOMENT + clean(Math.floor(when.value) + title); // else it's "All day"
  if (text) out = clean(text.text) + (when ? title : '');
  else if (n) out = Math.round(n.value * 10) / 10 + (!n.unit ? '' : /^[%\u00b0]/.test(n.unit) ? n.unit : ' ' + n.unit);
  else return p.boolean ? (p.boolean.value ? 'On' : 'Off') : '';
  return clean(out + (n && name && /^-?[\d.,]+%?$/.test(out) ? ' ' + (OF[name] || name.replace(/_/g, ' ')) : ''));
}

// The same of a clock's format.
function format(p) { return p && p.shortText ? FORMAT + clean(p.shortText.text) : ''; }

// Until when an answer good until `validUntil` (ms) is shown: GOOD_FOR past that, or with nothing said until the next.
function stands(validUntil) { return validUntil ? Math.max(validUntil, Date.now()) / 1000 + GOOD_FOR : Infinity; }
function saved(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } }

function follow(changed) {
  if (list || typeof Pebble.subscribeToSource !== 'function') return;
  list = [];
  list.waiting = true;
  Pebble.subscribeToSource({ category: 'preferences', item: 'complications', onError: function () { if (list.waiting) read([]); },
    onData: function (env) { read((env && env.instances) || []); } });

  function read(slots) {
    open.forEach(function (s) { if (s) s.unsubscribe(); });
    var mine = list = slots.map(function (slot) {
      var p = slot.properties || {};
      return { name: p.property ? p.property.shortText.text.replace(/_/g, ' ') : '' };
    });
    function set(one, text, validUntil) { // with nothing said, it stands until the next
      if (mine !== list) return;
      var was = one.text;
      one.text = text;
      one.until = stands(validUntil);
      if (was !== text) changed();
    }
    open = slots.map(function (slot, i) {
      var p = slot.properties || {}, name = p.property && p.property.shortText.text, at = p.index ? p.index.numericValue.value : 0;
      if (!name || !p.category || !p.item) { mine[i].text = ''; return null; }
      var category = p.category.shortText.text, item = p.item.shortText.text, ours = category === clock.CATEGORY && item === clock.NOW;
      return plugins.follow({ category: category, item: ours ? clock.FORMAT : item, properties: [name, 'name'], limit: at + 1,
        onData: function (env) {
          var one = (env && env.instances && env.instances[at]) || {}, all = one.properties || {}, called = all.name && (all.name.shortText || all.name.longText);
          mine[i].denied = false;
          set(mine[i], ours ? format(all[name]) : words(all[name], name, called && called.text), env && env.validUntilMs);
        },
        onError: function (e) { // late isn't gone
          var late = mine[i].text !== undefined && !(e && /DENIED|UNAVAILABLE/.test(e.code));
          mine[i].denied = !!e && e.code === DENIED;
          if (!late) set(mine[i], '');
          else mine[i].until = Math.min(mine[i].until, stands(1));
        } });
    });
    setTimeout(function () { mine.forEach(function (one) { if (one.text === undefined) set(one, ''); }); }, ANSWER_BY);
    if (!slots.length) changed();
  }
}

// The first `n` there are; null while one of them may still answer.
function first(n) {
  var out = [], now = Date.now() / 1000;
  if (!list || list.waiting) return null;
  for (var i = 0; i < list.length && out.length < n; i++) {
    if (list[i].text === undefined) return null;
    if (list[i].text && list[i].until > now) out.push(list[i].text);
  }
  return out;
}

// The ones this face may not read, by name.
function denied() { return (list || []).filter(function (one) { return one.denied; }).map(function (one) { return one.name; }); }

// Follows one of what's besides, needing no permission: `read` has its text from the instances. What it was last time stands until it answers.
function beside(key, category, item, property, read, changed) {
  var one = besides[key];
  if (one || typeof Pebble.subscribeToSource !== 'function') return;
  one = besides[key] = saved(key) || { text: '', until: 0 };
  function set(text, until) {
    var was = one.text;
    one.text = text;
    one.until = until;
    if (was !== text) changed();
  }
  plugins.follow({ category: category, item: item, properties: [property],
    onData: function (env) { set(read(((env && env.instances) || [])[0]), stands(env && env.validUntilMs)); },
    onError: function (e, misses) { // late isn't gone, nor is one that may be loading still
      if (e.code === DENIED || (e.code === plugins.MISSING && misses > 1)) set('', 0);
      else one.until = Math.min(one.until, stands(1));
    } });
}
// How many cards are due, and the format of the date and UTC, from whichever plugins serve them.
function count(changed) { beside('cards', cards.CATEGORY, cards.DUE, cards.DUE, cards.said, changed); }
function dated(changed) {
  beside('clock', clock.CATEGORY, clock.FORMAT, DATED, function (one) { return format(one && one.properties[DATED]).slice(1); }, changed);
}

// What follows the digits of OPTIONS (core/c/spots.c), as config.js `spots` says: until when the picks stand, and each spot's text, in order;
// for those that pick for themselves what each shows otherwise, how near an event is, and after a comma for one set to the next event if
// that's not as far as the watch looks, until when the cards stand, how many are due, and
// the format of the date and UTC if it isn't the watch's own.
// '' when none of it is wanted.
function tail(spots) {
  var each = spots.each, wanted = each.filter(function (s) { return s.picks; }).length, now = Math.floor(Date.now() / 1000), kept = null, got = wanted ? first(wanted) : null;
  if (got) {
    kept = { at: now, texts: got };
    localStorage.setItem(KEY, JSON.stringify(kept));
  } else if (wanted) {
    kept = saved(KEY);
  }
  if (kept && (!kept.texts.length || kept.at + GOOD_FOR <= now)) kept = null;
  var next = 0, texts = each.map(function (s) { return s.picks && kept ? kept.texts[next++] || '' : ''; });
  var out = [kept ? kept.at + GOOD_FOR : 0].concat(texts);
  var auto = each.some(function (s) { return s.auto; });
  if (auto || spots.near.event) out.push(each.map(function (s) { return s.otherwise; }).join('') + spots.near.auto + (spots.near.event && ',' + spots.near.event));
  if (auto) {
    var until = 0, format = besides.clock ? besides.clock.text : '';
    if (besides.cards && besides.cards.text) until = Math.floor(Math.min(besides.cards.until || 0, now + GOOD_FOR));
    if (until <= now) until = 0;
    if (until || format) out.push(until, until ? besides.cards.text : '');
    if (format) out.push(format);
    Object.keys(besides).forEach(function (key) { localStorage.setItem(key, JSON.stringify({ text: besides[key].text, until: key === 'cards' ? until : 0 })); });
  } else if (!kept && !spots.near.event) return '';
  return '\t' + out.join('\t');
}

module.exports = { follow: follow, count: count, dated: dated, denied: denied, tail: tail, words: words };
