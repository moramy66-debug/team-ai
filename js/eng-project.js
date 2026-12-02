/* Ramz - Project Summary: collects the latest result of each Eng Calc tab (inputs, formula steps, result, units,
   table source status) in one place and exports it as PDF or Excel. It only stores and displays what the
   deterministic calculators already produced. It never calculates or edits a number. Storage key: ramz-ec-summary. */
(function () {
  'use strict';
  var KEY = 'ramz-ec-summary', MAX = 60;
  var entries = [];
  function load() { try { var a = JSON.parse(localStorage.getItem(KEY) || '[]'); entries = Array.isArray(a) ? a : []; } catch (e) { entries = []; } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(entries.slice(-MAX))); } catch (e) {} }
  load();
  function okStatus(st) { return String(st || '').indexOf('verified') === 0 && String(st).indexOf('old_edition') < 0; }
  function labelOf(tab) { var h = window.EngUI && window.EngUI.labelOf; return (h ? h(tab) : '') || tab; }
  function clone(o) { try { return JSON.parse(JSON.stringify(o)); } catch (e) { return null; } }
  function put(en) {
    for (var i = 0; i < entries.length; i++) { if (entries[i].tab === en.tab && entries[i].title === en.title && entries[i].kind === en.kind) { entries.splice(i, 1); break; } }
    entries.push(en); save();
  }
  function record(tab, title, res) {
    if (!res || tab === 'summary') return;
    var r = clone({ summary: res.summary, steps: res.steps, tablesUsed: res.tablesUsed, warnings: res.warnings, ok: res.ok, compliant: res.compliant });
    if (!r) return;
    put({ kind: 'calc', tab: tab, label: labelOf(tab), title: String(title || tab), ts: Date.now(), res: r });
  }
  function recordPending(tab, label, inputs, needs) {
    put({ kind: 'pending', tab: tab, label: label, title: label + ' (inputs only, not calculated)', ts: Date.now(), inputs: inputs || [], needs: needs || [] });
  }
  function remove(i) { entries.splice(i, 1); save(); }
  function clear() { entries = []; save(); }
  function list() { return entries.slice(); }
  function flagged(en) { return en.kind === 'pending' || (en.res && ((en.res.tablesUsed || []).some(function (t) { return !okStatus(t.status); }) || en.res.ok === false)); }
  function statusText(en) {
    if (en.kind === 'pending') return 'Source required, no calculation';
    var u = (en.res.tablesUsed || []);
    if (!u.length) return en.res.ok === false ? 'Not compliant' : 'No tables used';
    var bad = u.filter(function (t) { return !okStatus(t.status); }).length;
    return (en.res.ok === false ? 'Not compliant. ' : '') + (bad ? bad + ' of ' + u.length + ' table(s) need review' : 'All tables verified_secondary');
  }

  function buildPdfDoc() {
    var blocks = [], nCalc = entries.filter(function (e) { return e.kind === 'calc'; }).length, nFlag = entries.filter(flagged).length;
    blocks.push({ type: 'summary', text: nCalc + ' calculation(s) recorded. ' + nFlag + ' item(s) need source review or are inputs only. Numbers come only from the deterministic calculators.', ok: nFlag ? undefined : true });
    blocks.push({ type: 'table', heading: 'Overview', columns: ['Tab', 'Item', 'Result', 'Source status'], rows: entries.map(function (e) {
      return [e.label, e.title, e.kind === 'calc' ? (e.res.summary || '') : 'Inputs saved, not calculated', statusText(e)];
    }), widths: [0.16, 0.26, 0.36, 0.22] });
    entries.forEach(function (e) {
      blocks.push({ type: 'text', heading: e.label + ': ' + e.title, text: new Date(e.ts).toLocaleString() });
      if (e.kind === 'calc') {
        var d = window.EngPDF.docFromResult(e.title, e.res);
        d.blocks.forEach(function (b) { blocks.push(b); });
      } else {
        blocks.push({ type: 'kv', heading: 'Inputs (not calculated)', rows: (e.inputs || []).map(function (r) { return [r[0], r[1]]; }) });
        blocks.push({ type: 'warnings', heading: 'Source needed before any calculation', items: e.needs || [] });
      }
    });
    return { title: 'Project Summary', subtitle: 'Eng Calc results with formula steps and table source status', blocks: blocks, signature: true, fileBase: 'Project-Summary' };
  }

  function buildBook() {
    var H = { b: 1, bg: 'D9E1F2', border: 1, wrap: 1 }, C = { border: 1, wrap: 1, v: 'top' };
    var rows = [[{ v: 'Project Summary', s: { b: 1, sz: 14 } }], [], [{ v: 'Tab', s: H }, { v: 'Item', s: H }, { v: 'Result', s: H }, { v: 'Source status', s: H }, { v: 'Recorded', s: H }]];
    entries.forEach(function (e) {
      rows.push([{ v: e.label, s: C }, { v: e.title, s: C }, { v: e.kind === 'calc' ? (e.res.summary || '') : 'Inputs saved, not calculated', s: C }, { v: statusText(e), s: C }, { v: new Date(e.ts).toLocaleString(), s: C }]);
    });
    var sheets = [{ name: 'Overview', rows: rows, cols: [22, 36, 60, 34, 20], freeze: 3 }], used = { Overview: 1 };
    entries.forEach(function (e, i) {
      var nm = ('C' + (i + 1) + ' ' + e.label).replace(/[^A-Za-z0-9 \-]/g, '').slice(0, 28).trim() || ('C' + (i + 1));
      while (used[nm]) nm = nm.slice(0, 26) + '_' + i;
      used[nm] = 1;
      var r = [[{ v: e.label + ': ' + e.title, s: { b: 1, sz: 13 } }], []];
      if (e.kind === 'calc') {
        r.push([{ v: e.res.summary || '', s: { wrap: 1 } }], []);
        (e.res.tablesUsed || []).forEach(function (t) { r.push([{ v: 'Table', s: { b: 1 } }, { v: t.id || '', s: {} }, { v: t.status || '', s: {} }, { v: t.source || '', s: { wrap: 1 } }]); });
        (e.res.warnings || []).forEach(function (w) { r.push([{ v: 'Warning', s: { b: 1, color: '9C5700' } }, { v: w, s: { wrap: 1 } }]); });
        r.push([]);
        r.push(['Step', 'Formula', 'Substitution', 'Result'].map(function (h) { return { v: h, s: H }; }));
        (e.res.steps || []).forEach(function (st) { r.push([{ v: st.step, s: C }, { v: st.formula, s: C }, { v: st.substitution, s: C }, { v: st.result, s: C }]); });
      } else {
        r.push([{ v: 'Inputs (not calculated)', s: { b: 1 } }]);
        (e.inputs || []).forEach(function (q) { r.push([{ v: q[0], s: C }, { v: q[1], s: C }]); });
        r.push([]); r.push([{ v: 'Source needed before any calculation', s: { b: 1, color: '9C5700' } }]);
        (e.needs || []).forEach(function (n) { r.push([{ v: n, s: { wrap: 1 } }]); });
      }
      sheets.push({ name: nm, rows: r, cols: [24, 40, 40, 40] });
    });
    return { sheets: sheets };
  }

  function stamp() { var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; }; return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()); }

  function renderSummary(body) {
    var h = window.EngUI.helpers, el = h.el;
    body.appendChild(el('div', 'ec-summary', 'Project Summary: آخر نتيجة من كل تاب بالمعادلة والتعويض والوحدات وحالة مصدر الجدول. التاب ده بيجمع بس، مفيش حسابات جديدة بتتعمل هنا.'));
    var status = el('div', 'ec-hint', '');
    if (!entries.length) {
      body.appendChild(el('div', 'ec-warn', 'مفيش نتائج لسه. شغّل أي حساب في أي تاب وهيظهر هنا تلقائيًا.'));
      return;
    }
    var nFlag = entries.filter(flagged).length;
    body.appendChild(el('div', nFlag ? 'ec-warn' : 'ec-ok', entries.length + ' item(s). ' + (nFlag ? nFlag + ' need source review or are inputs only.' : 'All tables verified_secondary.')));
    entries.forEach(function (e, i) {
      var card = el('div', 'ec-sumcard');
      card.appendChild(el('div', 'ec-sumcard-t', e.label + ': ' + e.title));
      card.appendChild(el('div', 'ec-sumcard-s', e.kind === 'calc' ? (e.res.summary || '') : 'Inputs saved, not calculated. Source required.'));
      card.appendChild(el('div', flagged(e) ? 'ec-warn' : 'ec-ok', statusText(e)));
      card.appendChild(el('div', 'ec-hint', new Date(e.ts).toLocaleString()));
      var row = el('div', 'ec-actions');
      var open = el('button', 'ec-btn ec-btn-sec', 'Open tab'); open.type = 'button';
      open.addEventListener('click', function () { window.EngUI.setTab(e.tab); });
      var rm = el('button', 'ec-btn ec-btn-sec', 'Remove'); rm.type = 'button';
      rm.addEventListener('click', function () { remove(i); window.EngUI.setTab('summary'); });
      row.appendChild(open); row.appendChild(rm); card.appendChild(row);
      body.appendChild(card);
    });
    var act = el('div', 'ec-actions');
    var pdf = el('button', 'ec-btn', 'PDF'); pdf.type = 'button';
    pdf.addEventListener('click', function () {
      if (!window.EngPDF) { status.textContent = 'وحدة PDF غير محملة.'; return; }
      try { status.textContent = 'تم إنشاء الملف: ' + window.EngPDF.download(buildPdfDoc()); } catch (x) { status.textContent = 'تعذر إنشاء PDF: ' + (x && x.message ? x.message : x); }
    });
    var xl = el('button', 'ec-btn', 'Excel'); xl.type = 'button';
    xl.addEventListener('click', function () {
      if (!window.EngXlsx) { status.textContent = 'وحدة Excel غير محملة.'; return; }
      try { status.textContent = 'تم إنشاء الملف: ' + window.EngXlsx.download(buildBook(), 'Ramz-Project-Summary-' + stamp() + '.xlsx'); } catch (x) { status.textContent = 'تعذر إنشاء Excel: ' + (x && x.message ? x.message : x); }
    });
    var clr = el('button', 'ec-btn ec-btn-sec', 'Clear all'); clr.type = 'button';
    clr.addEventListener('click', function () { if (window.confirm('Clear the whole Project Summary?')) { clear(); window.EngUI.setTab('summary'); } });
    act.appendChild(pdf); act.appendChild(xl); act.appendChild(clr);
    body.appendChild(act); body.appendChild(status);
  }

  function register() {
    if (!window.EngUI || typeof window.EngUI.registerTab !== 'function' || !window.EngUI.helpers) return false;
    window.EngUI.registerTab('summary', 'Project Summary', renderSummary);
    return true;
  }
  window.EngProject = { record: record, recordPending: recordPending, list: list, clear: clear, remove: remove, buildPdfDoc: buildPdfDoc, buildBook: buildBook, statusText: statusText };
  if (!register()) { var n = 0, t = setInterval(function () { if (register() || ++n > 60) clearInterval(t); }, 250); }
})();
