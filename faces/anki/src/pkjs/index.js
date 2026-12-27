// The phone side: flashcards from whichever plugin serves them (core/js/cards.js), and the calendar.
var cards = require('./core/cards');
var config = require('./core/config');
var phone = require('./core/phone');
var pictures = require('./pictures');
var study = require('./study');

function style(id, name, sub) { return [id, name, sub, { picture: pictures[id] }]; }

phone.run({
  name: 'Card Stack',
  sections: [
    config.style([
      style('pile', 'The stack', 'The time stands on your pile of cards'),
      style('card', 'One card', 'The next question, all day'),
      style('sixty', 'Sixty', 'A tick for each card, going out as you study'),
      style('heatmap', 'Heatmap', 'Three months of study, a square a day')]),
    config.essentials([['First line', 'date'], ['Second line', 'event', { sub: 'Sixty has room for the first only' }]], { when: ['style', ['pile', 'sixty', 'heatmap']] })],
  needs: { events: true },
  live: function (changed) { cards.follow([cards.DECK, cards.CARD, cards.PROGRESS], null, changed); },
  notice: function (got) { return got.trouble ? study.help(got.trouble) : null; },
  data: study.data,
  large: function (got, settings, events) {
    var next = events.filter(function (e) { return e[0] > Date.now() / 1000; })[0];
    return got.card && got.deck && cards.encode(study.order(got.card, next && next[1]), got.deck.map(function (d) { return d.name; }));
  }
});
