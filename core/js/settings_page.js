// The settings page the Pebble app opens for a face, drawn from its settings (config.js): a text is a field, a choice whose
// options have notes or pictures, and many of a list, is a list to tick, any other a menu, with what its pick `means` under it, and a
// button calls press(it, values, where to say how it's going), which its page has. Save returns every value (settings_shell.js). A text or a menu can carry a note from the phone about the value it last used ({ value, text,
// warn }), shown under it until the value changes.
var shell = require('./settings_shell');

// Runs in the page: draws SECTIONS with the saved values and returns them on Save.
function pageScript(SECTIONS, S) {
  var v = {};
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function label(row, name, sub) {
    var text = el('div', 'text');
    text.appendChild(el('div', '', name));
    if (sub) text.appendChild(el('div', 'sub', sub));
    row.appendChild(text);
  }
  function list(group, s) {
    var rows = el('div');
    function draw() {
      rows.innerHTML = '';
      s.options.forEach(function (o) {
        var row = el('button', 'row');
        var on = s.kind === 'many' ? v[s.id].indexOf(o.id) >= 0 : v[s.id] === o.id;
        row.appendChild(el('div', 'check', on ? '\u2713' : ''));
        if (o.picture) { var img = el('img'); img.src = o.picture; row.appendChild(img); }
        label(row, o.name, o.sub);
        row.onclick = function () {
          v[s.id] = s.kind !== 'many' ? o.id : on ? v[s.id].filter(function (x) { return x !== o.id; }) : v[s.id].concat(o.id);
          draw();
          shown();
        };
        rows.appendChild(row);
      });
    }
    if (s.name) group.appendChild(el('div', 'label', s.name));
    group.appendChild(rows);
    draw();
  }
  var means = {};
  function menu(group, s) {
    var row = el('label', 'row'), sel = el('select');
    label(row, s.name, s.sub);
    means[s.id] = row.firstChild.appendChild(el('div', 'sub'));
    s.options.forEach(function (o) {
      if (s.only && s.only.indexOf(o.id) < 0) return;
      var opt = el('option', '', o.name);
      opt.value = o.id;
      sel.appendChild(opt);
    });
    sel.value = v[s.id];
    var note = s.note && row.firstChild.appendChild(el('div', 'note', s.note.text));
    sel.onchange = function () {
      v[s.id] = sel.value;
      if (note) note.style.display = sel.value === s.note.value ? '' : 'none';
    };
    row.appendChild(sel);
    group.appendChild(row);
  }
  function field(group, s) {
    var row = el('label', 'row'), box = el('input');
    label(row, s.name, s.sub);
    box.type = s.secret ? 'password' : 'text';
    box.value = v[s.id];
    box.placeholder = s.placeholder || '';
    box.autocapitalize = s.number ? 'off' : 'characters';
    if (s.number) box.inputMode = 'numeric';
    if (s.words || s.plain) { box.autocapitalize = s.plain ? 'off' : 'words'; box.className = 'words'; }
    box.autocomplete = 'off';
    box.spellcheck = false;
    var note = s.note && el('div', s.note.warn ? 'warn' : 'note', s.note.text);
    if (note) row.firstChild.appendChild(note);
    box.oninput = function () {
      v[s.id] = box.value;
      if (note) note.style.display = box.value.trim().toUpperCase() === s.note.value.toUpperCase() ? '' : 'none';
    };
    row.appendChild(box);
    group.appendChild(row);
  }
  function button(group, s) {
    var row = el('button', 'row press');
    label(row, s.name, s.sub);
    if (s.note && s.note.text) row.firstChild.appendChild(el('div', s.note.warn ? 'warn' : 'note', s.note.text));
    row.onclick = function () {
      var name = row.querySelector('.text').firstChild;
      if (s.sure && name.textContent !== s.sure) {
        name.textContent = s.sure;
        setTimeout(function () { name.textContent = s.name; }, 5000);
        return;
      }
      press(s, v, row.querySelector('.sub'));
    };
    group.appendChild(row);
  }
  // Settings shown only while another choice is at one of some options: `when: [id, [options]]`.
  var needy = [];
  function on(s) {
    return !s.when || s.when[1].indexOf(v[s.when[0]]) >= 0;
  }
  function option(s) { return s.options.filter(function (o) { return o.id === v[s.id]; })[0] || {}; }
  function shown() {
    Object.keys(means).forEach(function (id) { means[id].textContent = option(all[id]).means || ''; });
    needy.forEach(function (n) { n.els.forEach(function (e) { e.style.display = on(n.s) ? '' : 'none'; }); });
  }
  var all = {};
  SECTIONS.forEach(function (sec) { sec.settings.forEach(function (s) { all[s.id] = s; }); });
  var root = document.getElementById('settings');
  root.innerHTML = '';
  SECTIONS.forEach(function (sec) {
    var group = el('div', 'group'), whole = [el('h2', '', sec.title), sec.text ? el('p', 'about', sec.text) : null, sec.settings.length ? group : null].filter(Boolean);
    whole.forEach(function (e) { root.appendChild(e); });
    if (sec.when) needy.push({ s: sec, els: whole });
    sec.settings.forEach(function (s) {
      v[s.id] = S[s.id];
      var before = group.children.length;
      if (s.kind === 'text') field(group, s);
      else if (s.kind === 'button') button(group, s);
      else if (s.kind === 'many' || s.options.some(function (o) { return o.sub || o.picture; })) list(group, s);
      else menu(group, s);
      if (s.when) needy.push({ s: s, els: [].slice.call(group.children, before) });
    });
  });
  root.onchange = shown;
  shown();
  document.getElementById('save').onclick = function () {
    finish(v);
  };
}

// The page's address: `name` on top, the settings' values now, and the settings themselves (config.js).
function url(name, settings, sections) {
  return shell.url(name, '', '<div id="settings"></div>', [pageScript], [sections, settings]);
}

module.exports = { url: url, pageScript: pageScript };
