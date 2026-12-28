// What small things on a chart go by (chart.js): the ferries' routes, joined up again across the map's tiles, and places on the water with
// room round them. Positions are 0 to 1 across the chart; lengths are px on one that's `side` wide.
var MEET = 2;                 // px between ends that are one
var SHORT = 26, ROUTES = 6;   // the shortest route worth a boat, and the most
var POINTS = 9;               // the most of each
var ROOM = 4, APART = 30, PLACES = 40; // cells of water round a place, px between two, and the most

function gap(a, b, side) { return Math.hypot(a[0] - b[0], a[1] - b[1]) * side; }
function length(path, side) { return path.reduce(function (sum, p, i) { return i ? sum + gap(p, path[i - 1], side) : 0; }, 0); }
function on(p) { return p[0] >= 0 && p[0] <= 1 && p[1] >= 0 && p[1] <= 1; }

// The stretches of a path that are on the chart.
function within(path) {
  var out = [], open = null;
  path.forEach(function (p) {
    if (!on(p)) { open = null; return; }
    if (!open) out.push(open = []);
    open.push(p);
  });
  return out;
}

// Paths that end where another does, as one. Where three meet, the first two there are joined.
function join(paths, side) {
  var left = paths.map(function (p) { return p.slice(); }), out = [];
  while (left.length) {
    var one = left.shift(), found = true;
    while (found) {
      found = false;
      for (var i = 0; i < left.length && !found; i++) {
        var b = left[i], ends = [[one[one.length - 1], b[0]], [one[one.length - 1], b[b.length - 1]], [one[0], b[b.length - 1]], [one[0], b[0]]];
        var k = ends.map(function (e) { return gap(e[0], e[1], side) < MEET; }).indexOf(true);
        if (k < 0) continue;
        found = true;
        left.splice(i, 1);
        if (k % 2) b.reverse();
        one = k < 2 ? one.concat(b.slice(1)) : b.concat(one.slice(1));
      }
    }
    out.push(one);
  }
  return out;
}

// Without the points nearest the line between those either side, until there are at most POINTS and none matters less than a px.
function plain(path, side) {
  var out = path.slice();
  function matters(i) {
    var a = out[i - 1], p = out[i], b = out[i + 1], long = gap(a, b, side);
    return long ? Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) * side * side / long : gap(a, p, side);
  }
  for (;;) {
    var least = 0;
    for (var i = 1; i < out.length - 1; i++) if (!least || matters(i) < matters(least)) least = i;
    if (!least || (out.length <= POINTS && matters(least) >= 1)) return out;
    out.splice(least, 1);
  }
}

// The longest routes among the ferry lines, and of two that share both ends only one.
function routes(lines, side) {
  var out = [];
  join([].concat.apply([], lines.map(within)).filter(function (p) { return p.length > 1; }), side).filter(function (p) { return length(p, side) >= SHORT; })
    .sort(function (a, b) { return length(b, side) - length(a, side); }).forEach(function (p) {
      function same(q) {
        var a = p[0], b = p[p.length - 1], c = q[0], d = q[q.length - 1], near = SHORT / 2;
        return (gap(a, c, side) < near && gap(b, d, side) < near) || (gap(a, d, side) < near && gap(b, c, side) < near);
      }
      if (out.length < ROUTES && !out.some(same)) out.push(p);
    });
  return out.map(function (p) { return plain(p, side); });
}

// Places on the water, of an n x n grid of how much of each cell is water: spread about, the same ones each time.
function places(water, n, side) {
  var out = [];
  function clear(x, y) {
    for (var dy = -ROOM; dy <= ROOM; dy++) for (var dx = -ROOM; dx <= ROOM; dx++) if (!(water[(y + dy) * n + x + dx] >= 1)) return false;
    return true;
  }
  var cells = n * n, step = 7919; // a prime, so it comes to every cell once
  for (var i = 0, c = 0; i < cells && out.length < PLACES; i++, c = (c + step) % cells) {
    var x = c % n, y = Math.floor(c / n), p = [(x + 0.5) / n, (y + 0.5) / n];
    if (x < ROOM || y < ROOM || x >= n - ROOM || y >= n - ROOM || !clear(x, y)) continue;
    if (out.every(function (q) { return gap(p, q, side) >= APART; })) out.push(p);
  }
  return out;
}

module.exports = { routes: routes, places: places, length: length };
