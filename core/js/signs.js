// What a title says without words: a clear emoji, or a passenger flight's own marks, "BOS-SEA" or "Alaska 25". A flight's marks count
// only if the rest of the title could be a flight's, as three capitals are often something else.
var iata = require('./iata');

var EMOJI = { aereo: '✈🛫🛬', viaggio: '🧳', dentista: '🦷', medico: '🩺', caffe: '☕', cena: '🍽🍕🍝', piscina: '🏊', palestra: '🏋🧘🚴', calcio: '⚽', parrucchiere: '💇💈',
  cinema: '🎬🍿', concerto: '🎸🎹🎻', festa: '🎂', spiaggia: '🏖', treno: '🚆🚄🚂🚅', spesa: '🛒', pulizie: '🧹🧺', telefonata: '📞' };
var PICTURE = /[\u2600-\u27bf\u2b00-\u2bff\ufe0f\u200d]|[\ud83c-\ud83e][\udc00-\udfff]/g;

var PAIR = /(^|[^A-Za-z0-9])([A-Z]{3})(?: ?(?:->|[-–—→>✈]) ?| (?:to|TO|a) )([A-Z]{3})(?![A-Za-z0-9])/;
// Names that could only be an airline before a number, and ones that are words too, which want a longer number.
var AIRLINE = /\b(?:(?:alaska|jetblue|hawaiian|lufthansa|british airways|air france|air canada|westjet|klm|iberia|ryanair|easyjet|ita airways|aer lingus|emirates|qantas|(?:delta|united|american|southwest|frontier|spirit) (?:air ?lines|air|flight)|flight)(?: air ?lines)?(?: flight)? ?#?(\d{2,4})|(?:delta|united|american|southwest|frontier|spirit) #?(\d{3,4}))\b/i;
var CARRIER = /(^|[^A-Za-z0-9])(?:AS|AA|DL|UA|WN|B6|HA|F9|NK|WS|BA|LH|AF|KL|AZ|FR|U2|IB|TP|LX|OS|SK|EI|VS|EK|QR|TK|SQ|CX|JL|NH|KE|QF|NZ) ?(\d{2,4})(?![A-Za-z0-9])/;
var NOT_A_FLIGHT = /^(19|20)\d\d$|^101$/; // a year; a course
var MORE = /\b(to|from|with|w\/|via|per|da|con)( .*|$)/i; // where, or who with
var FITS = /^(flight|flights|fly|flying|volo|depart|departs|departing|departure|arrive|arrives|arriving|arrival|land|lands|leave|leaves|nonstop|return|trip|travel|gate|seat|terminal|airlines?|home|the|my|our|red|eye|[a-f]?\d{1,3}[a-f]?|\d{1,2}(am|pm)|alaska|jetblue|hawaiian|lufthansa|delta|united|american|southwest)$/i;

function fits(rest) {
  return rest.replace(PICTURE, ' ').replace(MORE, ' ').split(/[^A-Za-z0-9]+/).filter(Boolean).every(function (w) { return FITS.test(w); });
}

function flight(title) {
  var pair = PAIR.exec(title), rest = title, found = false;
  if (pair && pair[2] !== pair[3] && iata.has(pair[2]) && iata.has(pair[3])) {
    found = true;
    rest = rest.replace(pair[0], ' ');
  }
  [AIRLINE, CARRIER].forEach(function (r) {
    var m = r.exec(rest), n = m && (r === CARRIER ? m[2] : m[1] || m[2]);
    if (!m || (!found && NOT_A_FLIGHT.test(n))) return;
    found = true;
    rest = rest.replace(m[0], ' ');
  });
  return found && fits(rest);
}

// The one topic its emoji are of; null for none, or for more than one.
function emoji(title) {
  var all = title.match(/[\ud800-\udbff][\udc00-\udfff]|[^\ud800-\udfff]/g) || [];
  var found = Object.keys(EMOJI).filter(function (t) { return all.some(function (c) { return c > '\u00ff' && EMOJI[t].indexOf(c) >= 0; }); });
  return found.length === 1 ? found[0] : null;
}

module.exports = { flight: flight, emoji: emoji, PICTURE: PICTURE, EMOJI: EMOJI };
