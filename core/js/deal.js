// Dealing at random: every one of a deck has its turn before any comes round again, and never the same twice running.
var HOUR = 3600;
var EARLY = 30; // seconds the watch's clock may be ahead of the phone's as it asks on the hour

function shuffled(list, random) {
  var out = list.slice();
  for (var i = out.length - 1; i > 0; i--) {
    var j = Math.floor(random() * (i + 1)), x = out[i];
    out[i] = out[j];
    out[j] = x;
  }
  return out;
}

// A deck is { left, last } of `all`, which may have changed: shuffled again once it's out.
function refill(deck, all, random) {
  deck.left = deck.left.filter(function (c) { return all.indexOf(c) >= 0; });
  if (deck.left.length) return;
  deck.left = shuffled(all, random);
  if (deck.left.length > 1 && deck.left[0] === deck.last) deck.left.push(deck.left.shift());
}

// Whose turn it is in each of the `hours` from `now` (unix s), for a face that changes by itself on the hour. `state` is {} at first, and
// keeps what's been dealt, so asking again changes nothing; one that's no longer among `all` gives its hour to another. → [{ at, one }]
function hourly(state, all, now, hours, random) {
  var from = Math.floor(now / HOUR) * HOUR, had = state.dealt || {}, out = [];
  state.left = state.left || [];
  state.dealt = {};
  for (var at = from; all.length && at < from + hours * HOUR; at += HOUR) {
    var one = had[at], again = out.length && one === out[out.length - 1].one && all.length > 1; // promised when there was no other
    if (again || all.indexOf(one) < 0) {
      refill(state, all, random || Math.random);
      var beside = [out.length && out[out.length - 1].one, had[at + HOUR]];
      one = state.left.filter(function (c) { return beside.indexOf(c) < 0; })[0] || state.left[0];
      state.left.splice(state.left.indexOf(one), 1);
      state.last = one;
    }
    state.dealt[at] = one;
    out.push({ at: at, one: one });
  }
  return out;
}

module.exports = { EARLY: EARLY, shuffled: shuffled, refill: refill, hourly: hourly };
