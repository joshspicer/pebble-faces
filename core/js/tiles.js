// Reads one layer's shapes out of a vector tile (Mapbox Vector Tile 2.1, https://github.com/mapbox/vector-tile-spec), which is
// protocol buffers (https://protobuf.dev/programming-guides/encoding).
var LAYER = 3, NAME = 1, FEATURE = 2, EXTENT = 5, TYPE = 3, GEOMETRY = 4; // the spec's field numbers
var POLYGON = 3, MOVE = 1, LINE = 2;                                     // and its geometry types and commands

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

// The polygons of the layer called `name`: each a list of rings of [x, y], from 0 to 1 across the tile (and a little over).
function polygons(bytes, name) {
  var out = [];
  fields(bytes, function (field, layer) {
    if (field !== LAYER) return;
    var called = '', extent = 4096, features = [];
    fields(layer, function (f, v) {
      if (f === NAME) called = String.fromCharCode.apply(null, v);
      if (f === EXTENT) extent = v;
      if (f === FEATURE) features.push(v);
    });
    if (called !== name) return;
    features.forEach(function (feature) {
      var type = 0, geometry = null;
      fields(feature, function (f, v) {
        if (f === TYPE) type = v;
        if (f === GEOMETRY) geometry = v;
      });
      if (type !== POLYGON || !geometry) return;
      out.push(rings(geometry).map(function (ring) { return ring.map(function (p) { return [p[0] / extent, p[1] / extent]; }); }));
    });
  });
  return out;
}

// Where a position is among the tiles of a zoom (Web Mercator): whole numbers are a tile's corner.
function at(lat, lon, zoom) {
  var n = Math.pow(2, zoom), s = Math.sin(lat * Math.PI / 180);
  return { x: (lon + 180) / 360 * n, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n };
}

module.exports = { polygons: polygons, at: at };
