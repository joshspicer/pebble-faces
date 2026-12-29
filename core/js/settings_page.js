// The settings page the Pebble app opens for a face, drawn from its settings (config.js): a text is a field, a choice whose
// options have notes or pictures, and many of a list, is a list to tick, any other a menu, with what its pick `means` under it,
// and a button calls press(it, values, where to say how it's going), which its page has. While a setting `within` a choice applies
// (`when`), that choice's list takes several ticks, for it. Save returns every value (settings_shell.js). A text or a menu can
// carry a note from the phone about the value it last used ({ value, text, warn }), shown under it until the value changes.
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
  var lists = [];
  function list(group, s) {
    var rows = el('div'), more = Object.keys(all).map(function (id) { return all[id]; }).filter(function (x) { return x.within === s.id; })[0];
    // Several of a choice's options while `more`, the setting `within` it, applies: none is all of them, and the last one stays.
    function ticked(o) { return more && on(more) ? !v[more.id].length || v[more.id].indexOf(o.id) >= 0 : s.kind === 'many' ? v[s.id].indexOf(o.id) >= 0 : v[s.id] === o.id; }
    function tick(o) {
      if (more && on(more)) {
        var now = s.options.filter(function (x) { return ticked(x) !== (x === o); }).map(function (x) { return x.id; });
        if (now.length) v[more.id] = now.length < s.options.length ? now : [];
      } else v[s.id] = s.kind !== 'many' ? o.id : ticked(o) ? v[s.id].filter(function (x) { return x !== o.id; }) : v[s.id].concat(o.id);
    }
    function draw() {
      rows.innerHTML = '';
      s.options.forEach(function (o) {
        var row = el('button', 'row');
        row.appendChild(el('div', 'check', ticked(o) ? '\u2713' : ''));
        if (o.picture) { var img = el('img'); img.src = o.picture; row.appendChild(img); }
        label(row, o.name, o.sub);
        row.onclick = function () {
          tick(o);
          shown();
        };
        rows.appendChild(row);
      });
    }
    if (s.name) group.appendChild(el('div', 'label', s.name));
    group.appendChild(rows);
    lists.push(draw);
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
    var note = s.note && row.firstChild.appendChild(el('div', s.note.warn ? 'warn' : 'note', s.note.text));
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
  // Settings shown only while another choice is at one of some options: `when: [id, [options]]`, or any of several of those; and not while
  // one is at any of `unless`. Styles that take turns are all at once.
  var needy = [];
  function on(s) { return (!s.when || met(s.when)) && !(s.unless && met(s.unless)); }
  function met(some) {
    return (typeof some[0] === 'string' ? [some] : some).some(function (w) {
      if (w[0] !== 'style' || v.turns !== 'hour') return w[1].indexOf(v[w[0]]) >= 0;
      return !v.styles.length || v.styles.some(function (id) { return w[1].indexOf(id) >= 0; });
    });
  }
  function option(s) { return s.options.filter(function (o) { return o.id === v[s.id]; })[0] || {}; }
  function shown() {
    lists.forEach(function (draw) { draw(); });
    Object.keys(means).forEach(function (id) { means[id].textContent = option(all[id]).means || ''; });
    needy.forEach(function (n) { n.els.forEach(function (e) { e.style.display = on(n.s) ? '' : 'none'; }); });
  }
  var all = {};
  SECTIONS.forEach(function (sec) { sec.settings.forEach(function (s) { all[s.id] = s; }); });
  var root = document.getElementById('settings');
  root.innerHTML = '';
  SECTIONS.forEach(function (sec) {
    var group = el('div', 'group'), whole = [el('h2', '', sec.title), sec.text ? el('p', sec.live ? 'about live' : 'about', sec.text) : null, sec.settings.length ? group : null].filter(Boolean);
    whole.forEach(function (e) { root.appendChild(e); });
    if (sec.when || sec.unless) needy.push({ s: sec, els: whole });
    sec.settings.forEach(function (s) {
      v[s.id] = S[s.id];
      if (s.within) return;
      var before = group.children.length;
      if (s.kind === 'text') field(group, s);
      else if (s.kind === 'button') button(group, s);
      else if (s.kind === 'many' || s.options.some(function (o) { return o.sub || o.picture; })) list(group, s);
      else menu(group, s);
      if (s.when || s.unless) needy.push({ s: s, els: [].slice.call(group.children, before) });
    });
  });
  root.onchange = function () { shown(); if (typeof changed === 'function') changed(v); };
  shown();
  document.getElementById('save').onclick = function () {
    finish(v);
  };
  // The same page with other words: the live text and what a list's options are called.
  return function (sections) {
    sections.forEach(function (sec) {
      if (sec.live) root.querySelector('.live').textContent = sec.text;
      sec.settings.forEach(function (s) { all[s.id].options = s.options; });
    });
    shown();
  };
}

// The page's address: `name` on top, the settings' values now, and the settings themselves (config.js).
function url(name, settings, sections) {
  return shell.url(name, '', '<div id="settings"></div>', [pageScript], [sections, settings]);
}

module.exports = { url: url, pageScript: pageScript };
