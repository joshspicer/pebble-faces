// A small aeronautical chart of the land round a position, as outlines the watch can draw (core/c/chart.c has the layout):
//   water: OpenStreetMap's, in OpenMapTiles' vector tiles from OpenFreeMap (openfreemap.org; ODbL)
//   high ground: Terrain Tiles on AWS (registry.opendata.aws/terrain-tiles; credits in DATA.md)
//   ferry routes: OpenStreetMap's, in the same tiles
//   airports: aviationweather.gov/data/api
//   airspace: the FAA's Class_Airspace (adds-faa.opendata.arcgis.com), the United States only
// Each layer is left out if its source doesn't answer, but there's no chart without the water's answer.
var outline = require('./outline');
var paths = require('./paths');
var png = require('./png');
var tiles = require('./tiles');

var NM = 1 / 60;           // of latitude, in degrees
var HALF = 210;            // px from the chart's middle to its side
var SCREEN = 130;          // px the scale is given for, half the screen
var CELLS = 140;           // the grid shapes are traced on
var HEIGHTS = 36;          // across a chart, each the mean of the ground round it
var GRID = [1, 0.5, 0.25];   // degrees between the lines drawn, the most that puts two or more on the chart
var FEET = 3.28084;
var STEPS = [1000, 2000, 3000, 5000, 7000, 9000, 12000]; // ft, where charts change the ground's tint; two of them do here
var OVER = [0.5, 0.15];    // about how much of the land is over each of the two
var BYTES = 2000;          // what the watch keeps
var AIRPORTS = 14, APART = 26; // the most shown, and the px between them
var TILES_KEPT = 8;        // the next chart along uses most of the same ones
var KIND = { WATER: 0, HIGH: 1, HIGHER: 2, B: 3, C: 4, D: 5, AIRPORT: 6, LINE: 7, FERRY: 8, WAVES: 9 };
var TOWER = 1, BEACON = 2;  // an airport's flags

// A chart's square: `radius` NM reach half the screen from its middle.
function square(middle, radius) {
  var tall = radius * NM * HALF / SCREEN, wide = tall / Math.cos(middle.lat * Math.PI / 180);
  return {
    middle: middle, radius: radius, west: middle.lon - wide, east: middle.lon + wide, south: middle.lat - tall, north: middle.lat + tall,
    // A position on it, 0 to 1 from its northwest corner.
    place: function (lat, lon) { return [(lon - middle.lon) / wide / 2 + 0.5, (middle.lat - lat) / tall / 2 + 0.5]; }
  };
}

// The tiles that cover it, at a zoom where that takes one to four; `less` a zoom or two for fewer and coarser ones.
function sheets(sq, less) {
  var zoom = Math.max(0, Math.min(14, Math.floor(Math.log(360 / (sq.east - sq.west)) / Math.LN2)) - less), out = [];
  var a = tiles.at(sq.north, sq.west, zoom), b = tiles.at(sq.south, sq.east, zoom), n = Math.pow(2, zoom);
  for (var y = Math.floor(a.y); y <= Math.floor(b.y); y++) {
    for (var x = Math.floor(a.x); x <= Math.floor(b.x); x++) {
      if (y >= 0 && y < n) out.push({ zoom: zoom, x: (x + n) % n, y: y, left: (x - a.x) / (b.x - a.x), top: (y - a.y) / (b.y - a.y), wide: 1 / (b.x - a.x), tall: 1 / (b.y - a.y) });
    }
  }
  return out;
}

function put(sheet, points) { return points.map(function (p) { return [sheet.left + p[0] * sheet.wide, sheet.top + p[1] * sheet.tall]; }); }
function water(sheet, bytes) {
  return tiles.polygons(bytes, 'water').map(function (rings) { return rings.map(function (ring) { return put(sheet, ring); }); });
}
function ferries(sheet, bytes) {
  return tiles.lines(bytes, 'transportation', 'class', 'ferry').map(function (line) { return put(sheet, line); });
}

// Adds a terrain tile's heights to the sums for the parts of the chart it covers. A pixel's is red * 256 + green + blue / 256
// - 32768 m (github.com/tilezen/joerd/blob/master/docs/formats.md).
function climb(sheet, picture, sums, counts) {
  for (var i = 0; i < picture.width * picture.height; i++) {
    var x = Math.floor((sheet.left + (i % picture.width + 0.5) / picture.width * sheet.wide) * HEIGHTS);
    var y = Math.floor((sheet.top + (Math.floor(i / picture.width) + 0.5) / picture.height * sheet.tall) * HEIGHTS);
    if (x < 0 || y < 0 || x >= HEIGHTS || y >= HEIGHTS) continue;
    sums[y * HEIGHTS + x] += picture.rgb[3 * i] * 256 + picture.rgb[3 * i + 1] + picture.rgb[3 * i + 2] / 256 - 32768;
    counts[y * HEIGHTS + x]++;
  }
}

