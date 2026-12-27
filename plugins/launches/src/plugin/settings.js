// The plugin's settings: which launches.
var configs = require('../../../../core/js/config');

module.exports = configs.config('Launches', [
  { title: 'Which', settings: [configs.text('mission', 'Mission', 'A name, such as Artemis. Empty is every launch.',
    function (v) { return v.trim().substring(0, 40); }, { words: true, placeholder: 'All' })] }]);
