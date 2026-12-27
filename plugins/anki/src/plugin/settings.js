// The plugin's settings: where the cards are, and which decks.
var anki = require('./anki'), configs = require('../../../../core/js/config'), grades = require('./grades'), store = require('./store');

var DECKS = 'decks'; // localStorage: the names Anki had to choose from, last time
var ADDON = 'github.com/joshspicer/pebble-faces/tree/main/plugins/anki/addon';

// "mac.local", "192.168.1.20:8765": a computer on the same network, or on the wearer's own private one.
function address(v) {
  var m = /^\s*(?:http:\/\/)?([a-z0-9][a-z0-9.-]*)(?::(\d{2,5}))?\/?\s*$/i.exec(v);
  return m ? m[1].toLowerCase() + (m[2] ? ':' + m[2] : '') : '';
}

function many(n, what) { return n + ' ' + what + (n === 1 ? '' : 's'); }
function tops(names) { return names.map(function (n) { return n.split('::')[0]; }).filter(function (n, i, all) { return all.indexOf(n) === i; }).sort(); }

// How it is with AnkiWeb, and with what was studied before Anki was connected.
function state() {
  var s = anki.synced(), b = grades.brought() || { left: 0 }, out = [];
  if (s.problem) out.push(s.problem + '.');
  else if (s.at) out.push('Last synced with AnkiWeb at ' + new Date(s.at * 1000).toTimeString().substring(0, 5) + '.');
  if (b.why === 'helper') out.push(many(b.left, 'review') + ' from when you studied on this phone ' + (b.left === 1 ? 'is' : 'are') + ' waiting for the second add-on (step 4). Then save again.');
  if (b.why === 'gone') out.push(many(b.left, 'review') + ' from this phone ' + (b.left === 1 ? 'is' : 'are') + ' of cards Anki doesn\'t have. Import the same file there, then save again.');
  return out.length ? out.join(' ') + '\n\n' : '';
}

function decks(id, when, names) {
  return names.length > 1 ? [{ title: 'Decks', when: when, text: 'All of them, unless you tick some.', settings: [configs.many(id, '', names)] }] : [];
}

module.exports = function (hasKey) {
  var deck = store.deck(), file = ['from', ['file']], there = ['from', ['anki']], names = deck ? tops(deck.decks.map(function (d) { return d.name; })) : [];
  var theirs = configs.parse(localStorage.getItem(DECKS)) || [];
  return configs.config('Cards for Anki', [
    { title: 'Your cards', settings: [configs.choice('from', '', [['file', 'A deck on this phone', 'Import it once, and study without a computer'],
      ['anki', 'Anki on your computer', 'In step with Anki, and with your other devices through AnkiWeb']])] },
    { title: 'Deck', when: file, text: 'In Anki, choose File, Export. Tick "Include scheduling information" to go on from where you are, and "Include deck presets" to keep ' +
      'your limits and steps. Leave out media. Get the .apkg file to this phone, and add it here. The newer file wins, except for cards you\'ve graded since.\n\n' +
      'This phone schedules with FSRS, Anki\'s newer method, whichever your decks use.', settings: [
      configs.button('file', 'Add a deck', deck ? many(deck.count, 'card') + ' in ' + names.join(', ') : 'An .apkg file', { pick: true })]
      .concat(deck ? [configs.button('remove', 'Remove the cards', 'What you\'ve studied is kept for Anki', { sure: 'Remove ' + many(deck.count, 'card') + '? Press again' })] : []) },
    { title: 'Your computer', when: there, text: state() + 'Anki has to be open, and in reach of your phone. Grades you give elsewhere are kept until then.\n\n' +
      '1. In Anki, choose Tools, Add-ons, Get Add-ons, and enter 2055492159 (AnkiConnect).\n2. Select it, choose Config, ' +
      'and set webBindAddress to "0.0.0.0" and apiKey to a password you make up, in quotes. It keeps others on your network out.\n' +
      '3. Restart Anki, and enter your computer\'s address and that password here.\n' +
      '4. So grades given away from home count from when you gave them, and Undo works on one Anki already has, add the small add-on at ' + ADDON + '.\n' +
      '5. To have the same on your other devices, press Sync in Anki once and sign in.', settings: [
      configs.text('address', 'Address', 'Its name or number on your network', address, { plain: true, placeholder: 'my-mac.local' }),
      configs.text('key', 'Password', 'The apiKey from step 2', function (v) { return v.trim(); }, { plain: true, secret: true, placeholder: hasKey ? 'Saved' : '' })] }].concat(decks('picked', file, names), decks('chosen', there, theirs)));
};
module.exports.address = address;
module.exports.DECKS = DECKS;
