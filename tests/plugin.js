// A phone for the tests of plugins/anki: Pebble's own functions, with what's in its storage in `kept` and `secret`, the file picked in
// `picked`, and Anki (anki.js) in `there`. `room` is how much its storage takes.
var cards = require('../core/js/cards'), P = '../plugins/anki/src/plugin/', wait = global.setTimeout, log = console.log, on, failed = 0, tests = [];
var phone = { kept: {}, secret: {}, there: null, picked: null, asked: [], room: Infinity };

function size() { return Object.keys(phone.kept).reduce(function (n, k) { return n + k.length + phone.kept[k].length; }, 0); }
global.localStorage = { getItem: function (k) { return k in phone.kept ? phone.kept[k] : null; }, removeItem: function (k) { delete phone.kept[k]; },
  setItem: function (k, v) {
    var was = phone.kept[k];
    phone.kept[k] = String(v);
    if (size() <= phone.room) return;
    if (was === undefined) delete phone.kept[k]; else phone.kept[k] = was;
    throw new Error('QuotaExceededError');
  } };
global.setTimeout = function (f, ms) { var t = wait(f, ms); if (t.unref) t.unref(); return t; };
global.fetch = function (url, o) { phone.asked.push(url); return phone.there.post(JSON.parse(o.body)).then(function (a) { return { json: function () { return a; } }; }); };
global.Pebble = { secureStorage: { getItem: function (k) { return Promise.resolve(phone.secret[k]); }, setItem: function (k, v) { phone.secret[k] = v; return Promise.resolve(); } },
  fileSystem: { getHandle: function () { return Promise.resolve({ getFile: function () { return Promise.resolve(phone.picked); } }); } },
  refreshSources: function () {}, registerSourceHandler: function (f) { on.source = f; }, registerActionHandler: function (f) { on.action = f; }, registerConfigHandler: function (f) { on.config = f; } };

// Has the plugin answer, a fresh one each time, as Pebble starts it.
phone.run = function (what, message) {
  on = {};
  delete require.cache[require.resolve(P + 'index')];
  console.log = function () {};
  require(P + 'index');
  return new Promise(function (done) {
    if (what === 'config') on.config(message, done);
    else on[what](message, { data: done, ok: done, error: function (code, text) { done({ error: code, text: text }); } });
  }).then(function (r) { console.log = log; return r; });
};
phone.read = function (item) { return phone.run('source', { category: 'flashcards', item: item }).then(function (d) { return d.error ? d : cards.read(item, d.instances); }); };
phone.act = function (action, c, more) { return phone.run('action', { action: action, args: Object.assign({ card: c.id, reviews: c.reviews, took: 3000 }, more) }); };
phone.grade = function (c, rating, at) { return phone.act('grade', c, { rating: rating, at: at }); };
// Adds a file as the settings page does; resolves to what the page then has of it.
phone.add = function (file, size) {
  phone.picked = { size: size || file.length, arrayBuffer: function () { return Promise.resolve(file.buffer.slice(file.byteOffset, file.byteOffset + file.length)); } };
  return phone.run('config', { save: { from: 'file' }, press: 'file', file: 'x' }).then(function (now) { return now.sections[1].settings[0]; });
};
phone.named = function (list, front) { return list.filter(function (c) { return c.front === front; })[0]; };
phone.empty = function () { phone.kept = {}; phone.secret = {}; phone.asked = []; phone.room = Infinity; };

phone.test = function (name, fn) { tests.push([name, fn]); };
phone.each = function (list, fn) { return list.reduce(function (before, x) { return before.then(function () { return fn(x); }); }, Promise.resolve()); };
// Runs them all. The timers above don't keep node running, so this does until the last is done.
phone.start = function () {
  var going = setInterval(function () {}, 1000);
  process.exitCode = 1;
  phone.each(tests, function (t) {
    return Promise.resolve().then(t[1]).then(function () { log('ok ' + t[0]); }, function (e) { console.log = log; failed++; log('not ok ' + t[0] + '\n  ' + (e.stack || e)); });
  }).then(function () { clearInterval(going); process.exitCode = failed ? 1 : 0; });
};
module.exports = phone;
