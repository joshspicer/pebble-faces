// The time elsewhere: the places there are to pick, and how far each is from UTC now and after its next change, by the phone's own time zones.
var PLACES = [
  ['HNL', 'Honolulu', 'Pacific/Honolulu'], ['ANC', 'Anchorage', 'America/Anchorage'], ['LAX', 'Los Angeles, Seattle', 'America/Los_Angeles'],
  ['PHX', 'Phoenix', 'America/Phoenix'], ['DEN', 'Denver', 'America/Denver'], ['CHI', 'Chicago', 'America/Chicago'], ['NYC', 'New York', 'America/New_York'],
  ['HAL', 'Halifax', 'America/Halifax'], ['SAO', 'S\u00e3o Paulo', 'America/Sao_Paulo'], ['LIS', 'Lisbon', 'Europe/Lisbon'], ['LON', 'London, Dublin', 'Europe/London'],
  ['ROM', 'Rome, Paris, Berlin', 'Europe/Rome'], ['ATH', 'Athens, Helsinki', 'Europe/Athens'], ['CAI', 'Cairo', 'Africa/Cairo'], ['JNB', 'Johannesburg', 'Africa/Johannesburg'],
  ['IST', 'Istanbul', 'Europe/Istanbul'], ['NBO', 'Nairobi', 'Africa/Nairobi'], ['DXB', 'Dubai', 'Asia/Dubai'], ['KHI', 'Karachi', 'Asia/Karachi'],
  ['DEL', 'India', 'Asia/Kolkata'], ['KTM', 'Kathmandu', 'Asia/Kathmandu'], ['DAC', 'Dhaka', 'Asia/Dhaka'], ['BKK', 'Bangkok, Jakarta', 'Asia/Bangkok'], ['HKG', 'China, Singapore', 'Asia/Shanghai'],
  ['TYO', 'Tokyo, Seoul', 'Asia/Tokyo'], ['ADL', 'Adelaide', 'Australia/Adelaide'], ['SYD', 'Sydney', 'Australia/Sydney'], ['AKL', 'Auckland', 'Pacific/Auckland']];
var WEEK = 7 * 86400, AHEAD = 30; // weeks: one that changes does so at least twice a year

// Minutes from UTC at a time (seconds); null if the phone can't say.
function offset(zone, at) {
  try {
    var p = {}, minute = Math.floor(at / 60) * 60;
    new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
      .formatToParts(new Date(minute * 1000)).forEach(function (x) { p[x.type] = Number(x.value); });
    var minutes = (Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute) / 1000 - minute) / 60;
    return isFinite(minutes) ? minutes : null;
  } catch (e) { return null; }
}

// As clock.js has a zone: "540", or "0>1806195600>60" with its next change. '' if the phone can't say.
function format(zone, now) {
  var is = offset(zone, now), from = now, to, mid;
  if (is === null) return '';
  for (var i = 1; i <= AHEAD && offset(zone, now + i * WEEK) === is; i++) from = now + i * WEEK;
  if (i > AHEAD) return String(is);
  to = from + WEEK;
  while (to - from > 60) {
    mid = Math.floor((from + to) / 120) * 60;
    if (offset(zone, mid) === is) from = mid; else to = mid;
  }
  to = Math.floor(to / 60) * 60;
  return [is, to, offset(zone, to)].join('>');
}

module.exports = { PLACES: PLACES, offset: offset, format: format };
