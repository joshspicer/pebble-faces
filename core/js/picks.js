// The readings the wearer picked in the Pebble app (Settings, Plugins, Complications), up to five, of any plugin, for the spots set to
// show them. preferences/complications lists them in order, and each is then read from its own source, an instance by its place in
// it (developer.repebble.com/guides/plugins). One that can't be read or shown gives its place to the next.
var plugins = require('./follow');
var schedule = require('./schedule');

var KEY = 'picks';           // localStorage: the last ones shown, until this time's have all answered
var ANSWER_BY = 8000;        // ms
var GOOD_FOR = 3600;         // seconds one stands once its source's word on it is over or an error came; the watch hides what it has then too
var MOST = 60;               // bytes of a text
var MOMENT = '\u0001';       // before a time, which the watch writes its own way

var list = null, open = [];  // each { text (undefined until it answers, '' if there's nothing to show), until }; the subscriptions to them

function clean(s) {
  s = String(s).replace(/[\u0000-\u001f]+/g, ' ').trim();
  while (schedule.utf8Length(s) > MOST) s = s.slice(0, -1).replace(/[\ud800-\udbff]$/, '');
  return s;
}

// A property as a line of text, whichever shapes it has: the short one if it can, as some spots are narrow.
function words(p) {
  if (!p) return '';
  if (p.timestamp) return MOMENT + Math.floor(p.timestamp.value);
  var text = p.shortText || p.longText, n = p.numericValue;
  if (text) return clean(text.text);
  if (n) return clean(Math.round(n.value * 10) / 10 + (!n.unit ? '' : /^[%\u00b0]/.test(n.unit) ? n.unit : ' ' + n.unit));
  return p.boolean ? (p.boolean.value ? 'On' : 'Off') : '';
}

function follow(changed) {
  if (list || typeof Pebble.subscribeToSource !== 'function') return;
  list = [];
  list.waiting = true;
  Pebble.subscribeToSource({ category: 'preferences', item: 'complications', onError: function () { if (list.waiting) read([]); },
    onData: function (env) { read((env && env.instances) || []); } });

  function read(slots) {
    open.forEach(function (s) { if (s) s.unsubscribe(); });
    var mine = list = slots.map(function () { return {}; });
    function set(one, text, validUntil) { // with nothing said, it stands until the next
      if (mine !== list) return;
      var was = one.text;
      one.text = text;
      one.until = validUntil ? Math.max(validUntil / 1000, Date.now() / 1000) + GOOD_FOR : Infinity;
      if (was !== text) changed();
    }
    open = slots.map(function (slot, i) {
      var p = slot.properties || {}, name = p.property && p.property.shortText.text, at = p.index ? p.index.numericValue.value : 0;
      if (!name || !p.category || !p.item) { mine[i].text = ''; return null; }
      return plugins.follow({ category: p.category.shortText.text, item: p.item.shortText.text, properties: [name], limit: at + 1,
        onData: function (env) {
          var one = env && env.instances && env.instances[at];
          set(mine[i], words(one && one.properties && one.properties[name]), env && env.validUntilMs);
        },
        onError: function (e) { // late isn't gone
          var late = mine[i].text !== undefined && !(e && /DENIED|UNAVAILABLE/.test(e.code));
          if (!late) set(mine[i], '');
          else mine[i].until = Math.min(mine[i].until, Date.now() / 1000 + GOOD_FOR);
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

// What follows the digits of OPTIONS (core/c/spots.c): until when, and each spot's text, in the order of `spots`, true for one that shows a
// pick. '' when none does.
function tail(spots) {
  var n = spots.filter(Boolean).length, now = Math.floor(Date.now() / 1000), kept = null, got = n ? first(n) : [];
  if (!n) return '';
  if (got) {
    kept = { at: now, texts: got };
    localStorage.setItem(KEY, JSON.stringify(kept));
  } else {
    try { kept = JSON.parse(localStorage.getItem(KEY)); } catch (e) { kept = null; }
  }
  if (!kept || !kept.texts.length || kept.at + GOOD_FOR <= now) return '';
  var next = 0;
  return '\t' + [kept.at + GOOD_FOR].concat(spots.map(function (on) { return on ? kept.texts[next++] || '' : ''; })).join('\t');
}

module.exports = { follow: follow, tail: tail, words: words };
