// The phone side every face shares (PebbleKit JS). It gathers what the face needs, each from a source that needs no
// account: the calendar (calendar.js), sunrise, sunset and the weather (Open-Meteo), and an airport's report
// (airport.js: the one in the settings, or the nearest that reports), and sends it as the slots
// core/c/data.h lists. Sent as it starts, when the calendar changes, and whenever the watch asks (REFRESH).
//
// run(face), all but the name optional:
//   name, sections (config.js)
//   needs: { events, sun, weather, report, and of its airport: runways, forecast, near, round, short, lately, low (airport.js gather), traffic
//     (which way its pattern turns: traffic.js) }, or a function of the settings
//   idle(style, events, live, now) → whether a style has nothing to show this hour, for styles that take turns (config.js turn)
//   airport(place, settings) → the place whose report it shows, if it isn't the one that was asked for
//   data(got, settings, events) → DATA; got.airport is a place (airport.js), got.limits the plugin's (plugins/airport), if they use it
//   large(got, settings, events) → { id, bytes }, sent when the watch hasn't got it (core/c/large.h)
//   cards: whether it says how many are due itself, so its spots don't
//   live(changed): what comes by itself, like a plugin's source: changed(name, value) adds it to got
//   notice(got) → what the settings say first of all, { title, text }, or null; asked whenever something comes by itself
//   sources(settings) → what plugins it reads, if the wearer has them: { name: { category, item, read } }, in got.plugins
//   fetch(ask, settings, got): more answers
//   place(at, live, get, done, near, settings): what it makes of the position, done({ data, large, sun, airport }): SUN if it says it, and a
//     place whose report it shows, if it isn't the nearest; `near` are the stations round there, if it needs those
var airports = require('./airport');
var calendar = require('./calendar');
var configs = require('./config');
var deal = require('./deal');
var following = require('./follow');
var metar = require('./metar');
var net = require('./net');
var picks = require('./picks');
var schedule = require('./schedule');
var source = require('./source');

var SHARED_FOR = 45 * 60;       // seconds a plugin's answer stands: ours give a new one within 30 minutes
var SHARED_BY = 8000;           // ms to wait for its first
var WEATHER_FOR = 15 * 60;      // seconds Open-Meteo stands, so frequent BLE nudges don't refetch weather every minute
var AGE = 30 * 60, AGE_MOVING = 60; // seconds old a position may be, and for a face that follows it
var TRIES = 3, AGAIN_MS = 4000;
var MISSED = [60, 120, 240, 480]; // seconds: when it asks again after an answer didn't come, rather than wait for the watch to
var TOGETHER_MS = 200;          // what comes by itself within this goes in one message

function get(url, done, binary) {
  var x = new XMLHttpRequest();
  x.open('GET', url, true);
  x.timeout = 20000;
  if (binary) x.responseType = 'arraybuffer';
  // 204 is aviationweather.gov's "none".
  x.onload = function () { done(x.status === 200 ? (binary ? new Uint8Array(x.response) : x.responseText) : x.status === 204 ? '[]' : null); };
  x.onerror = x.ontimeout = function () { done(null); };
  x.send();
}

function weatherURL(at) {
  return 'https://api.open-meteo.com/v1/forecast?latitude=' + at.lat + '&longitude=' + at.lon +
    '&current=temperature_2m,weather_code,is_day&daily=sunrise,sunset&hourly=temperature_2m,weather_code,is_day&past_days=1&forecast_days=7&timezone=auto&timeformat=unixtime';
}

// SUN: sunrises and sunsets in time order.
function sun(w) {
  var out = [], d = w && w.daily;
  if (d) d.sunrise.forEach(function (r, i) { out.push([r, 'R'], [d.sunset[i], 'S']); });
  return schedule.encode(out.filter(function (e) { return e[0]; }).sort(function (a, b) { return a[0] - b[0]; }));
}

// REPORT, as core/c/data.h's Report reads it, from a station. An airport with no report still says which it is. What the
// face needs (run) may add which way that runway's pattern turns, and how far the visibility and the ceiling are under its limits and what
// that ceiling is.
function report(s, id, needs) {
  var traffic = needs && needs.traffic, low = needs && needs.low && s && s.low;
  if (!s) return id ? ['0', id, airports.short(id)].join('\t') : '';
  function field(v) { return v === null ? '' : v; }
  return [s.at, s.id, s.faa, s.name, s.category, s.altimeter, field(s.direction), s.wind === null ? '' : s.wind, field(s.gust),
    s.runway, field(s.heading), field(s.head), field(s.cross)].concat(traffic ? traffic(s.id, s.runway) : low ? '' : [], low ? [low.visibility, low.ceiling, low.cover] : []).join('\t');
}

