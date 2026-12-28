// The readings the wearer picked in the Pebble app (Settings, Plugins, Complications), up to five, of any plugin, for the spots set to
// show them. preferences/complications lists them in order, and each is then read from its own source, an instance by its place in
// it (developer.repebble.com/guides/plugins). One that can't be read or shown gives its place to the next. And how many cards are due, for
// the spots that pick for themselves.
var cards = require('./cards');
var plugins = require('./follow');
var schedule = require('./schedule');

var KEY = 'picks', CARDS = 'cards'; // localStorage: the last ones shown, until this time's have all answered
var ANSWER_BY = 8000;        // ms
var GOOD_FOR = 3600;         // seconds one stands once its source's word on it is over or an error came; the watch hides what it has then too
var MOST = 60;               // bytes of a text
var MOMENT = '\u0001';       // before a time, which the watch writes its own way
var DENIED = 'PERMISSION_DENIED', GONE = 'PLUGIN_UNAVAILABLE';
// What a number is of, after it, where its property's own name doesn't say or says too much; "85%" could be of anything.
var OF = { battery_level: 'phone', uv_index: 'UV', precipitation: 'rain' };

var list = null, open = [];  // each { name, text (undefined until it answers, '' if there's nothing to show), until, denied }; the subscriptions to them
var due = null;              // { text, until } of the cards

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
      return plugins.follow({ category: p.category.shortText.text, item: p.item.shortText.text, properties: [name, 'name'], limit: at + 1,
        onData: function (env) {
          var one = (env && env.instances && env.instances[at]) || {}, all = one.properties || {}, called = all.name && (all.name.shortText || all.name.longText);
          mine[i].denied = false;
          set(mine[i], words(all[name], name, called && called.text), env && env.validUntilMs);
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

// How many cards are due, from whichever plugin serves them, needing no permission.
function count(changed) {
  if (due || typeof Pebble.subscribeToSource !== 'function') return;
  due = saved(CARDS) || { text: '', until: 0 }; // what it was until there's an answer
  function set(text, validUntil) {
    var was = due.text;
    due = { text: text, until: stands(validUntil) };
    if (was !== text) changed();
  }
  plugins.follow({ category: cards.CATEGORY, item: cards.DUE, properties: [cards.DUE],
    onData: function (env) { set(cards.said(env && env.instances), env && env.validUntilMs); },
    onError: function (e, misses) { // late isn't gone, nor is one that may be loading still
      if (e.code === DENIED || (e.code === GONE && misses > 1)) set('');
      else due.until = Math.min(due.until, stands(1));
    } });
}

// What follows the digits of OPTIONS (core/c/spots.c), as config.js `spots` says: until when the picks stand, and each spot's text, in order;
// for those that pick for themselves what each shows otherwise, how near an event is, until when the cards stand and how many are due.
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
  if (each.some(function (s) { return s.auto; })) {
    out.push(each.map(function (s) { return s.otherwise; }).join('') + spots.near);
    var until = due && due.text ? Math.floor(Math.min(due.until || 0, now + GOOD_FOR)) : 0;
    if (until > now) out.push(until, due.text);
    if (due) localStorage.setItem(CARDS, JSON.stringify({ text: due.text, until: until }));
  } else if (!kept) return '';
  return '\t' + out.join('\t');
}

module.exports = { follow: follow, count: count, denied: denied, tail: tail, words: words };
