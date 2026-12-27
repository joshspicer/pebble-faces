// Asking the network, and remembering what it said for when it won't.
var parse = require('./config').parse;

var POSITION = 'position'; // localStorage: the last position the phone gave, for when it won't
var KEPT_FOR = 24 * 3600; // seconds an answer stands in for one that didn't come

// ask(name, url, done, fresh) from get(url, done(text or null)): the URL's JSON, kept under `name`. When one doesn't come, the last
// kept for the same URL stands in for a day. done gets it and when it was fetched. With `fresh` (seconds), one kept less than that
// long ago needs no asking. If get gives up (null) and the text comes after all, it's kept for the next time.
function asker(get) {
  return function (name, url, done, fresh) {
    var had = parse(localStorage.getItem(name)), now = Date.now() / 1000, open = true;
    function say(body, at) { if (open) { open = false; done(body, at); } }
    if (had && had.url !== url) had = null;
    if (had && fresh && now - had.at < fresh) { say(had.body, had.at); return; }
    get(url, function (text) {
      var body = parse(text);
      now = Date.now() / 1000;
      if (body) {
        localStorage.setItem(name, JSON.stringify({ url: url, at: now, body: body }));
        say(body, now);
      } else if (had && now - had.at < KEPT_FOR) say(had.body, had.at);
      else say(null);
    });
  };
}

// A plugin's get: it has fetch, but not XMLHttpRequest, and has to answer in time, so it gives up at `until` (ms). missed() is called for
// each that doesn't come.
function fetcher(until, missed) {
  return function (url, done) {
    var timer = setTimeout(function () { say(null); }, Math.max(0, until - Date.now()));
    function say(text) { clearTimeout(timer); if (!text && missed) missed(); done(text); }
    fetch(url).then(function (r) { return r.status === 204 ? '[]' : r.ok ? r.text() : null; }) // aviationweather.gov's "none"
      .then(null, function () { return null; }).then(say);
  };
}

// The phone's position, { lat, lon }, no older than `age` seconds, and true; if it won't give one within `by` ms, the last it gave (or
// null).
function position(age, done, by) {
  navigator.geolocation.getCurrentPosition(function (p) {
    var at = { lat: Math.round(p.coords.latitude * 100) / 100, lon: Math.round(p.coords.longitude * 100) / 100 };
    localStorage.setItem(POSITION, JSON.stringify(at));
    done(at, true);
  }, function () { done(parse(localStorage.getItem(POSITION)), false); }, { timeout: by || 15000, maximumAge: age * 1000 });
}

module.exports = { asker: asker, fetcher: fetcher, position: position };
