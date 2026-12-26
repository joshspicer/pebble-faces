// The phone side every face shares (PebbleKit JS). It gathers what the face needs, each from a source that needs no
// account: the calendar (calendar.js), sunrise, sunset and the weather (Open-Meteo), and an airport's report
// (aviationweather.gov: the one in the settings, or the nearest that reports), and sends it as the slots
// core/c/data.h lists. Sent as it starts, when the calendar changes, and whenever the watch asks (REFRESH).
//
// run(face): { name, sections (config.js), needs: { events, sun, weather, report } (or a function of the settings), data(got, settings, events) → DATA,
// fetch(ask, settings) for more answers, place(at, live, get, done) for what a face makes of the position: done({ data, chart }) },
// where chart is { id, bytes } (core/c/chart.h), sent when the watch hasn't got it.
var calendar = require('./calendar');
var configs = require('./config');
var metar = require('./metar');
var runways = require('./runways');
var schedule = require('./schedule');

var KEPT_FOR = 24 * 3600;       // seconds an answer stands in for one that didn't come
var RUNWAYS_FOR = 7 * KEPT_FOR; // an airport's runways aren't asked for again within this
var NEAR = 0.8;                 // degrees each way to look for the nearest airport
var POSITION = 'position';      // localStorage: the last position the phone gave, for when it won't
var AGE = 30 * 60, AGE_MOVING = 60; // seconds old a position may be, and for a face that follows it
var TRIES = 3, AGAIN_MS = 4000;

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

// `url`'s answer, kept under `name`: when one doesn't come, the last kept for the same URL stands in for a day.
// `done` gets it and when it was fetched. With `fresh` (seconds), one kept less than that long ago needs no asking.
function answer(name, url, done, fresh) {
  var had = configs.parse(localStorage.getItem(name)), now = Date.now() / 1000;
  if (had && had.url !== url) had = null;
  if (had && fresh && now - had.at < fresh) { done(had.body, had.at); return; }
  get(url, function (text) {
    var body = configs.parse(text);
    now = Date.now() / 1000;
    if (body) {
      localStorage.setItem(name, JSON.stringify({ url: url, at: now, body: body }));
      done(body, now);
    } else if (had && now - had.at < KEPT_FOR) done(had.body, had.at);
    else done(null);
  });
}

// The phone's position, { lat, lon }, no older than `age` seconds, and true; if it won't give one, the last it gave (or null).
function position(age, done) {
  navigator.geolocation.getCurrentPosition(function (p) {
    var at = { lat: Math.round(p.coords.latitude * 100) / 100, lon: Math.round(p.coords.longitude * 100) / 100 };
    localStorage.setItem(POSITION, JSON.stringify(at));
    done(at, true);
  }, function () { done(configs.parse(localStorage.getItem(POSITION)), false); }, { timeout: 15000, maximumAge: age * 1000 });
}

function weatherURL(at) {
  return 'https://api.open-meteo.com/v1/forecast?latitude=' + at.lat + '&longitude=' + at.lon +
    '&current=temperature_2m,weather_code,is_day&daily=sunrise,sunset&hourly=temperature_2m,weather_code,is_day&past_days=1&forecast_days=7&timezone=auto&timeformat=unixtime';
}
function metarURL(where) { return 'https://aviationweather.gov/api/data/metar?' + where + '&format=json'; }

// The nearest of some METARs to a position.
function nearest(list, at) {
  var far = function (m) {
    var x = (m.lon - at.lon) * Math.cos(at.lat * Math.PI / 180), y = m.lat - at.lat;
    return x * x + y * y;
  };
  return (list || []).slice().sort(function (a, b) { return far(a) - far(b); })[0] || null;
}

// SUN: sunrises and sunsets in time order.
function sun(w) {
  var out = [], d = w && w.daily;
  if (d) d.sunrise.forEach(function (r, i) { out.push([r, 'R'], [d.sunset[i], 'S']); });
  return schedule.encode(out.filter(function (e) { return e[0]; }).sort(function (a, b) { return a[0] - b[0]; }));
}

