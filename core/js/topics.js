// What an event is about, from its title, matched here on the phone; only a scene or a word it picks goes further. Its words say
// first, then its signs, like an emoji or a flight's number (signs.js). Each topic has whole words that settle it, English and Italian, and phrases that would fool them. Anything vague is no topic: a
// wrong picture is worse than none. To add one, list its words; tests/topics.test.js has titles that must and mustn't match.
var signs = require('./signs');

var TOPICS = {
  volo: { words: ['flight', 'flight lesson', 'flying lesson', 'fly', 'checkride', 'solo flight', 'ground school', 'discovery flight', 'pattern work',
    'volo', 'lezione di volo'], not: ['flight club', 'flight 93', 'fly fishing', 'preflight checklist review', 'flight risk'] },
  aereo: { words: ['flight to', 'flight from', 'flight home', 'connecting flight', 'layover', 'volo per', 'volo da'], not: ['flight simulator'] },
  dentista: { words: ['dentist', 'dental', 'teeth cleaning', 'orthodontist', 'hygienist', 'dentista', 'ortodontista', 'igiene dentale'], not: ['dental insurance'] },
  veterinario: { words: ['vet', 'veterinarian', 'vet appointment', 'veterinario'], not: ['vet the', 'vet candidates'] },
  medico: { words: ['doctor', 'doctors', 'dr appointment', 'physical therapy', 'checkup', 'check-up', 'annual physical', 'blood test', 'vaccine', 'flu shot',
    'medico', 'dottore', 'dottoressa', 'visita medica', 'esami del sangue', 'vaccino', 'fisioterapia'], not: ['doctor who', 'doctor strange', 'doctorate'] },
  colazione: { words: ['breakfast', 'brunch', 'colazione'], not: ['breakfast club'] },
  caffe: { words: ['coffee', 'espresso', 'cafe', 'café', 'caffè', 'tea with', 'cappuccino'], not: ['coffee table', 'espresso machine repair'] },
  cena: { words: ['dinner', 'lunch', 'supper', 'restaurant', 'pizza', 'dinner reservation', 'cena', 'pranzo', 'ristorante', 'pizzeria', 'aperitivo'],
    not: ['lunch and learn'] },
  piscina: { words: ['swim', 'swimming', 'swim class', 'pool', 'piscina', 'nuoto'], not: ['pool table', 'car pool', 'carpool', 'pool party', 'swimlane'] },
  palestra: { words: ['gym', 'workout', 'yoga', 'pilates', 'crossfit', 'spin class', 'personal trainer', 'run club', 'bike ride', 'cycling',
    'palestra', 'allenamento', 'corsa', 'bici'], not: ['di corsa'] },
  calcio: { words: ['soccer', 'football', 'football match', 'soccer practice', 'calcio', 'calcetto', 'partita'], not: ['fantasy football', 'calcio e magnesio'] },
  parrucchiere: { words: ['haircut', 'hair cut', 'hairdresser', 'barber', 'salon', 'hair appointment', 'parrucchiere', 'barbiere', 'taglio capelli'],
    not: ['barber of seville'] },
  cinema: { words: ['movie', 'movies', 'movie night', 'cinema', 'film', 'imax'], not: ['film developing', 'film review meeting'] },
  concerto: { words: ['concert', 'gig', 'recital', 'orchestra', 'symphony', 'opera', 'piano lesson', 'guitar lesson', 'band practice', 'concerto', 'lezione di piano',
    'lezione di chitarra'], not: ['gig economy', 'opera browser'] },
  festa: { words: ['party', 'birthday', 'birthday party', 'anniversary', 'wedding', 'festa', 'compleanno', 'anniversario', 'matrimonio'],
    not: ['third party', 'third-party', 'party of', 'work anniversary'] },
  spiaggia: { words: ['beach', 'beach day', 'spiaggia', 'mare'], not: ['beach body'] },
  treno: { words: ['train to', 'train from', 'amtrak', 'train station', 'eurostar', 'shinkansen', 'treno', 'stazione', 'frecciarossa'], not: [] },
  viaggio: { words: ['airport', 'trip', 'trip to', 'road trip', 'vacation', 'holiday', 'hotel', 'check in', 'check out', 'travel',
    'viaggio', 'vacanza', 'vacanze', 'aeroporto', 'partenza', 'gita'], not: ['bank holiday', 'trip report', 'travel policy', 'travel expenses'] },
  spesa: { words: ['groceries', 'grocery', 'grocery shopping', 'supermarket', 'farmers market', 'costco', 'spesa', 'supermercato', 'mercato'],
    not: ['go to market', 'spesa pubblica'] },
  pulizie: { words: ['cleaning', 'clean house', 'laundry', 'vacuum', 'pulizie', 'bucato'], not: ['data cleaning', 'teeth cleaning'] },
  scuola: { words: ['class', 'lecture', 'homework', 'exam', 'school', 'study', 'study group', 'lesson', 'tutoring', 'italian lesson', 'scuola', 'lezione', 'esame',
    'compiti', 'università', 'studio'], not: ['class action', 'case study', 'user study', 'school board', 'first class', 'studio apartment', 'recording studio'] },
  telefonata: { words: ['call', 'phone call', 'call with', 'facetime', 'telefonata', 'chiamata'], not: ['call for papers', 'on call', 'on-call', 'roll call'] },
  riunione: { words: ['meeting', 'standup', 'stand-up', 'stand up', 'sync', '1:1', 'one on one', 'one-on-one', 'retro', 'retrospective', 'planning', 'sprint planning',
    'review', 'design review', 'interview', 'all hands', 'all-hands', 'workshop', 'riunione', 'colloquio'], not: ['stand up comedy', 'stand-up comedy', 'meeting point'] },
  lavoro: { words: ['work', 'shift', 'office', 'office hours', 'deadline', 'focus time', 'lavoro', 'turno', 'ufficio', 'scadenza'], not: ['work out', 'shift dress'] }
};

var LIKE = { aereo: 'viaggio' };                // a topic that's one kind of another, for whoever has nothing for it
var COULD_BE = { aereo: ['volo', 'viaggio'] };   // words a flight's marks settle, unless they're these:
var SURE = /lesson|lezione|checkride|solo|school|pattern|discovery/i;

function plain(s) { return ' ' + String(s || '').toLowerCase().replace(/[’`]/g, "'").replace(/[^a-z0-9àèéìòù':+-]+/g, ' ').trim() + ' '; }
function has(title, phrase) { return title.indexOf(' ' + phrase.toLowerCase() + ' ') >= 0; }

// The topic with the longest phrase in a title, so "road trip" is a trip and "flight lesson" isn't. null for none, or when two have as
// good a claim.
function worded(t) {
  var best = null, length = 0, tied = false;
  Object.keys(TOPICS).forEach(function (name) {
    if (fooled(t, name)) return;
    TOPICS[name].words.forEach(function (w) {
      if (!has(t, w) || w.length < length) return;
      tied = w.length === length && best !== name;
      best = name;
      length = w.length;
    });
  });
  return { topic: tied ? null : best, any: !!best };
}
function fooled(t, name) { return TOPICS[name].not.some(function (n) { return has(t, n); }); }

function topic(title) {
  var s = String(title || ''), t = plain(s), words = worded(t), picture;
  if (signs.flight(s) && (!words.any || (COULD_BE.aereo.indexOf(words.topic) >= 0 && !SURE.test(s)))) return 'aereo';
  if (words.any) return words.topic;
  picture = signs.emoji(s);
  return picture && !fooled(t, picture) ? picture : null;
}

module.exports = { TOPICS: TOPICS, LIKE: LIKE, topic: topic };
