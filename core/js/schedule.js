// Schedules: "unix\ttext\n" lines the watch reads by time (core/c/data.c).

// A schedule as the watch stores it: "unix\ttext\n" lines, whole entries only, under 256 bytes
// (PERSIST_STRING_MAX_LENGTH, with room for the terminator). Later entries are dropped first: the phone
// sends a fresh schedule long before they'd show.
function encode(schedule) {
  var out = '';
  for (var i = 0; i < schedule.length; i++) {
    var line = Math.max(0, Math.floor(schedule[i][0])) + '\t' + schedule[i][1] + '\n';
    if (utf8Length(out + line) > 255) break;
    out += line;
  }
  return out;
}

function utf8Length(s) { return unescape(encodeURIComponent(s)).length; }

module.exports = { encode: encode, utf8Length: utf8Length };
