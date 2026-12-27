// The review app's phone side: the cards the plugin beside it (src/plugin) has from Anki to the watch, and the watch's grades back to it.
var cards = require('./core/cards');
var phone = require('./core/phone');

var PLUGIN = '8c6b61c0-a5e3-4c59-b888-1704f0060279'; // this app's own, package.json

phone.run({
  name: 'Cards for Anki',
  live: function (changed) { cards.follow([cards.CARD, cards.PROGRESS], PLUGIN, changed); },
  // How many are due, what's wrong if there's no answer, and how many of them the watch can show (a picture it can't).
  data: function (got) {
    return got.progress && got.card ? [got.progress.due, '', got.card.length].join('\t') : got.trouble ? '\t' + got.trouble : undefined;
  },
  large: function (got) { return got.card && cards.encode(got.card, []); }
});

Pebble.addEventListener('appmessage', function (e) {
  if (!e.payload || !e.payload.GRADE) return;
  Pebble.invokeAction({ plugin: PLUGIN, action: cards.GRADE, args: { card: e.payload.CARD, reviews: e.payload.REVIEWS, rating: e.payload.GRADE } })
    .then(function (r) { console.log(e.payload.GRADE + ': ' + (r.ok ? r.text : r.code)); });
});
