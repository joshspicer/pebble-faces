// Turns many overlapping polygons, or a grid of heights, into a few smooth outlines: everything is laid on one square grid,
// and the edge of what's over a level is traced from it (marching squares). That joins shapes cut at a map tile's edge and
// drops what's too small to see. Positions are 0 to 1 across the square.

// How much of each cell of an n x n grid the polygons cover, 0 to 1. A polygon is a list of rings; a ring inside another is a
// hole.
function cover(polygons, n) {
  var fine = n * 2, hit = new Uint8Array(fine * fine), out = new Float32Array(n * n);
  polygons.forEach(function (rings) {
    var rows = {};
    rings.forEach(function (ring) {
      ring.forEach(function (a, i) {
        var b = ring[(i + 1) % ring.length], top = Math.min(a[1], b[1]) * fine, bottom = Math.max(a[1], b[1]) * fine;
        for (var y = Math.max(0, Math.ceil(top - 0.5)); y < Math.min(fine, bottom - 0.5); y++) {
          (rows[y] = rows[y] || []).push(a[0] + ((y + 0.5) / fine - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
        }
      });
    });
    Object.keys(rows).forEach(function (y) {
      var xs = rows[y].sort(function (p, q) { return p - q; });
      for (var i = 0; i + 1 < xs.length; i += 2) {
        var from = Math.max(0, Math.ceil(xs[i] * fine - 0.5)), to = Math.min(fine, Math.ceil(xs[i + 1] * fine - 0.5));
        for (; from < to; from++) hit[y * fine + from] = 1;
      }
    });
  });
  for (var i = 0; i < hit.length; i++) if (hit[i]) out[(i / fine >> 1) * n + (i % fine >> 1)] += 0.25;
  return out;
}

// A coarse grid of numbers, `wide` to a row, as an n x n one curving through them (Catmull-Rom): the fine one's cell i is at
// from + i * step of the coarse one's, across and down.
function smooth(grid, wide, n, across, down) {
  function curve(p, t) {
    return p[1] + 0.5 * t * (p[2] - p[0] + t * (2 * p[0] - 5 * p[1] + 4 * p[2] - p[3] + t * (3 * (p[1] - p[2]) + p[3] - p[0])));
  }
  function line(read, m, way) {
    var out = [];
    for (var i = 0; i < n; i++) {
      var x = way.from + i * way.step, k = Math.floor(x);
      out.push(curve([k - 1, k, k + 1, k + 2].map(function (j) { return read(Math.max(0, Math.min(m - 1, j))); }), x - k));
    }
    return out;
  }
  var tall = grid.length / wide, rows = [], out = new Float32Array(n * n);
  for (var y = 0; y < tall; y++) rows.push(line(function (x) { return grid[y * wide + x]; }, wide, across));
  for (var x = 0; x < n; x++) line(function (y) { return rows[y][x]; }, tall, down).forEach(function (v, i) { out[i * n + x] = v; });
  return out;
}

// The outlines of what's over `level` in an n x n grid: closed rings, a hole's the other way round.
function trace(grid, n, level) {
  function value(x, y) { return x < 0 || y < 0 || x >= n || y >= n ? -Infinity : grid[y * n + x]; }
  function edge(ax, ay, bx, by) { // where the level crosses between two cells' middles
    var a = value(ax, ay), b = value(bx, by), t = (level - a) / (b - a);
    function side(p, q) { return p === q ? (p + 0.5) / n : Math.max(p, q) === n ? 1 : 0; } // it closes along the square's
    if (a === -Infinity || b === -Infinity) return [side(ax, bx), side(ay, by)];
    return [(ax + t * (bx - ax) + 0.5) / n, (ay + t * (by - ay) + 0.5) / n];
  }
  var next = {}, points = {}, rings = [];
  for (var y = -1; y < n; y++) {
    for (var x = -1; x < n; x++) {
      var corners = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]];
      var over = corners.map(function (c) { return value(c[0], c[1]) > level; }), ins = [], outs = [];
      for (var i = 0; i < 4; i++) {
        var j = (i + 1) % 4;
        if (over[i] === over[j]) continue;
        // An edge's name is the same from both cells that share it.
        var name = Math.min(corners[i][0], corners[j][0]) + ',' + Math.min(corners[i][1], corners[j][1]) + (i % 2 ? 'v' : 'h');
        points[name] = points[name] || edge(corners[i][0], corners[i][1], corners[j][0], corners[j][1]);
        (over[i] ? outs : ins).push(name);
      }
      // Going round the cell, each way out of the high ground is joined to the way in before it, which parts a saddle's two.
      if (outs.length === 1) next[outs[0]] = ins[0];
      else if (outs.length === 2) outs.forEach(function (o, k) { next[o] = ins[over[0] ? (k + 1) % 2 : k]; });
    }
  }
  Object.keys(next).forEach(function (start) {
    var ring = [], at = start;
    while (next[at]) {
      var then = next[at];
      ring.push(points[at]);
      delete next[at];
      at = then;
    }
    if (ring.length > 2) rings.push(ring);
  });
  return rings;
}

function area(ring) {
  return ring.reduce(function (sum, a, i) {
    var b = ring[(i + 1) % ring.length];
    return sum + (a[0] * b[1] - b[0] * a[1]) / 2;
  }, 0);
}

// A ring without the points that hardly matter: those that make a triangle under `least` with their neighbours (Visvalingam).
function simplify(ring, least) {
  var kept = ring, before;
  do {
    before = kept.length;
    var dropped = false;
    kept = kept.filter(function (p, i, all) {
      if (dropped) { dropped = false; return true; }
      dropped = Math.abs(area([all[(i || all.length) - 1], p, all[(i + 1) % all.length]])) < least;
      return !dropped;
    });
  } while (kept.length < before && kept.length > 3);
  return kept.length > 2 ? kept : [];
}

module.exports = { cover: cover, smooth: smooth, trace: trace, area: area, simplify: simplify };
