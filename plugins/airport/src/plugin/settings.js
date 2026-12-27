// The plugin's settings: which airport, and the wearer's own limits, entered once for every face that shows them.
var configs = require('../../../../core/js/config');
var metar = require('../../../../core/js/metar');

module.exports = configs.config('Airport weather', [
  { title: 'Airport', settings: [
    configs.text('airport', 'Airport', 'ICAO code. Empty is the nearest that reports.', metar.airport, { placeholder: 'Nearest' })] },
  { title: 'Your limits, if you fly', text: 'From your endorsement. A face can show them; leave out any you don\'t have.', settings: configs.limits() }]);