// One outline round all of an airport's airspace, and one round the part that reaches the ground.
function airspace(sq, features) {
  var by = {}, out = [];
  features.forEach(function (f) {
    var a = f.attributes, key = a.IDENT + a.CLASS, shape = f.geometry.rings.map(function (r) { return r.map(function (p) { return sq.place(p[1], p[0]); }); });
    if (!KIND[a.CLASS]) return;
    by[key] = by[key] || { kind: KIND[a.CLASS], all: [], ground: [] };
    by[key].all.push(shape);
    if (a.LOWER_VAL === 0) by[key].ground.push(shape);
  });
  Object.keys(by).forEach(function (key) {
    var one = by[key];
    [one.all, one.ground.length < one.all.length ? one.ground : []].forEach(function (shapes) {
      if (shapes.length) out.push({ kind: one.kind, rings: outline.trace(outline.cover(shapes, CELLS), CELLS, 0.5) });
    });
  });
  return out;
}

var UNSAID = 255; // for a heading
var AIRPORT = 'https://aviationweather.gov/api/data/airport?format=json&';

// The airports to show, the one it's of before any (`middle.id`; it's there even if nothing's known of it), then the busiest, and none on
// top of another: { id, at: [x, y], tower, beacon, heading (its longest runway's) }.
function airports(sq, list) {
  var id = sq.middle.id, shown = id && !list.some(its) ? [{ id: id, at: sq.place(sq.middle.lat, sq.middle.lon), tower: false, heading: null }] : [];
  function called(a) { return a.icaoId || 'K' + a.faaId; } // small fields have only the FAA's
  function its(a) { return Boolean(id) && called(a) === id; }
  list.map(function (a) {
    var runway = (a.runways || []).slice().sort(function (p, q) { return parseInt(q.dimension, 10) - parseInt(p.dimension, 10); })[0];
    return { id: called(a), at: sq.place(a.lat, a.lon), tower: a.tower === 'T', beacon: a.beacon === 'B', heading: runway && runway.alignment > 0 ? runway.alignment : null,
      its: its(a), order: Number(a.priority) - (a.tower === 'T' ? 10 : 0) };
  }).filter(function (a) {
    return (a.heading || a.its) && a.at[0] > 0 && a.at[0] < 1 && a.at[1] > 0 && a.at[1] < 1;
  }).sort(function (a, b) { return b.its - a.its || a.order - b.order; }).forEach(function (a) {
    var clear = shown.every(function (b) { return Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) * 2 * HALF >= APART; });
    if (clear && shown.length < AIRPORTS) shown.push(a);
  });
  return shown;
}

// The two steps that show this ground's shape best: the one with nearest half of it above, then a higher one for the tops. Flat
// ground has only the first, over all of it or none.
function steps(heights) {
  function above(feet) { return heights.filter(function (h) { return h * FEET > feet; }).length / heights.length; }
  var low = STEPS[0], out = [];
  OVER.forEach(function (want, i) {
    var best = STEPS.filter(function (s) { var a = above(s); return a > 0.03 && a < 0.97 && (!i || s > low); })
      .sort(function (a, b) { return Math.abs(above(a) - want) - Math.abs(above(b) - want); })[0];
    if (!i) low = best || low;
    out.push(i ? best : low);
  });
  return out.filter(Boolean);
}

// The meridians and parallels that cross it: [0 for a meridian or 1, where].
function lines(sq) {
  var out = [];
  GRID.some(function (every) {
    out = [];
    for (var lon = Math.ceil(sq.west / every) * every; lon < sq.east; lon += every) out.push([0, sq.place(0, lon)[0]]);
    for (var lat = Math.ceil(sq.south / every) * every; lat < sq.north; lat += every) out.push([1, sq.place(lat, 0)[1]]);
    return out.length > 3;
  });
  return out;
}

// A tile's bytes, from the last few or from get.
var tilesKept = [];
function tile(get, url, then) {
  var had = tilesKept.filter(function (k) { return k.url === url; })[0];
  if (had) { then(had.bytes); return; }
  get(url, true, function (bytes) {
    if (bytes) tilesKept = [{ url: url, bytes: bytes }].concat(tilesKept).slice(0, TILES_KEPT);
    then(bytes);
  });
}

function byte(n) { return Math.max(0, Math.min(255, Math.round(n * 255))); }

