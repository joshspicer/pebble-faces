// FSRS-6, the scheduler Anki uses, from its published formulas (github.com/open-spaced-repetition/fsrs4anki/wiki/The-Algorithm). A
// card's memory is { s, d }: its stability, the days until there's a 90% chance it's remembered, and its difficulty, 1 to 10. A grade is
// 1 (again) to 4 (easy).
var DEFAULTS = [0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796, 1.4835, 0.0614, 0.2629, 1.6483, 0.6014,
  1.8729, 0.5425, 0.0912, 0.0658, 0.1542];
var LEAST = 0.001, MOST = 36500; // days of stability

function within(x, low, high) { return Math.min(high, Math.max(low, x)); }

// Parameters as a deck has them: 21, those of FSRS-5 (19) or 4.5 (17), or none.
function filled(w) {
  if (!w || [17, 19, 21].indexOf(w.length) < 0) return DEFAULTS;
  if (w.length === 21) return w;
  w = w.slice();
  if (w.length === 17) {
    w[4] += 2 * w[5];
    w[5] = Math.log(3 * w[5] + 1) / 3;
    w[6] += 0.5;
    w.push(0, 0);
  }
  return w.concat(0, 0.5);
}

function model(parameters) {
  var w = filled(parameters), decay = -w[20], factor = Math.pow(0.9, 1 / decay) - 1;
  function first(grade) { return w[4] - Math.exp(w[5] * (grade - 1)) + 1; }
  // The chance it's remembered after some days.
  function recall(s, days) { return Math.pow(1 + factor * days / s, decay); }
  function harder(d, grade) {
    var moved = d - w[6] * (grade - 3) * (10 - d) / 9;
    return within(w[7] * first(4) + (1 - w[7]) * moved, 1, 10);
  }
  function stabler(m, grade, days) {
    var r, s = m.s, up;
    if (!days) { // again the same day
      up = Math.exp(w[17] * (grade - 3 + w[18])) * Math.pow(s, -w[19]);
      return s * (grade > 1 ? Math.max(1, up) : up);
    }
    r = recall(s, days);
    if (grade === 1) {
      return Math.min(w[11] * Math.pow(m.d, -w[12]) * (Math.pow(s + 1, w[13]) - 1) * Math.exp(w[14] * (1 - r)), s / Math.exp(w[17] * w[18]));
    }
    return s * (1 + Math.exp(w[8]) * (11 - m.d) * Math.pow(s, -w[9]) * (Math.exp(w[10] * (1 - r)) - 1) *
      (grade === 2 ? w[15] : 1) * (grade === 4 ? w[16] : 1));
  }
  // The memory after a grade, `days` since the last one; m is null for a card never seen.
  function next(m, grade, days) {
    if (!m) return { s: within(w[grade - 1], LEAST, MOST), d: within(first(grade), 1, 10) };
    return { s: within(stabler(m, grade, days), LEAST, MOST), d: harder(m.d, grade) };
  }
  // Days until the chance has fallen to `retention`.
  function days(s, retention) { return s / factor * (Math.pow(retention, 1 / decay) - 1); }
  // The memory a card scheduled by Anki's older SM-2 has, from its interval and ease (2.5 as it starts).
  function converted(interval, ease, retention) {
    var s = Math.max(interval, LEAST) * factor / (Math.pow(retention, 1 / decay) - 1);
    var d = 11 - (ease - 1) / (Math.exp(w[8]) * Math.pow(s, -w[9]) * (Math.exp((1 - retention) * w[10]) - 1));
    return { s: within(s, LEAST, MOST), d: within(d, 1, 10) };
  }
  return { next: next, days: days, converted: converted, short: w[17] > 0 && w[18] > 0 };
}

module.exports = { model: model };
