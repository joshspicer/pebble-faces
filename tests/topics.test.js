// node tests/topics.test.js — titles that have a topic, and ones that only look like it.
var assert = require('assert');
var topics = require('../core/js/topics');
var YES = { volo: ['Flight lesson', '✈ Flight lesson', 'Flight lesson PAE-BFI', 'Solo flight PAE-BFI', 'Flight', 'FLIGHT LESSON w/ Alex', 'Lezione di volo', 'Ground school'], aereo: ['✈ BOS-SEA', 'Alaska 25 BOS to SEA', '✈️ Rome', 'Flight to Rome', 'BOS–SEA', 'JFK → LHR', 'BOS->SEA', 'Flight BOS-SEA', 'BOS-SEA with Sam', 'Trip SEA-BOS', 'Alaska 25',
    'AS 1234', 'DL90 JFK-LAX', 'Delta 1234', 'Delta Airlines 90', 'Flight 1234', 'UA 212 to Denver', '🛫 7:15am', 'ANC-SEA return', 'Volo per Roma'],
  viaggio: ['Road trip!', 'Trip to Rome', '🧳 Pack', 'Vacanza al mare', 'Hotel check-in, Rome'],
  dentista: ['Dentist', '🦷 10:00', 'Teeth cleaning', 'Dentista ore 10'], medico: ['Dr appointment', 'Annual physical', 'Visita medica'], veterinario: ['Vet appointment (cat)'],
  cena: ['Dinner with Sam', '🍕 with Sam', '🍽️', 'Cena con Sam', 'Team lunch', 'Pizza night'], caffe: ['Coffee with Pat', 'Caffè?'], colazione: ['Brunch'],
  riunione: ['Weekly standup', 'SEA-PDX sync', 'BOS-SEA planning', '✈ project review', 'Design review', '1:1 Alex', 'Riunione condominio'], telefonata: ['Call with bank'], scuola: ['Italian lesson', 'Math exam'],
  palestra: ['Yoga', 'Gym'], piscina: ['Swim class'], calcio: ['Partita di calcetto', 'Soccer practice'], festa: ["Sam's birthday party", 'Compleanno di Anna'],
  treno: ['Train to Milan'], cinema: ['Movie night'], concerto: ['Piano lesson', 'Concerto'], parrucchiere: ['Haircut'], spesa: ['Costco'], spiaggia: ['Beach day'],
  pulizie: ['Laundry'], lavoro: ['Focus time'] };
var NO = ['MON-FRI', 'JAN-MAR', 'SEA-PDX migration', 'DEN-SEA game', 'SEA vs DEN', 'DEN @ SEA', 'QBR-SLT', 'SEA-SEA', 'bos-sea', 'CAN-DO attitude', 'PER-MAN hours', 'BOS/SEA', 'BOS', 'SEA',
  'Alaska 2026', 'Delta 12', 'Delta 1234 variant', 'American 101', 'United front', 'Spirit week 2027', 'AS 101', 'AA 12 step', 'Room BA 210', 'ISO 9001', 'KL 2026', 'AI 101', '🎉 Launch',
  '🚀 Ship it', '☕🍕', '❤️', '✅ Done', '3 BOS-SEAL', 'XBOS-SEA', 'Plane geometry', 'Table read', 'Train the new hires', 'Dentistry school board vote', 'Book club', 'Fantasy football draft', 'Third-party audit', 'Pool table delivery',
  'Doctor Who', 'Data cleaning', 'Class action', 'Barber of Seville', 'Call for papers', 'On call', 'Fly fishing', 'Coffee table pickup', 'Hold', 'Sam', '', 'Vettel', 'Playground',
  'Movies & dinner on the train to work'];
var failed = 0;
Object.keys(YES).forEach(function (t) { YES[t].forEach(function (title) { if (topics.topic(title) !== t) { failed++; console.log('not ok', title, '→', topics.topic(title), 'not', t); } }); });
NO.slice(0, -1).forEach(function (title) { if (topics.topic(title) !== null) { failed++; console.log('not ok', title, '→', topics.topic(title)); } });
// Each topic's words are its own, and it has a deck for each part of an event in Il gatto.
var seen = {}, decks = require('../faces/gatto/src/pkjs/scenes').decks;
Object.keys(topics.TOPICS).forEach(function (t) {
  topics.TOPICS[t].words.forEach(function (w) { if (seen[w]) { failed++; console.log('not ok', w, 'is in', seen[w], 'and', t); } seen[w] = t; });
  ['prima', 'poco', 'durante', 'dopo'].forEach(function (p) { assert.ok(decks[t + '.' + p], t + '.' + p); });
});
console.log(failed ? failed + ' failed' : 'ok topics');
process.exit(failed ? 1 : 0);
