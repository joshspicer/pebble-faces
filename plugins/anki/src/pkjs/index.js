// The review app's phone side: the cards the plugin beside it (src/plugin) has to the watch, and the watch's grades back to it.
var cards = require('./core/cards');
var phone = require('./core/phone');

var PLUGIN = '8c6b61c0-a5e3-4c59-b888-1704f0060279'; // this app's own, package.json

localStorage.setItem('opened', Date.now()); // the plugin has the same localStorage: it looks for news from Anki

phone.run({
  name: 'Card Review',
  live: function (changed) { cards.follow([cards.CARD, cards.PROGRESS], PLUGIN, changed); },
  // How many are due, if it's known; what's wrong; and how many of them the watch can show (a picture it can't).
  data: function (got) {
    var p = got.progress;
    return p && got.card ? [p.due === null ? '' : p.due, p.problem, got.card.length].join('\t') : got.trouble ? '\t' + got.trouble.text : undefined;
  },
  large: function (got) { return got.card && cards.encode(got.card, []); }
});

// One at a time, each told to the watch once the plugin has it: until then the watch keeps it.
var before = Promise.resolve();
Pebble.addEventListener('appmessage', function (e) {
  var g = e.payload;
  if (!g || !g.GRADE) return;
  var args = { card: g.CARD, reviews: g.REVIEWS, at: g.AT }, undo = g.GRADE === cards.UNDO;
  if (!undo) { args.rating = g.GRADE; args.took = g.TOOK; }
  before = before.then(function () {
    return Pebble.invokeAction({ plugin: PLUGIN, action: undo ? cards.UNDO : cards.GRADE, args: args });
  }).then(function (r) {
    console.log(g.GRADE + ': ' + (r.ok ? r.text : r.code));
    // One it will never take isn't sent again either.
    if (r.ok || r.code === 'INVALID_ARGS') Pebble.sendAppMessage({ CARD: g.CARD, REVIEWS: g.REVIEWS, GRADE: g.GRADE });
    else if (r.code === cards.TOO_LATE) Pebble.sendAppMessage({ CARD: g.CARD, REVIEWS: g.REVIEWS, GRADE: 'late' });
  }).then(null, function (e) { console.log(g.GRADE + ': ' + (e && e.message || e)); }); // the watch sends it again
});