// The chart's bytes: each outline simplified as little as makes them all fit. `ways` are ferry routes, and `waves` places on the water.
function encode(id, layers, fields, grid, ways, waves) {
  var head = [id >>> 24, id >>> 16 & 255, id >>> 8 & 255, id & 255], tail = [];
  fields.forEach(function (a) { tail.push(KIND.AIRPORT, 0, 2, byte(a.at[0]), byte(a.at[1]), a.heading ? Math.round(a.heading) % 180 : UNSAID, (a.tower ? TOWER : 0) | (a.beacon ? BEACON : 0)); });
  grid.forEach(function (l) { tail.push(KIND.LINE, 0, 1, l[0], byte(l[1])); });
  function points(kind, list) { tail.push(kind, 0, list.length); list.forEach(function (p) { tail.push(byte(p[0]), byte(p[1])); }); }
  (ways || []).forEach(function (w) { points(KIND.FERRY, w); });
  if (waves && waves.length) points(KIND.WAVES, waves);
  for (var least = 3; ; least *= 1.4) { // px²
    var body = [], unit = 1 / (4 * HALF * HALF);
    layers.forEach(function (layer) {
      layer.rings.forEach(function (ring) {
        if (Math.abs(outline.area(ring)) < 60 * unit) return;
        var points = outline.simplify(ring, least * unit);
        if (points.length > 2) body.push(layer.kind, points.length >> 8, points.length & 255);
        points.forEach(function (p) { body.push(byte(p[0]), byte(p[1])); });
      });
    });
    if (head.length + body.length + tail.length <= BYTES) return head.concat(body, tail);
  }
}

// Gathers a chart round `middle`, which has an `id` if it's an airport, and gives done(its bytes, or null; whether every source
// answered; its airports as the bytes have them, [id, x, y] each).
// get(url, binary, then) fetches: then(text or bytes, or null).
function build(get, id, middle, radius, done) {
  var sq = square(middle, radius), got = { water: [], ferries: [], air: null, airports: null }, waiting = 1, failed = false;
  var sums = new Float64Array(HEIGHTS * HEIGHTS), counts = new Uint16Array(HEIGHTS * HEIGHTS);
  function settle() {
    if (--waiting) return;
    if (failed) { done(null); return; }
    var layers = [], step = HEIGHTS / CELLS, way = { from: step / 2 - 0.5, step: step }, heights = counts.every(Boolean) &&
      outline.smooth(sums.map(function (h, i) { return h / counts[i]; }), HEIGHTS, CELLS, way, way);
    if (heights) steps(heights).forEach(function (feet, i) { layers.push({ kind: KIND.HIGH + i, rings: outline.trace(heights, CELLS, feet / FEET) }); });
    var wet = outline.cover(got.water, CELLS), ports = airports(sq, (got.its || []).concat(got.airports || []));
    layers.push({ kind: KIND.WATER, rings: outline.trace(wet, CELLS, 0.5) });
    done(encode(id, layers.concat(airspace(sq, got.air || [])), ports, lines(sq), paths.routes(got.ferries, 2 * HALF), paths.places(wet, CELLS, 2 * HALF)),
      Boolean(heights && got.airports && got.air && (got.its || !middle.id)), ports.map(function (a) { return [a.id, a.at[0], a.at[1]]; }));
  }
  function ask(url, binary, then) {
    function answered(body) { then(body); settle(); }
    waiting++;
    if (binary) tile(get, url, answered);
    else get(url, false, answered);
  }
  function json(text) { try { return JSON.parse(text); } catch (e) { return null; } }

  waiting++;
  get('https://tiles.openfreemap.org/planet', false, function (text) { // where this week's tiles are
    var about = json(text);
    if (!about || !about.tiles) failed = true;
    else sheets(sq, 0).forEach(function (s) {
      ask(about.tiles[0].replace('{z}', s.zoom).replace('{x}', s.x).replace('{y}', s.y), true, function (bytes) {
        if (!bytes) { failed = true; return; }
        got.water = got.water.concat(water(s, bytes));
        got.ferries = got.ferries.concat(ferries(s, bytes));
      });
    });
    settle();
  });
  sheets(sq, 1).forEach(function (s) {
    ask('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/' + [s.zoom, s.x, s.y].join('/') + '.png', true, function (bytes) {
      var picture = bytes && png.read(bytes);
      if (picture) climb(s, picture, sums, counts);
    });
  });
  ask(AIRPORT + 'zoom=9&bbox=' + [sq.south, sq.west, sq.north, sq.east].map(function (n) { return n.toFixed(2); }), false, function (text) {
    got.airports = json(text);
  });
  if (middle.id) ask(AIRPORT + 'ids=' + middle.id + ',' + middle.id.replace(/^K/, ''), false, function (text) { got.its = json(text); }); // the others are only the larger ones
  ask('https://services6.arcgis.com/ssFJjBXIUyZDrSYZ/arcgis/rest/services/Class_Airspace/FeatureServer/0/query?f=json&where=' +
    encodeURIComponent("CLASS IN ('B','C','D')") + '&geometryType=esriGeometryEnvelope&inSR=4326&outSR=4326&outFields=IDENT,CLASS,LOWER_VAL&geometryPrecision=3&maxAllowableOffset=0.002&geometry=' +
    [sq.west, sq.south, sq.east, sq.north].map(function (n) { return n.toFixed(2); }), false, function (text) {
    got.air = (json(text) || {}).features;
  });
  settle();
}

module.exports = { build: build, square: square, encode: encode, airports: airports, steps: steps, HALF: HALF, SCREEN: SCREEN };
