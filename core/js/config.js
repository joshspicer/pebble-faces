// A face's settings: `sections` as the settings page draws them (settings_page.js), kept in localStorage on the phone.
// Each setting is a choice, a switch or a text, made with the functions below; a text is cleaned by its `clean`, and
// empty if it isn't valid.
var page = require('./settings_page');

var KEY = 'settings', NOTES = 'notes';

function add(s, extra) { for (var k in extra) s[k] = extra[k]; return s; }

function choice(id, name, options, extra) {
  return add({ id: id, kind: 'choice', name: name, def: options[0][0],
    options: options.map(function (o) { return add({ id: o[0], name: o[1], sub: o[2] }, o[3]); }) }, extra);
}
function text(id, name, sub, clean, extra) {
  return add({ id: id, kind: 'text', name: name, sub: sub, def: '', clean: clean }, extra);
}
// A whole number of knots the wearer enters; there's no default, as only they know it.
function knots(id, name, sub) {
  return text(id, name, sub, function (v) { return /^\s*[1-9]\d?\s*$/.test(v) ? String(Number(v)) : ''; },
    { number: true, placeholder: 'kt' });
}

function parse(s) { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } }

function config(name, sections) {
  var all = [].concat.apply([], sections.map(function (s) { return s.settings; }));

  // Anything missing or unknown goes back to its default.
  function checked(v) {
    var out = {};
    all.forEach(function (s) {
      var x = v && v[s.id];
      if (s.kind === 'text') out[s.id] = s.clean(typeof x === 'string' ? x : s.def);
      else out[s.id] = s.options.some(function (o) { return o.id === x; }) ? x : s.def;
    });
    return out;
  }
  function load() { return checked(parse(localStorage.getItem(KEY))); }
  function save(response) {
    var v = null;
    try { v = JSON.parse(decodeURIComponent(response)); } catch (e) { return false; }
    localStorage.setItem(KEY, JSON.stringify(checked(v)));
    return true;
  }
  // Keeps what was found for a text setting's value, { text, warn }, to show under it while it has that value.
  function note(id, value, n) {
    var notes = parse(localStorage.getItem(NOTES)) || {};
    notes[id] = { value: value, text: n.text, warn: n.warn };
    localStorage.setItem(NOTES, JSON.stringify(notes));
  }
  function url() {
    var v = load(), notes = parse(localStorage.getItem(NOTES)) || {};
    return page.url(name, v, sections.map(function (sec) {
      return { title: sec.title, settings: sec.settings.map(function (s) {
        return add(add({}, s), notes[s.id] && notes[s.id].value === v[s.id] ? { note: notes[s.id] } : {});
      }) };
    }));
  }
  return { load: load, save: save, note: note, url: url };
}

module.exports = { config: config, choice: choice, text: text, knots: knots, parse: parse };
