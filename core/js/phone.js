// The phone side every face shares (PebbleKit JS). It gathers what the face needs, each from a source that needs no
// account: the calendar (calendar.js), sunrise, sunset and the weather (Open-Meteo), and an airport's report
// (airport.js: the one in the settings, or the nearest that reports), and sends it as the slots
// core/c/data.h lists. Sent as it starts, when the calendar changes, and whenever the watch asks (REFRESH).
//
// run(face), all but the name optional:
//   name, sections (config.js)
//   needs: { events, sun, weather, report, and of its airport: runways, forecast, near }, or a function of the settings
//   data(got, settings, events) → DATA; got.airport is a place (airport.js), got.limits the plugin's (plugins/airport), if they use it
//   large(got, settings, events) → { id, bytes }, sent when the watch hasn't got it (core/c/large.h)
//   live(changed): what comes by itself, like a plugin's source: changed(name, value) adds it to got
//   fetch(ask, settings): more answers
//   place(at, live, get, done): what it makes of the position, done({ data, large })
var airports = require('./airport');
var calendar = require('./calendar');
var configs = require('./config');
var metar = require('./metar');
var net = require('./net');
var schedule = require('./schedule');
var source = require('./source');

var SHARED_FOR = 45 * 60;       // seconds the plugin's answer stands: it gives a new one every 15 minutes
var SHARED_BY = 8000;          // ms to wait for its first
var AGE = 30 * 60, AGE_MOVING = 60; // seconds old a position may be, and for a face that follows it
var TRIES = 3, AGAIN_MS = 4000;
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

var answer = net.asker(get);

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

// REPORT, as core/c/data.h's Report reads it, from a station. An airport with no report still says which it is.
function report(s, id) {
  if (!s) return id ? ['0', id, airports.short(id)].join('\t') : '';
  function field(v) { return v === null ? '' : v; }
  return [s.at, s.id, s.faa, s.name, s.category, s.altimeter, field(s.direction), s.wind === null ? '' : s.wind, field(s.gust),
    s.runway, field(s.heading), field(s.head), field(s.cross)].join('\t');
}

// The Airport weather plugin's sources (source.js), if the wearer has it: calls `changed` with what's new, and `first` once it's
// answered or won't.
function share(changed, first) {
  var waiting = 2, timer = setTimeout(function () { answered(true); }, SHARED_BY);
  function answered(late) {
    if (!waiting || (late !== true && --waiting)) return;
    waiting = 0;
    clearTimeout(timer);
    first();
  }
  function subscribe(item, read) {
    var open = true;
    function once() { if (open) { open = false; answered(); } }
    Pebble.subscribeToSource({ category: source.CATEGORY, item: item,
      onData: function (env) { changed(item, read(env && env.instances)); once(); }, onError: once });
  }
  subscribe(source.AIRPORT, source.place);
  subscribe(source.LIMITS, source.limits);
}

function run(face) {
  var config = configs.config(face.name, face.sections || []), last = null, asks = 0, holds = null; // the large thing the watch has, if that's known
  var sends = 0, newest = {}; // by key, the number of the last message with it
  var shared = {}, live = {}, soon, ready = false;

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

  function message() {
    var s = config.load(), needs = wants(s), now = Date.now() / 1000, msg = { OPTIONS: config.options() }, events = needs.events ? calendar.list(now) : null, large = null;
    if (events) msg.EVENTS = schedule.encode(events);
    if (last) {
      for (var k in live) last[k] = live[k];
      if (needs.sun && last.weather) msg.SUN = sun(last.weather);
      // Nearest to where? Unknown, or no answer: the watch's own report stands until it's old.
      if (needs.report && last.airport !== undefined) msg.REPORT = report(last.airport.here, s.airport);
      var data = face.data ? face.data(last, s, events || []) : last.place && last.place.data;
      large = face.large ? face.large(last, s, events || []) : last.place && last.place.large;
      if (large && large.id !== holds) msg.LARGE = large.bytes;
      if (data !== undefined) msg.DATA = data;
    }
    send(msg, large && large.id);
  }

  // Every answer it needs, then the message from them all; only the newest refresh's counts.
  function refresh() {
    var s = config.load(), needs = wants(s), got = {}, waiting = 1, mine = ++asks;
    function settle() {
      if (--waiting || mine !== asks) return;
      last = got;
      message();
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
      if (!s.airport && shared.airport && Date.now() / 1000 - shared.at < SHARED_FOR) { got.airport = shared.airport; return; }
      if (!s.airport && !at) return;
      waiting++;
      airports.gather(answer, s.airport, at, needs, Date.now() / 1000, function (place) {
        if (place || s.airport) got.airport = place || { here: null }; // which it is, at least
        if (place && s.airport) config.note('airport', s.airport, place.here ? { text: place.here.name } : { text: 'No reports from here', warn: true });
        settle();
      });
    }
    got.limits = shared.limits;
    if (needs.report && s.airport) airport();
    if (needs.sun || needs.weather || face.place || (needs.report && !s.airport)) {
      waiting++;
      net.position(face.place ? AGE_MOVING : AGE, function (at, live) {
        if (face.place) {
          waiting++;
          face.place(at, live, function (url, binary, then) { get(url, then, binary); }, function (place) {
            got.place = place;
            settle();
          });
        }
        if (at && (needs.sun || needs.weather)) ask('weather', weatherURL(at));
        if (needs.report && !s.airport) airport(at);
        settle();
      });
    }
    if (face.fetch) face.fetch(ask, s);
    settle();
  }

  Pebble.addEventListener('ready', function () {
    calendar.subscribe(message);
    if (face.live) face.live(function (name, value) {
      live[name] = value;
      clearTimeout(soon);
      soon = setTimeout(function () { if (last) message(); }, TOGETHER_MS);
    });
    function begin() { ready = true; refresh(); }
    if (!wants(config.load()).report || typeof Pebble.subscribeToSource !== 'function') { begin(); return; }
    share(function (item, value) {
      shared[item === source.LIMITS ? 'limits' : 'airport'] = item === source.LIMITS ? value : value.here ? value : null;
      shared.at = Date.now() / 1000;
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
    send({ OPTIONS: config.options() }); // at once; what it needs for them follows
    refresh();
  });
}

// The airport setting, the same in every face that has one.
var AIRPORT = configs.text('airport', 'Airport', 'ICAO code. Empty is the nearest that reports.', metar.airport, { placeholder: 'Nearest' });

module.exports = { run: run, AIRPORT: AIRPORT, report: report, sun: sun };
