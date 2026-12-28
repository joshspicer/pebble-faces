// Follows a plugin's source for as long as the face runs. Pebble looks for the plugin once, as it's asked: PLUGIN_UNAVAILABLE if it isn't
// there, or not yet. And it ends what it has with UNKNOWN once the plugin is updated or removed ("subscribe again": coredevices/mobileapp,
// JsPlugin.kt). Neither gets an answer again, so after these this asks anew. The other errors pass by themselves.
var MISSING = 'PLUGIN_UNAVAILABLE', ENDED = 'UNKNOWN', SOON_MS = 5000, AGAIN_MS = 60000;

// `request` is Pebble.subscribeToSource's. onError also gets how many times in a row it has been asked for in vain. → { unsubscribe }
function follow(request) {
  var open, timer, misses = 0, ask = {};
  for (var k in request) ask[k] = request[k];
  ask.onData = function (env) { misses = 0; request.onData(env); };
  ask.onError = function (e) {
    var code = (e && e.code) || ENDED, lost = code === MISSING || code === ENDED;
    clearTimeout(timer);
    if (lost) timer = setTimeout(subscribe, misses++ ? AGAIN_MS : SOON_MS);
    else misses = 0;
    request.onError({ code: code, message: (e && e.message) || 'No answer' }, misses);
  };
  function subscribe() {
    if (open) open.unsubscribe();
    open = Pebble.subscribeToSource(ask);
  }
  subscribe();
  return { unsubscribe: function () { clearTimeout(timer); if (open) open.unsubscribe(); } };
}

module.exports = { follow: follow, MISSING: MISSING };
