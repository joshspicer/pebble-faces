// The Card Review plugin: what's due, the cards to do next and how it's going, and a way to grade them, for any face or app
// (core/js/cards.js has the names; developer.repebble.com/guides/plugins). The cards are a deck imported to the phone (phone.js) or those
// in Anki on a computer (anki.js): who asks can't tell which.
var anki = require('./anki'), cards = require('../../../../core/js/cards'), grades = require('./grades'), open = require('./package');
var parse = require('../../../../core/js/config').parse, phone = require('./phone'), schedule = require('./schedule'), settings = require('./settings'), store = require('./store');

var SHOW = 30;            // cards to have ready at once
var FILE_MOST = 25000000; // bytes: a file comes into memory whole
var SINCE = 1.7e9;        // seconds: before there was such a plugin
var OPENED = 'opened';    // localStorage: when the review app was, by its own side (src/pkjs)
var GIVEN = 'given';      // localStorage: the last [card, time the watch gave, time it was taken as]
var ITEMS = [cards.DECK, cards.CARD, cards.PROGRESS, cards.DUE];
var SOURCES = ITEMS.map(function (i) { return cards.CATEGORY + '/' + i; });

function now() { return Date.now() / 1000; }
// The seconds a time says, or now if it can't be when a grade was given.
function when(at) { return typeof at === 'number' && at > SINCE && at < now() + 60 ? Math.floor(at) : Math.floor(now()); }
// The same for a grade and what takes it back, though the watch's clock is wrong: one that had to be changed is remembered.
function given(card, at) {
  var was = parse(localStorage.getItem(GIVEN)) || [], is = when(at);
  if (was[0] === card && was[1] === at) return was[2];
  if (is !== at && typeof at === 'number') localStorage.setItem(GIVEN, JSON.stringify([card, at, is]));
  return is;
}

// Everything there is to show, from wherever it's kept.
function read() {
  var s = settings().load(), opened = Number(localStorage.getItem(OPENED));
  if (s.from === 'anki') return anki.read(s.address, s.chosen || [], opened / 1000 > anki.synced().tried);
  try { return Promise.resolve(phone.read(s.picked || [], now(), SHOW)); } catch (e) { return Promise.resolve({ problem: e.message }); }
}
// The cards to do next: one graded minutes ago waits its time, unless there's nothing else, as in Anki.
function next(all) {
  function wait(c) { return c.wait > now() ? c.wait : 0; }
  return all.cards.map(function (c, i) { return [c, i]; }).sort(function (a, b) { return wait(a[0]) - wait(b[0]) || a[1] - b[1]; })
    .slice(0, SHOW).map(function (x) { return x[0]; });
}

Pebble.registerSourceHandler(function (request, respond) {
  if (request.category !== cards.CATEGORY || ITEMS.indexOf(request.item) < 0) { respond.error('PLUGIN_UNAVAILABLE'); return; }
  read().then(function (all) {
    if (all.cards) all.cards = next(all);
    respond.data({ validUntilMs: Date.now() + anki.FRESH * 1000, instances: cards.instances(request.item, all) });
  });
});

Pebble.registerActionHandler(function (request, respond) {
  var a = request.args || {}, s = settings().load(), g;
  function said(text) { respond.ok({ text: text, refreshed: SOURCES }); }
  function failed(e) { console.log(e.message); respond.error('FAILED', e.message); }
  function undone(yes) { if (yes) said('Taken back.'); else respond.error(cards.TOO_LATE, s.from === 'anki' ? 'Anki has that grade. Undo it there' : 'That grade can\'t be taken back any more'); }
  if ([cards.GRADE, cards.UNDO].indexOf(request.action) < 0) { respond.error('INVALID_REQUEST'); return; }
  if (!/^\d+$/.test(a.card) || (request.action === cards.GRADE && !schedule.GRADES[a.rating]) || typeof a.reviews !== 'number') { respond.error('INVALID_ARGS'); return; }
  try {
    // `at` is when it was given (seconds) and `took` how long that was (ms). A review's number in Anki is its time in ms: the card makes up those.
    g = { card: a.card, reviews: a.reviews, rating: a.rating, at: given(a.card, a.at) * 1000 + Number(a.card) % 1000, took: a.took > 0 && a.took < Infinity ? Math.floor(a.took) : 0 };
    if (request.action === cards.UNDO) {
      if (s.from !== 'anki') { undone(phone.undo(g)); return; }
      anki.undo(s.address, g).then(undone).then(null, failed);
    } else if (s.from === 'anki') {
      anki.grade(s.address, g).then(function (there) { said(there ? 'Graded.' : 'Saved. Anki gets it when it\'s in reach.'); }).then(null, failed);
    } else {
      phone.grade(g);
      said('Graded.');
    }
  } catch (e) { failed(e); }
});

function many(n, what) { return n + ' ' + what + (n === 1 ? '' : 's'); }
// Reads a file the settings page let the wearer pick, and says what's in it.
function add(id) {
  return Pebble.fileSystem.getHandle(id).then(function (handle) { return handle.getFile(); }).then(function (file) {
    if (file.size > FILE_MOST) throw new Error('That file is ' + Math.round(file.size / 1e6) + ' MB, too big for the phone to read. In Anki, export it without media');
    return file.arrayBuffer();
  }).then(function (buffer) {
    var file = open.read(new Uint8Array(buffer));
    if (!file.cards.length) throw new Error('None of its ' + many(file.skipped, 'card') + ' has words on both sides');
    var gone = phone.add(file), text = many(file.cards.length, 'card') + ' added';
    if (file.skipped) text += '. ' + many(file.skipped, 'card') + ' without words on both sides left out';
    if (gone.length) text += '. ' + many(gone.reduce(function (n, d) { return n + d[1]; }, 0), 'card') + ' that aren\'t in the file removed from ' + gone.map(function (d) { return d[0]; }).join(', ');
    return { text: text };
  });
}

// The settings page (tools/plugin.js) asks what to show, sends what's saved, and says which button was pressed, with the file picked for
// it. The key is never sent back to it.
Pebble.registerConfigHandler(function (message, respond) {
  function show() {
    return Promise.resolve(Pebble.secureStorage.getItem(anki.KEY)).then(function (key) { respond(settings(!!key).shown()); });
  }
  if (!message || !message.save) { show(); return; }
  var values = message.save, key = String(values.key || '').trim(), was = settings().load(), s;
  function said(note) { settings().note(message.press || (s.from === 'anki' ? 'address' : 'file'), s.from === 'anki' && !message.press ? s.address : '', note); }
  function failed(e) { said({ text: e.message, warn: true }); }
  values.key = '';
  settings().save(encodeURIComponent(JSON.stringify(values)));
  s = settings().load();
  if (s.from !== was.from || s.address !== was.address) grades.forget();
  function done() {
    if (message.press === 'file') return add(message.file).then(said);
    if (message.press === 'remove') { store.clear(); said({ text: '' }); }
    if (s.from !== 'anki') return null;
    return anki.refresh(s.address, s.chosen || [], true, true).then(function (all) {
      localStorage.setItem(settings.DECKS, JSON.stringify(all.names));
      said({ text: 'Connected: ' + cards.due(all.decks) + ' due' + (all.open ? '. Anyone who can reach that address can change your cards without a password: set one, as in step 2' : ''), warn: all.open });
    });
  }
  Promise.resolve(key ? Pebble.secureStorage.setItem(anki.KEY, key) : null).then(done).then(null, failed).then(function () {
    Pebble.refreshSources(SOURCES);
    return show();
  });
});