// REPORT, as core/c/data.h's Report reads it. An airport with no report still says which it is.
function report(m, airport, id) {
  if (!m) return id ? ['0', id, short(id)].join('\t') : '';
  var wind = runways.wind(m), ends = runways.ends(airport), f = runways.favoured(ends, wind);
  var known = wind && ends.length;
  return [m.obsTime, m.icaoId, short(m.icaoId), metar.name(m), metar.flight(m), metar.altimeter(m),
    wind && wind.direction !== null ? wind.direction : '', wind ? wind.speed : '', (wind && wind.gust) || '',
    f && f.id ? f.id : '', f && f.id ? headingOf(ends, f.id) : '', known ? (f ? f.head : 0) : '',
    known ? runways.most(f) : ''].join('\t');
}
function headingOf(ends, id) { return Math.round(ends.filter(function (e) { return e.id === id; })[0].heading); }
// Charts and pilots use the three letters of a contiguous US airport.
function short(id) { return /^K[A-Z]{3}$/.test(id) ? id.substring(1) : id; }

function run(face) {
  var config = configs.config(face.name, face.sections || []), last = null, asks = 0, holds = null; // the chart the watch has

  function send(msg, tries, sent) {
    Pebble.sendAppMessage(msg, function () {
      console.log(face.name + ': sent');
      if (sent) sent();
    }, function () {
      if (tries > 1) setTimeout(function () { send(msg, tries - 1, sent); }, AGAIN_MS);
    });
  }

  function wants(s) { return (typeof face.needs === 'function' ? face.needs(s) : face.needs) || {}; }

  function message() {
    var s = config.load(), needs = wants(s), now = Date.now() / 1000, msg = { OPTIONS: config.options() }, events = needs.events ? calendar.list(now) : null, chart = null;
    if (events) msg.EVENTS = schedule.encode(events);
    if (last) {
      if (needs.sun && last.weather) msg.SUN = sun(last.weather);
      // Nearest to where? Unknown, or no answer: the watch's own report stands until it's old.
      if (needs.report && last.metar !== undefined) msg.REPORT = report(last.metar, last.airport, s.airport);
      var data = face.data ? face.data(last, s, events || []) : last.place && last.place.data;
      chart = last.place && last.place.chart;
      if (chart && chart.id !== holds) msg.CHART = chart.bytes;
      if (data !== undefined) msg.DATA = data;
    }
    send(msg, TRIES, function () { if (msg.CHART) holds = chart.id; });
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
    function airport(m) {
      if (needs.runways && m) {
        ask('details', 'https://aviationweather.gov/api/data/airport?ids=' + m.icaoId + '&format=json', function (d) {
          got.airport = d && d[0];
        }, RUNWAYS_FOR);
      }
    }
    if (needs.report && s.airport) {
      ask('reports', metarURL('ids=' + s.airport), function (list) {
        got.metar = (list && list[0]) || null;
        if (list) config.note('airport', s.airport, got.metar ? { text: got.metar.name } : { text: 'No reports from here', warn: true });
        airport(got.metar);
      });
    }
    if (needs.sun || needs.weather || face.place || (needs.report && !s.airport)) {
      waiting++;
      position(face.place ? AGE_MOVING : AGE, function (at, live) {
        if (face.place) {
          waiting++;
          face.place(at, live, function (url, binary, then) { get(url, then, binary); }, function (place) {
            got.place = place;
            settle();
          });
        }
        if (at && (needs.sun || needs.weather)) ask('weather', weatherURL(at));
        if (at && needs.report && !s.airport) {
          ask('near', metarURL('bbox=' + [at.lat - NEAR, at.lon - NEAR, at.lat + NEAR, at.lon + NEAR]
            .map(function (n) { return n.toFixed(2); }).join(',')), function (list) {
            if (!list) return;
            got.metar = nearest(list, at);
            airport(got.metar);
          });
        }
        settle();
      });
    }
    if (face.fetch) face.fetch(ask, s);
    settle();
  }

  Pebble.addEventListener('ready', function () {
    calendar.subscribe(message);
    refresh();
  });
  Pebble.addEventListener('appmessage', function (e) {
    if (!e.payload || e.payload.REFRESH === undefined) return;
    holds = e.payload.REFRESH;
    refresh();
  });
  Pebble.addEventListener('showConfiguration', function () { Pebble.openURL(config.url()); });
  Pebble.addEventListener('webviewclosed', function (e) {
    if (!e || !e.response || !config.save(e.response)) return;
    send({ OPTIONS: config.options() }, TRIES); // at once; what it needs for them follows
    refresh();
  });
}

// The airport setting, the same in every face that has one.
var AIRPORT = configs.text('airport', 'Airport', 'ICAO code. Empty is the nearest that reports.', metar.airport, { placeholder: 'Nearest' });

module.exports = { run: run, AIRPORT: AIRPORT, report: report, nearest: nearest, sun: sun };
