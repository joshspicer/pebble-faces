// The kind of each event, by its topic (core/js/topics.js), which gives Next stop's line and Calipers' jaw their colours. Only a
// number goes to the watch with it.
var topics = require('./core/topics');

// By number, as src/c/kinds.c has their colours; 0 is anything else.
var KINDS = {
  1: ['volo', 'aereo', 'viaggio', 'treno'],
  2: ['cena', 'colazione', 'caffe', 'spesa'],
  3: ['dentista', 'medico', 'veterinario'],
  4: ['cinema', 'concerto', 'festa', 'parrucchiere'],
  5: ['palestra', 'calcio', 'piscina', 'spiaggia'],
  6: ['riunione', 'lavoro', 'scuola', 'telefonata']
};
var MOST = 12; // events

function kind(title) {
  var topic = topics.topic(title);
  return Number(Object.keys(KINDS).filter(function (n) { return KINDS[n].indexOf(topic) >= 0; })[0] || 0);
}

// DATA: "kinds", then a tab, the start and the kind of each of the next events that has one: "1798300800:2". `events` are
// calendar.js's, [start, title, end].
function data(events, now) {
  return ['kinds'].concat(events.filter(function (e) { return e[0] > now && kind(e[1]); }).slice(0, MOST)
    .map(function (e) { return e[0] + ':' + kind(e[1]); })).join('\t');
}

module.exports = { KINDS: KINDS, kind: kind, data: data };