// What plugins the wearer may have give (developer.repebble.com/guides/plugins), { name: { category, item, read } }: calls `changed`
// with the name and what's new, or the name alone once the plugin is gone, and `first` once each has answered or won't yet.
var AIRPORTS = { airport: { category: source.CATEGORY, item: source.AIRPORT, read: source.place },
  limits: { category: source.CATEGORY, item: source.LIMITS, read: source.limits } };
function share(sources, changed, first) {
  var names = Object.keys(sources), waiting = names.length, timer = setTimeout(function () { answered(true); }, SHARED_BY);
  function answered(late) {
    if (!waiting || (late !== true && --waiting)) return;
    waiting = 0;
    clearTimeout(timer);
    first();
  }
  names.forEach(function (name) {
    var open = true;
    function once() { if (open) { open = false; answered(); } }
    following.follow({ category: sources[name].category, item: sources[name].item,
      onData: function (env) { changed(name, sources[name].read(env && env.instances)); once(); },
      onError: function (e, misses) { if (e.code === following.MISSING && misses > 1) changed(name); once(); } });
  });
}

function run(face) {
  var config = configs.config(face.name, face.sections || []), last = null, asks = 0, holds = null; // the large thing the watch has, if that's known
  var sends = 0, newest = {}; // by key, the number of the last message with it
  var shared = {}, live = {}, soon, repick, ready = false;
  var missed = false, misses = 0, later; // whether the last refresh lacked an answer, and how many in a row did

  function fetch(url, done, binary) {
    get(url, function (body) { if (body === null) missed = true; done(body); }, binary);
  }
  var answer = net.asker(fetch);

  // `id` is of the large thing in it, if there's one. A message that fails goes again, without what a newer one has had since: that would
  // put the watch back to what was.
  function send(msg, id) {
    var mine = ++sends;
    Object.keys(msg).forEach(function (k) { newest[k] = mine; });
    if (msg.LARGE) holds = null; // it may arrive though it's said to fail
    function attempt(tries) {
      Pebble.sendAppMessage(msg, function () {
        console.log(face.name + ': sent');
        if (msg.LARGE && newest.LARGE === mine) holds = id;
      }, function () {
        if (tries > 1) setTimeout(function () { again(tries - 1); }, AGAIN_MS);
      });
    }
    function again(tries) {
      var left = {};
      Object.keys(msg).forEach(function (k) { if (newest[k] === mine) left[k] = msg[k]; });
      msg = left;
      if (Object.keys(msg).length) attempt(tries);
    }
    attempt(TRIES);
  }

  function wants(s) { return (typeof face.needs === 'function' ? face.needs(s) : face.needs) || {}; }

  function options() { return config.options() + picks.tail(config.spots()); }
  function follow() {
    var each = config.spots().each;
    function changed() {
      clearTimeout(repick);
      repick = setTimeout(function () {
        var no = picks.denied();
        config.spots().each.forEach(function (s) { // what the settings say under it
          if (s.picks) config.note(s.picks, 'picks', { text: no.length ? 'This face may not read ' + no.join(', ') : '', warn: true });
        });
        send({ OPTIONS: options() });
      }, TOGETHER_MS);
    }
    if (each.some(function (s) { return s.picks; })) picks.follow(changed);
    if (!face.cards && each.some(function (s) { return s.auto; })) picks.count(changed);
    if (each.some(function (s) { return s.dated; })) picks.dated(changed);
  }

  function turn() {
    var now = Date.now() / 1000 + deal.EARLY, events = calendar.list(now) || [];
    config.turn(now, function (style) { return !!face.idle && face.idle(style, events, live, now); });
  }

  function message() {
    var s = config.load(), needs = wants(s), now = Date.now() / 1000, msg = { OPTIONS: options() }, events = needs.events ? calendar.list(now) : null, large = null;
    if (events) msg.EVENTS = schedule.encode(events);
    if (last) {
      for (var k in live) last[k] = live[k];
      if (needs.sun && last.weather) msg.SUN = sun(last.weather);
      if (last.place && last.place.sun) msg.SUN = last.place.sun;
      // Nearest to where? Unknown, or no answer: the watch's own report stands until it's old.
      if (needs.report && last.airport !== undefined) msg.REPORT = report(last.airport.here, s.airport, needs);
      var data = face.data ? face.data(last, s, events || []) : last.place && last.place.data;
      large = face.large ? face.large(last, s, events || []) : last.place && last.place.large;
      if (large && large.id !== holds) msg.LARGE = large.bytes;
      if (data !== undefined) msg.DATA = data;
    }
    send(msg, large && large.id);
  }

  // What the plugins gave that still stands.
  function plugins() {
    var out = {};
    for (var name in shared) if (Date.now() / 1000 - shared[name].at < SHARED_FOR) out[name] = shared[name].value;
    return out;
  }

  // Every answer it needs, then the message from them all; only the newest refresh's counts.
  function refresh() {
    clearTimeout(later);
    missed = false;
    turn();
    var s = config.load(), needs = wants(s), got = { plugins: plugins() }, waiting = 1, mine = ++asks, placing = null;
    function settle() {
      if (--waiting || mine !== asks) return;
      if (placing) { var go = placing; placing = null; go(); return; }
      if (face.airport && got.airport && got.airport.here) got.airport = face.airport(got.airport, s, config);
      last = got;
      message();
      if (!missed) misses = 0;
      else if (misses < MISSED.length) later = setTimeout(refresh, MISSED[misses++] * 1000);
    }
    function ask(name, url, then, fresh) {
      waiting++;
      answer(name, url, function (body, at) {
        got[name] = body;
        got[name + 'At'] = at;
        if (then) then(body);
        settle();
      }, fresh);
    }
    // The plugin's airport, unless this face has its own; else the same from its source.
    function airport(at) {
      var theirs = got.plugins.airport, id = s.airport;
      if (!id && theirs && theirs.here) {
        if (!(needs.short || needs.round || needs.low || (needs.lately && !theirs.here.runway))) { got.airport = theirs; return; }
        id = theirs.here.id; // which it is; it doesn't say all this face needs
      }
      if (!id && !at) return;
      waiting++;
      airports.gather(answer, id, at, needs, Date.now() / 1000, function (place, whole) {
        if (place || s.airport) got.airport = place || { here: null }; // which it is, at least
        if (place && s.airport) config.note('airport', s.airport, place.here ? { text: whole || place.here.name } : { text: 'No reports from here', warn: true });
        settle();
      });
    }
    got.limits = shared.limits && shared.limits.value;
    if (needs.report && s.airport) airport();
    if (needs.sun || needs.weather || face.place || (needs.report && !s.airport)) {
      waiting++;
      net.position(face.place ? AGE_MOVING : AGE, function (at, live) {
        if (!live) missed = true;
        function place() {
          waiting++;
          face.place(at, live, function (url, binary, then) { fetch(url, then, binary); }, function (place) {
            got.place = place;
            if (needs.near && place) config.note('turns', 'hour', { text: place.airport ? 'Now ' + (place.airport.here.whole || place.airport.here.name) : '' });
            if (place && place.airport) got.airport = place.airport;
            settle();
          }, needs.near && got.airport && got.airport.near, s);
        }
        if (face.place && needs.near) placing = place; // it may be of one of those
        else if (face.place) place();
        if (at && (needs.sun || needs.weather)) ask('weather', weatherURL(at), null, WEATHER_FOR);
        if (needs.report && !s.airport) airport(at);
        settle();
      });
    }
    if (face.fetch) face.fetch(ask, s, got);
    settle();
  }

  Pebble.addEventListener('ready', function () {
    calendar.subscribe(message);
    follow();
    if (face.live) face.live(function (name, value) {
      live[name] = value;
      if (face.notice) config.notice(face.notice(live));
      clearTimeout(soon);
      soon = setTimeout(function () { if (last) message(); }, TOGETHER_MS);
    });
    function begin() { ready = true; refresh(); }
    // A face that follows the wearer finds the nearest airport itself, sooner than the plugin's next answer.
    var s = config.load(), sources = face.sources ? face.sources(s) : wants(s).report && !face.place ? AIRPORTS : {};
    if (!Object.keys(sources).length || typeof Pebble.subscribeToSource !== 'function') { begin(); return; }
    share(sources, function (name, value) {
      var gone = value === undefined;
      if (gone && !shared[name]) return;
      if (gone) delete shared[name]; else shared[name] = { value: value, at: Date.now() / 1000 };
      if (ready) refresh();
    }, begin);
  });
  Pebble.addEventListener('appmessage', function (e) {
    if (!e.payload || e.payload.REFRESH === undefined) return;
    holds = e.payload.REFRESH;
    if (ready) refresh();
  });
  Pebble.addEventListener('showConfiguration', function () { Pebble.openURL(config.url()); });
  Pebble.addEventListener('webviewclosed', function (e) {
    if (!e || !e.response || !config.save(e.response)) return;
    follow();
    turn();
    send({ OPTIONS: options() }); // at once; what it needs for them follows
    refresh();
  });
}

// The airport setting, the same in every face that has one.
var AIRPORT = configs.text('airport', 'Airport', 'ICAO code. Empty is the nearest that reports.', metar.airport, { placeholder: 'Nearest' });

module.exports = { run: run, AIRPORT: AIRPORT, report: report, sun: sun };
