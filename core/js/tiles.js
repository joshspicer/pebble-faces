// Reads one layer's shapes out of a vector tile (Mapbox Vector Tile 2.1, https://github.com/mapbox/vector-tile-spec), which is
// protocol buffers (https://protobuf.dev/programming-guides/encoding).
var LAYER = 3, NAME = 1, FEATURE = 2, KEY = 3, VALUE = 4, EXTENT = 5, TAGS = 2, TYPE = 3, GEOMETRY = 4, STRING = 1; // the spec's field numbers
var PATH = 2, POLYGON = 3, MOVE = 1, LINE = 2;                           // and its geometry types and commands

function reader(bytes) {
  var p = 0;
  return {
    more: function () { return p < bytes.length; },
    number: function () {
      var n = 0, unit = 1, b;
      do { b = bytes[p++]; n += (b & 127) * unit; unit *= 128; } while (b & 128);
      return n;
    },
    bytes: function (n) { p += n; return bytes.subarray(p - n, p); }
  };
}

// Calls each(field, value) for a message's numbers and byte strings.
function fields(bytes, each) {
  var r = reader(bytes);
  while (r.more()) {
    var key = r.number(), wire = key & 7;
    if (wire === 0) each(key >> 3, r.number());
    else if (wire === 2) each(key >> 3, r.bytes(r.number()));
    else r.bytes(wire === 5 ? 4 : 8);
  }
}

function signed(n) { return n % 2 ? -(n + 1) / 2 : n / 2; }

function text(bytes) { return String.fromCharCode.apply(null, bytes); }

// A feature's tags are pairs of places in its layer's lists of keys and values: whether it has this one.
function tagged(tags, keys, values, key, value) {
  for (var r = reader(tags); r.more();) {
    var k = r.number(), v = r.number();
    if (keys[k] === key && values[v] === value) return true;
  }
  return false;
}

function rings(geometry) {
  var r = reader(geometry), x = 0, y = 0, out = [];
  while (r.more()) {
    var command = r.number(), n = Math.floor(command / 8), id = command & 7;
    if (id === MOVE) out.push([]);
    for (; (id === MOVE || id === LINE) && n > 0; n--) {
      x += signed(r.number());
      y += signed(r.number());
      out[out.length - 1].push([x, y]);
    }
  }
  return out;
}

// The shapes of one type in the layer called `name`, only those with a tag if there's a `key`: each a list of rings or lines of [x, y],
// from 0 to 1 across the tile (and a little over).
function shapes(bytes, name, kind, key, value) {
  var out = [];
  fields(bytes, function (field, layer) {
    if (field !== LAYER) return;
    var called = '', extent = 4096, features = [], keys = [], values = [];
    fields(layer, function (f, v) {
      if (f === NAME) called = text(v);
      if (f === KEY) keys.push(text(v));
      if (f === VALUE) { values.push(null); fields(v, function (g, s) { if (g === STRING) values[values.length - 1] = text(s); }); }
      if (f === EXTENT) extent = v;
      if (f === FEATURE) features.push(v);
    });
    if (called !== name) return;
    features.forEach(function (feature) {
      var type = 0, geometry = null, tags = new Uint8Array(0);
      fields(feature, function (f, v) {
        if (f === TYPE) type = v;
        if (f === TAGS) tags = v;
        if (f === GEOMETRY) geometry = v;
      });
      if (type !== kind || !geometry || (key && !tagged(tags, keys, values, key, value))) return;
      out.push(rings(geometry).map(function (ring) { return ring.map(function (p) { return [p[0] / extent, p[1] / extent]; }); }));
    });
  });
  return out;
}

function polygons(bytes, name) { return shapes(bytes, name, POLYGON); }
function lines(bytes, name, key, value) { return [].concat.apply([], shapes(bytes, name, PATH, key, value)); }

// Where a position is among the tiles of a zoom (Web Mercator): whole numbers are a tile's corner.
function at(lat, lon, zoom) {
  var n = Math.pow(2, zoom), s = Math.sin(lat * Math.PI / 180);
  return { x: (lon + 180) / 360 * n, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n };
}

module.exports = { polygons: polygons, lines: lines, at: at };
