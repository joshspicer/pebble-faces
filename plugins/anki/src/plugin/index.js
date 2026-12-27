// The Cards for Anki plugin: what's due in Anki, the cards to do next and how it's going, and a way to grade them, for any face or app
// (core/js/cards.js has the names; developer.repebble.com/guides/plugins). It keeps what it read last, for when Anki can't be reached.
var cards = require('../../../../core/js/cards');
var connect = require('./connect');
var grades = require('./grades');
var settings = require('./settings');

var PORT = 8765;          // AnkiConnect's own
var ANSWER_BY = 15000, GRADE_BY = 6000; // ms: an app waits for the second
var FRESH = 60;           // seconds what it read needs no asking again
var FEW = 5;              // cards left, when there are more to get
var KEY = 'key';          // in secureStorage
var ITEMS = [cards.DECK, cards.CARD, cards.PROGRESS];
var SOURCES = ITEMS.map(function (i) { return cards.CATEGORY + '/' + i; });

function anki(address, key, by) {
  var url = 'http://' + (address.indexOf(':') < 0 ? address + ':' + PORT : address);
  return connect.open(function (body) {
    return new Promise(function (done, fail) {
      setTimeout(function () { fail(new Error('No answer from ' + address)); }, by);
      fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        .then(function (r) { return r.json(); }).then(done, function () { fail(new Error('No answer from ' + address)); });
    });
  }, key);
}

// Sends the grades that are waiting, then reads everything again.
function refresh() {
  var s = settings().load();
  if (!s.address) return Promise.reject(new Error('Say where Anki is in the settings of Cards for Anki'));
  return Promise.resolve(Pebble.secureStorage.getItem(KEY)).then(function (key) {
    var there = anki(s.address, key, ANSWER_BY);
    return grades.send(there, Date.now()).then(function () { return there.read(s.chosen || [], Date.now() / 1000); });
  }).then(function (all) {
    localStorage.setItem(settings.DECKS, JSON.stringify(all.names));
    grades.keep(all);
    return grades.kept();
  });
}

Pebble.registerSourceHandler(function (request, respond) {
  if (request.category !== cards.CATEGORY || ITEMS.indexOf(request.item) < 0) { respond.error('PLUGIN_UNAVAILABLE'); return; }
  function answer(all) { respond.data({ validUntilMs: Date.now() + FRESH * 1000, instances: cards.instances(request.item, all) }); }
  var had = grades.kept(), more = had && had.cards.length < FEW && cards.due(had.decks) > had.cards.length;
  if (had && !more && Date.now() / 1000 - had.at < FRESH) { answer(had); return; }
  refresh().then(answer, function (e) {
    console.log(e.message);
    var all = grades.kept() || {};
    all.problem = e.message;
    answer(all);
  });
});

Pebble.registerActionHandler(function (request, respond) {
  var a = request.args || {};
  if (request.action !== cards.GRADE) { respond.error('INVALID_REQUEST'); return; }
  if (!/^\d+$/.test(a.card) || !connect.EASE[a.rating] || typeof a.reviews !== 'number') { respond.error('INVALID_ARGS'); return; }
  grades.add({ card: a.card, reviews: a.reviews, rating: a.rating });
  var s = settings().load();
  function saved() {
    respond.ok({ text: grades.waiting().length ? 'Saved. Anki gets it when it\'s in reach.' : 'Graded.', refreshed: SOURCES });
  }
  if (grades.missed(Date.now())) { saved(); return; }
  Promise.resolve(Pebble.secureStorage.getItem(KEY)).then(function (key) { return grades.send(anki(s.address, key, GRADE_BY), Date.now()); })
    .then(saved, saved);
});

// The settings page (tools/plugin.js) asks what to show, and sends what's saved. The key is never sent back to it.
Pebble.registerConfigHandler(function (message, respond) {
  function show(has) {
    var now = settings().shown();
    now.sections[0].settings[1].placeholder = has ? 'Saved' : '';
    respond(now);
  }
  function ready() { return Promise.resolve(Pebble.secureStorage.getItem(KEY)).then(function (key) { show(!!key); }); }
  if (!message || !message.save) { ready(); return; }
  var values = message.save, key = String(values.key || '').trim();
  values.key = '';
  settings().save(encodeURIComponent(JSON.stringify(values)));
  var address = settings().load().address;
  Promise.resolve(key ? Pebble.secureStorage.setItem(KEY, key) : null).then(refresh).then(function (all) {
    settings().note('address', address, { text: 'Connected: ' + cards.due(all.decks) + ' due' });
    Pebble.refreshSources(SOURCES);
  }, function (e) {
    settings().note('address', address, { text: /api key/i.test(e.message) ? 'Anki wants a different password' : e.message, warn: true });
  }).then(ready);
});
