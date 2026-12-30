// Google OAuth via Pebble's hosted OAuth broker (Pebble.oauth) and encrypted keystore (Pebble.secureStorage).
// Tokens never leave secureStorage; only non-secret expiry and account email live in localStorage.
var SLUG = 'google-calendar';
var ACCESS_KEY = 'gcal_access_token';
var REFRESH_KEY = 'gcal_broker_refresh';
var EXPIRES_KEY = 'gcal_expires_at';
var EMAIL_KEY = 'gcal_email';
var REFRESH_SKEW_MS = 60 * 1000;
var refreshing = null;

function redact(value) {
  return String(value || '')
    .replace(/ya29\.[\w./+=-]+/g, '<redacted>')
    .replace(/bearer\s+[\w./+=-]+/gi, 'Bearer <redacted>')
    .replace(/(access_token|refresh_token|broker_refresh|authorization)=[^&\s"]+/gi, '$1=<redacted>');
}

function errorOf(code, message) {
  var err = new Error(redact(message));
  err.code = code;
  return err;
}

function secureGet(key) {
  return Promise.resolve(Pebble.secureStorage.getItem(key)).then(function (v) {
    return v ? String(v).trim() : '';
  });
}

function secureSet(key, value) {
  var clean = value ? String(value).trim() : '';
  if (!clean) return Promise.resolve(Pebble.secureStorage.removeItem(key));
  return Promise.resolve(Pebble.secureStorage.setItem(key, clean));
}

function saveBundle(bundle, replaceRefresh) {
  var token = bundle && bundle.access_token ? String(bundle.access_token).trim() : '';
  if (!token) return Promise.reject(errorOf('AUTH_REQUIRED', 'Google sign-in returned no access token.'));
  var refresh = bundle && bundle.broker_refresh ? String(bundle.broker_refresh).trim() : '';
  var expiresIn = Number(bundle && bundle.expires_in || 0);
  var writes = [secureSet(ACCESS_KEY, token)];
  if (refresh || replaceRefresh) writes.push(secureSet(REFRESH_KEY, refresh));
  return Promise.all(writes).then(function () {
    if (isFinite(expiresIn) && expiresIn > 0) {
      localStorage.setItem(EXPIRES_KEY, String(Date.now() + expiresIn * 1000));
    } else {
      localStorage.removeItem(EXPIRES_KEY);
    }
    return token;
  });
}

function clear() {
  localStorage.removeItem(EXPIRES_KEY);
  localStorage.removeItem(EMAIL_KEY);
  return Promise.all([
    Promise.resolve(Pebble.secureStorage.removeItem(ACCESS_KEY)),
    Promise.resolve(Pebble.secureStorage.removeItem(REFRESH_KEY))
  ]);
}

function email() {
  return localStorage.getItem(EMAIL_KEY) || '';
}

function setEmail(value) {
  var clean = value ? String(value).trim() : '';
  if (clean) localStorage.setItem(EMAIL_KEY, clean);
  else localStorage.removeItem(EMAIL_KEY);
}

function hasTokens() {
  return Promise.all([secureGet(ACCESS_KEY), secureGet(REFRESH_KEY)]).then(function (pair) {
    return !!(pair[0] || pair[1]);
  });
}

function ensureOAuth() {
  if (!Pebble || !Pebble.oauth || typeof Pebble.oauth.authorize !== 'function') {
    return Promise.reject(errorOf('PLUGIN_UNAVAILABLE', 'Google sign-in is unavailable in this Pebble app version.'));
  }
  return Promise.resolve();
}

function signIn() {
  return ensureOAuth().then(function () {
    return Pebble.oauth.authorize(SLUG);
  }).then(function (bundle) {
    return saveBundle(bundle, true);
  }, function (err) {
    if (err && err.code === 'CANCELLED') throw errorOf('CANCELLED', 'Google sign-in was cancelled.');
    if (err && err.code) throw errorOf(err.code, err.message || 'Google sign-in failed.');
    throw errorOf('AUTH_REQUIRED', err && err.message ? err.message : 'Google sign-in failed.');
  });
}

// Returns a fresh access token, refreshing through the Pebble OAuth broker when expired or forced.
function ensureAccessToken(forceRefresh) {
  return Promise.all([secureGet(ACCESS_KEY), secureGet(REFRESH_KEY)]).then(function (pair) {
    var token = pair[0], brokerRefresh = pair[1];
    var expiresAt = Number(localStorage.getItem(EXPIRES_KEY) || 0);
    if (!forceRefresh && token && (!expiresAt || Date.now() < expiresAt - REFRESH_SKEW_MS)) {
      return token;
    }
    if (!brokerRefresh) {
      if (!forceRefresh && token) return token;
      throw errorOf('AUTH_REQUIRED', 'Sign in to Google Calendar in plugin settings.');
    }
    if (refreshing) return refreshing;
    var done = function () { refreshing = null; };
    refreshing = ensureOAuth().then(function () {
      return Pebble.oauth.refresh(SLUG, brokerRefresh);
    }).then(function (bundle) {
      // Another session may have refreshed or reconnected meanwhile; never overwrite newer tokens.
      return secureGet(REFRESH_KEY).then(function (current) {
        if (current !== brokerRefresh) return secureGet(ACCESS_KEY);
        return saveBundle(bundle, false);
      });
    }, function (err) {
      var revoked = err && (err.code === 'REFRESH_REVOKED' || err.code === 'AUTH_REQUIRED');
      return secureGet(REFRESH_KEY).then(function (current) {
        if (current !== brokerRefresh) return secureGet(ACCESS_KEY);
        if (revoked) {
          return clear().then(function () {
            throw errorOf('AUTH_REQUIRED', 'Google authorization expired. Sign in again in plugin settings.');
          });
        }
        throw errorOf((err && err.code) || 'PLUGIN_UNAVAILABLE', (err && err.message) || 'Could not refresh Google sign-in.');
      });
    });
    refreshing.then(done, done);
    return refreshing;
  });
}

module.exports = {
  SLUG: SLUG,
  ACCESS_KEY: ACCESS_KEY,
  REFRESH_KEY: REFRESH_KEY,
  EXPIRES_KEY: EXPIRES_KEY,
  EMAIL_KEY: EMAIL_KEY,
  redact: redact,
  errorOf: errorOf,
  email: email,
  setEmail: setEmail,
  hasTokens: hasTokens,
  signIn: signIn,
  clear: clear,
  saveBundle: saveBundle,
  ensureAccessToken: ensureAccessToken
};
