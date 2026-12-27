// The plugin's settings: where Anki is, and which decks.
var configs = require('../../../../core/js/config');

var DECKS = 'decks'; // localStorage: the names there were to choose from, last time

// "mac.local", "192.168.1.20:8765": a computer on the same network.
function address(v) {
  var m = /^\s*(?:http:\/\/)?([a-z0-9][a-z0-9.-]*)(?::(\d{2,5}))?\/?\s*$/i.exec(v);
  return m ? m[1].toLowerCase() + (m[2] ? ':' + m[2] : '') : '';
}

module.exports = function () {
  var names = configs.parse(localStorage.getItem(DECKS)) || [];
  return configs.config('Cards for Anki', [
    { title: 'Your computer', text: 'Your cards come from Anki on your computer, while it\'s open and on the same Wi-Fi as your phone. Grades you give ' +
      'elsewhere are kept until then.\n\n1. In Anki, choose Tools, Add-ons, Get Add-ons, and enter 2055492159 (AnkiConnect).\n2. Select it, choose Config, ' +
      'and set webBindAddress to "0.0.0.0" and apiKey to a password you make up, in quotes. It keeps others on your network out.\n' +
      '3. Restart Anki, and enter your computer\'s address and that password here.', settings: [
      configs.text('address', 'Address', 'Its name or number on your network', address, { plain: true, placeholder: 'my-mac.local' }),
      configs.text('key', 'Password', 'The apiKey from step 2', function (v) { return v.trim(); }, { plain: true, secret: true })] },
    { title: 'Decks', text: names.length ? 'All of them, unless you tick some.' : 'They\'re listed here once Anki has answered.',
      settings: names.length ? [configs.many('chosen', '', names)] : [] }]);
};
module.exports.address = address;
module.exports.DECKS = DECKS;
