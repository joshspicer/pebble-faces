// When a card comes next, as Anki with FSRS has it: the steps of a card being learned, then days. (Anki also moves an interval by a few
// percent at random, so cards learned together part ways; this doesn't.)
var fsrs = require('./fsrs');

var NEW = 0, LEARNING = 1, REVIEW = 2, RELEARNING = 3; // a card's type, as in Anki
var DAY = 24 * 3600, NEW_DAY = 4;                      // seconds; o'clock, as Anki comes set
var GRADES = { again: 1, hard: 2, good: 3, easy: 4 };

// The number of the day a time is in, by the phone's clock; a day begins at four.
function day(secs) {
  var d = new Date((secs - NEW_DAY * 3600) * 1000);
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY / 1000);
}

// How a deck comes set in Anki.
var PRESET = { learn: [1, 10], relearn: [10], fresh: 20, reviews: 200, longest: 36500, retention: 0.9, older: 0.9, weights: null, leech: 8, suspend: false,
  buryNew: false, buryReviews: false };

function whole(secs) { return secs > DAY ? Math.round(secs / DAY) * DAY : Math.floor(secs); }

// The seconds a card waits in its steps (minutes) after a grade and how many are then left, or null when it has done them.
function step(steps, left, grade) {
  var n = steps.length, at = Math.max(0, Math.min(n - 1, n - left)), first;
  if (!n) return null;
  if (grade === 1) return { secs: Math.floor(steps[0] * 60), left: n };
  if (grade === 2) {
    first = steps[0] * 60;
    return { secs: at ? Math.floor(steps[at] * 60) : whole(n > 1 ? (first + steps[1] * 60) / 2 : Math.min(first * 1.5, first + DAY)), left: left || n };
  }
  return grade === 3 && at + 1 < n ? { secs: Math.floor(steps[at + 1] * 60), left: n - at - 1 } : null;
}

// How far Anki may move an interval of some days, to part cards learned together.
function spread(days) {
  return days < 2.5 ? 0 : 1 + 0.15 * (Math.min(days, 7) - 2.5) + 0.1 * Math.max(0, Math.min(days, 20) - 7) + 0.05 * Math.max(0, days - 20);
}
// A card's intervals for hard, good and easy, each longer than the one before. One only a little shorter than the last stays as long.
function intervals(model, memories, retention, last, longest) {
  var least = 1;
  return memories.map(function (m) {
    var exact = model.days(m.s, retention), days = Math.max(least, Math.round(exact));
    if (last > days && last <= Math.round(exact + spread(exact))) days = last;
    least = days + 1;
    return Math.min(longest, days);
  });
}

// The card after a grade given at `now` (seconds). A card is { type, due, left, s, d, last, reps, lapses, ivl, off }: due is a day for
// one in review, else a time; last is when it was graded last; s and d are its memory (fsrs.js), 0 before there's any.
function grade(card, rating, now, preset) {
  var g = GRADES[rating], model = fsrs.model(preset.weights), today = day(now), since = card.last ? Math.max(0, today - day(card.last)) : 0;
  var had = card.s ? { s: card.s, d: card.d } : null, after = {}, m = model.next(had, g, since), wait, i;
  for (i in card) after[i] = card[i];
  after.s = Math.round(m.s * 1e4) / 1e4; // as Anki keeps them
  after.d = Math.round(m.d * 1e3) / 1e3;
  after.last = now;
  after.reps = card.reps + 1;
  function learn(type) {
    after.type = type;
    after.left = wait.left;
    after.due = now + wait.secs;
    return after;
  }
  function review(days) {
    after.type = REVIEW;
    after.left = 0;
    after.ivl = days;
    after.due = today + days;
    return after;
  }
  function ivl(memory) { return Math.min(preset.longest, Math.max(1, Math.round(model.days(memory.s, preset.retention)))); }
  // With no steps set, one that's to come back within half a day does.
  function soon(steps) {
    var days = model.days(m.s, preset.retention);
    return !steps.length && model.short && days < 0.5 ? { secs: Math.floor(days * DAY), left: 0 } : null;
  }
  if (card.type === REVIEW) {
    if (g > 1) return review(intervals(model, [2, 3, 4].map(function (x) { return model.next(had, x, since); }), preset.retention, card.ivl, preset.longest)[g - 2]);
    after.lapses = card.lapses + 1;
    after.off = preset.suspend && preset.leech > 0 && after.lapses >= preset.leech && !((after.lapses - preset.leech) % Math.ceil(preset.leech / 2)) ? 1 : card.off;
    after.ivl = ivl(m);
    wait = step(preset.relearn, preset.relearn.length, 1) || soon(preset.relearn);
    return wait ? learn(RELEARNING) : review(after.ivl);
  }
  var again = card.type === RELEARNING, steps = again ? preset.relearn : preset.learn;
  wait = step(steps, card.type === NEW ? steps.length : card.left, g) || (g < 4 && soon(steps));
  if (wait) return learn(again ? RELEARNING : LEARNING);
  if (g === 4) return review(Math.min(preset.longest, Math.max(ivl(m), 1 + ivl(model.next(had, 3, since)))));
  return review(ivl(m));
}

module.exports = { grade: grade, day: day, PRESET: PRESET, GRADES: GRADES, NEW: NEW, LEARNING: LEARNING, REVIEW: REVIEW, RELEARNING: RELEARNING };
