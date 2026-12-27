// The cards as Anki on a computer has them: reached over the network (connect.js), with what it said last for when it isn't in reach, and
// kept in step with AnkiWeb, so a phone with Anki has the same.
var connect = require('./connect'), grades = require('./grades'), parse = require('../../../../core/js/config').parse;

var PORT = 8765;        // AnkiConnect's own
var READ_BY = 17000, GRADE_BY = 6000, SAVE_BY = 120000; // ms for all of it: Pebble waits 20 s, an app less, a settings page longer
var SYNC_BY = 9000;     // of READ_BY
var FRESH = 60;         // seconds what it read needs no asking again
var FEW = 5;            // cards left, when there are more to get
var SYNC = 'sync', KEY = 'key'; // in localStorage; in secureStorage
var OFTEN = 60, OLD = 1800;     // seconds between syncs: at least, and with nothing new here

function synced() { return parse(localStorage.getItem(SYNC)) || { at: 0, tried: 0, changed: false, problem: '' }; }
function saveSync(s) { localStorage.setItem(SYNC, JSON.stringify(s)); }

// Resolves to Anki, which has `by` ms for everything it's asked.
function reach(address, by) {
  var url = 'http://' + (address.indexOf(':') < 0 ? address + ':' + PORT : address), until = Date.now() + by;
  if (!address) return Promise.reject(new Error('Say where Anki is in the settings of Cards for Anki'));
  function post(body, most) {
    return new Promise(function (done, fail) {
      function none() { fail(new Error('No answer from ' + address)); }
      setTimeout(none, Math.max(0, Math.min(until - Date.now(), most || by)));
      fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        .then(function (r) { return r.json(); }).then(done, none);
    });
  }
  return Promise.resolve(Pebble.secureStorage.getItem(KEY)).then(function (key) {
    return connect.open(function (body) { return post(body, body.action === 'sync' && by < SAVE_BY ? SYNC_BY : 0); }, key);
  });
}

// Syncs, if there's something new here (not after every grade: once in a while, and after the last), `soon` something may be elsewhere, or it's been a while. An Anki that's not signed in to AnkiWeb is
// no problem: it has the cards. `must` is however short ago the last was.
function sync(there, soon, must) {
  var s = synced(), now = Date.now() / 1000, all = grades.kept(), done = s.changed && all && !all.cards.length;
  if ((now - s.tried < OFTEN && !done && !must) || !(s.changed || soon || now - s.at > OLD)) return Promise.resolve();
  s.tried = now;
  saveSync(s);
  return there.sync().then(function () {
    saveSync({ at: now, tried: now, changed: false, problem: '' });
  }, function (e) {
    if (/^No answer/.test(e.message)) return; // it's still at it
    s.problem = /not configured/i.test(e.message) ? 'Anki isn\'t signed in to AnkiWeb, so your reviews stay on the computer' : 'Anki couldn\'t sync: ' + e.message.split('\n')[0].replace(/\.$/, '');
    if (/not configured/i.test(e.message)) s.at = now;
    saveSync(s);
  });
}
function send(there) {
  return grades.send(there, Date.now()).then(function (n) {
    var s = synced();
    if (n) { s.changed = true; saveSync(s); }
  });
}

// What Anki has: first what other devices did, then the grades that are waiting, then everything.
function refresh(address, chosen, soon, saving) {
  return reach(address, saving ? SAVE_BY : READ_BY).then(function (there) {
    return sync(there, soon || grades.waiting().length > 0).then(function () { return send(there); })
      .then(function () { return saving || !grades.brought() ? grades.bring(there) : null; })
      .then(function (how) {
        var s = synced();
        if (how && how.sent) { s.changed = true; saveSync(s); }
        return saving ? sync(there, false, true) : null;
      }).then(function () {
        return there.read(chosen, Date.now() / 1000);
      });
  }).then(function (all) { grades.keep(all); return grades.kept(); });
}

// Resolves to all there is to show; with a `problem` if that's not what Anki has now.
function read(address, chosen, soon) {
  var had = grades.kept(), more = had && had.cards.length < FEW && had.decks.reduce(function (n, d) { return n + d.due; }, 0) > had.cards.length;
  if (had && !more && !soon && Date.now() / 1000 - had.at < FRESH) return Promise.resolve(had);
  return refresh(address, chosen, soon).then(null, function (e) {
    console.log(e.message);
    var all = grades.kept() || {};
    all.problem = e.message;
    return all;
  });
}

// Keeps a grade, and gives it to Anki if it's in reach. Resolves to whether it has it.
function grade(address, g) {
  grades.add(g);
  if (grades.missed(Date.now())) return Promise.resolve(false);
  return reach(address, GRADE_BY).then(function (there) { return send(there).then(function () { return sync(there); }); })
    .then(function () { return !grades.waiting().length; }, function () { return false; });
}

module.exports = { read: read, grade: grade, refresh: refresh, synced: synced, FRESH: FRESH, KEY: KEY };
