/* Ramz - turns an attached file (xlsx / csv / text PDF / txt) into plain text lines for the chat-to-calculator
   extraction. Code does this, not a model. Spreadsheet cells become "Header: value unit" lines, taking the unit from
   the header, e.g. "Length (m)" with 80 gives "Length: 80 m". A number with no unit in its header stays unitless, so the
   extractor rejects it and asks the user. Scanned PDFs and images have no text layer and are reported as such. */
(function () {
  'use strict';
  var PDFJS = { js: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js', jsSri: 'sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e',
    worker: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js', workerSri: 'sha384-SnzOobpRMLXZ52iJvZm/C0fYw0OQemTXzTjIsdsfMcrCtCEe9qgzxTd3RSklO5x2' };
  var MAX_ROWS = 200, MAX_CHARS = 8000;

  function isNum(v) { return typeof v === 'number' ? isFinite(v) : (typeof v === 'string' && /^-?\d+(?:[.,]\d+)?$/.test(v.trim())); }
  function cs(v) { return v === null || v === undefined ? '' : String(v).trim(); }
  function splitHeader(h) {
    var m = /^(.*?)\s*[\(\[]\s*([^\)\]]+?)\s*[\)\]]\s*$/.exec(h);
    return m && m[1].trim() ? { name: m[1].trim(), unit: m[2].trim() } : { name: h, unit: '' };
  }
  function fmt(v, unit) { var s = cs(v); if (!s) return ''; return (unit && isNum(v)) ? s + ' ' + unit : s; }

  /* aoa: array of rows (arrays of cell values). Returns [{label, text}] */
  function aoaToItems(aoa, sheetName) {
    var rows = (aoa || []).map(function (r) { return (r || []).map(function (c) { return c; }); })
      .filter(function (r) { return r.some(function (c) { return cs(c) !== ''; }); }).slice(0, MAX_ROWS + 5);
    if (!rows.length) return [];
    // header table: a row of >=3 text cells followed by a row with at least one number
    var hi = -1, i;
    for (i = 0; i < rows.length - 1; i++) {
      var strs = rows[i].filter(function (c) { return cs(c) !== '' && !isNum(c); }).length;
      var nums = rows[i + 1].filter(function (c) { return isNum(c); }).length;
      if (strs >= 3 && nums >= 1 && rows[i].filter(function (c) { return isNum(c); }).length === 0) { hi = i; break; }
    }
    var out = [];
    if (hi >= 0) {
      var heads = rows[hi].map(function (h) { return splitHeader(cs(h)); });
      rows.slice(hi + 1, hi + 1 + MAX_ROWS).forEach(function (r, k) {
        var parts = [], label = '';
        heads.forEach(function (h, j) {
          if (!h.name) return; var v = fmt(r[j], h.unit); if (!v) return;
          if (!label && !isNum(r[j])) label = cs(r[j]);
          parts.push(h.name + ': ' + v);
        });
        if (parts.length) out.push({ label: (sheetName ? sheetName + ' / ' : '') + (label || 'row ' + (hi + 2 + k)), text: parts.join('\n') });
      });
      return out;
    }
    // label / value list: text label, value, optional unit text
    var lines = [];
    rows.forEach(function (r) {
      var cells = r.map(cs).filter(function (c) { return c !== ''; });
      if (cells.length < 2 || isNum(r[0])) return;
      var lab = cells[0], val = r.length > 1 ? r[1] : cells[1];
      var unit = (isNum(val) && cs(r[2]) && !isNum(r[2])) ? ' ' + cs(r[2]) : '';
      if (cs(val) === '') return;
      lines.push(lab + ': ' + cs(val) + unit);
    });
    if (lines.length) out.push({ label: sheetName || 'sheet', text: lines.join('\n') });
    return out;
  }

  function fromWb(wb) {
    var items = [];
    if (!wb || !window.XLSX) return items;
    (wb.SheetNames || []).forEach(function (n) {
      var ws = wb.Sheets[n]; if (!ws || !ws['!ref']) return;
      var aoa = window.XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
      items = items.concat(aoaToItems(aoa, n));
    });
    return items.slice(0, MAX_ROWS);
  }

  function loadScript(src, sri) {
    return new Promise(function (res, rej) {
      var sc = document.createElement('script'); sc.src = src; sc.integrity = sri; sc.crossOrigin = 'anonymous';
      sc.onload = res; sc.onerror = function () { rej(new Error('pdf.js not loaded')); }; document.head.appendChild(sc);
    });
  }
  function loadPdfJs() {
    if (window.pdfjsLib && window.pdfjsLib.__ramzReady) return Promise.resolve(window.pdfjsLib);
    return (window.pdfjsLib ? Promise.resolve() : loadScript(PDFJS.js, PDFJS.jsSri)).then(function () {
      return fetch(PDFJS.worker, { integrity: PDFJS.workerSri }).then(function (r) { if (!r.ok) throw new Error('worker not loaded'); return r.blob(); });
    }).then(function (b) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(b); window.pdfjsLib.__ramzReady = true; return window.pdfjsLib;
    });
  }
  function b64ToBytes(b64) { var bin = atob(b64), u = new Uint8Array(bin.length), i; for (i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
  /* resolves {text, pages, scanned} */
  function pdfText(b64) {
    return loadPdfJs().then(function (lib) {
      return lib.getDocument({ data: b64ToBytes(b64) }).promise.then(function (doc) {
        var n = Math.min(doc.numPages, 25), tasks = [], p;
        for (p = 1; p <= n; p++) tasks.push(doc.getPage(p).then(function (pg) { return pg.getTextContent(); }).then(function (tc) {
          return tc.items.map(function (it) { return it.str; }).join(' ');
        }));
        return Promise.all(tasks).then(function (pages) {
          var text = pages.join('\n').replace(/[ \t]+/g, ' ').trim();
          return { text: text, pages: doc.numPages, scanned: text.replace(/\s/g, '').length < 20 };
        });
      });
    });
  }
  function txtText(b64) { try { return new TextDecoder('utf-8').decode(b64ToBytes(b64)); } catch (e) { return ''; } }


  /* OCR on device (EngOcr). Result is always flagged ocr + low confidence; the user reviews the text before extraction. */
  function ocrStatus(msg) {
    var el = document.getElementById('imp-ocr-status');
    if (!msg) { if (el) el.remove(); return; }
    if (!el) { var fc = document.getElementById('finalCard'); if (!fc || !fc.parentNode) return; el = document.createElement('div'); el.id = 'imp-ocr-status'; el.className = 'card imp-chat-flow'; fc.parentNode.insertBefore(el, fc); }
    el.textContent = msg;
  }
  function ocrJob(nm, run, items, notes, suffix) {
    var O = window.EngOcr; if (!O) { notes.push(nm + ': محتاج OCR.'); return Promise.resolve(); }
    ocrStatus('OCR \u00b7 ' + nm + ': \u062c\u0627\u0631\u064a \u0627\u0644\u0642\u0631\u0627\u0621\u0629 \u0639\u0644\u0649 \u062c\u0647\u0627\u0632\u0643 (\u0623\u0648\u0644 \u0645\u0631\u0629 \u0628\u064a\u062d\u0645\u0651\u0644 \u0645\u0644\u0641\u0627\u062a \u0627\u0644\u0642\u0631\u0627\u0621\u0629 \u0648\u0645\u0645\u0643\u0646 \u062a\u0627\u062e\u062f \u062f\u0642\u064a\u0642\u0629)...');
    return run(O, function (st, pr) { ocrStatus('OCR \u00b7 ' + nm + ': ' + st + ' ' + Math.round(pr * 100) + '%'); }).then(function (r) {
      ocrStatus('');
      if (!r || r.poor && !r.text) { notes.push(nm + ': الـ OCR معرفش يقرا نص واضح من الملف.'); return; }
      items.push({ label: nm + suffix + ' ' + r.conf + '%', text: r.text, file: nm, ocr: r });
    }, function () { ocrStatus(''); notes.push(nm + ': الـ OCR فشل (مكتبة القراءة مش متاحة).'); });
  }

  /* files = the app's attached files array. Resolves {items:[{label,text,file}], notes:[string]} */
  function gather(files) {
    var items = [], notes = [], jobs = (files || []).map(function (f) {
      var nm = f.name || 'file';
      if (f.xl && f.wb) { fromWb(f.wb).forEach(function (it) { items.push({ label: it.label, text: it.text, file: nm }); }); return Promise.resolve(); }
      if (/\.(txt|md)$/i.test(nm) && f.b64) { var t = txtText(f.b64).trim(); if (t) items.push({ label: nm, text: t, file: nm }); return Promise.resolve(); }
      if (f.b64 && (/pdf/i.test(f.mime || '') || /\.pdf$/i.test(nm))) {
        return pdfText(f.b64).then(function (r) {
          if (!r.scanned) { items.push({ label: nm + (r.pages > 25 ? ' (first 25 pages)' : ''), text: r.text, file: nm }); return; }
          return ocrJob(nm, function (O, pr) { return O.pdfScanText(f.b64, pr); }, items, notes, ' (scanned PDF, OCR)');
        }, function () { notes.push(nm + ': مقدرتش أقرا الـ PDF.'); });
      }
      if (f.b64 && window.EngOcr && window.EngOcr.imgOk(f.mime, nm)) return ocrJob(nm, function (O, pr) { return O.imageText(f.b64, f.mime, pr); }, items, notes, ' (image, OCR)');
      notes.push(nm + ': نوع الملف ده مش مدعوم للقراءة المباشرة.'); return Promise.resolve();
    });
    return Promise.all(jobs).then(function () { return { items: items, notes: notes }; });
  }

  function capText(t) { return String(t || '').slice(0, MAX_CHARS); }

  /* when a file holds several rows, the user picks which one to calculate */
  function choose(items) {
    if (items.length <= 1) return Promise.resolve(items[0] || null);
    return new Promise(function (resolve) {
      var fc = document.getElementById('finalCard'); if (!fc || !fc.parentNode) { resolve(null); return; }
      var old = document.getElementById('imp-file-pick'); if (old) old.remove();
      var wrap = document.createElement('div'); wrap.id = 'imp-file-pick'; wrap.className = 'card imp-chat-flow';
      var t = document.createElement('div'); t.className = 'imp-chat-t'; t.textContent = 'File: في أكتر من صف أو شيت. اختار الصف اللي عايز تحسبه (واحد في المرة).';
      wrap.appendChild(t);
      items.slice(0, 40).forEach(function (it) {
        var b = document.createElement('button'); b.type = 'button'; b.className = 'imp-chip'; b.textContent = it.label;
        b.addEventListener('click', function () { try { wrap.remove(); } catch (e) {} resolve(it); }); wrap.appendChild(b);
      });
      var sk = document.createElement('button'); sk.type = 'button'; sk.className = 'imp-chip'; sk.textContent = 'Skip: let the AI team answer';
      sk.addEventListener('click', function () { try { wrap.remove(); } catch (e) {} resolve(null); }); wrap.appendChild(sk);
      fc.parentNode.insertBefore(wrap, fc);
    });
  }

  window.EngFileExtract = { aoaToItems: aoaToItems, fromWb: fromWb, pdfText: pdfText, gather: gather, choose: choose, capText: capText, splitHeader: splitHeader, loadPdfJs: loadPdfJs, b64ToBytes: b64ToBytes };
})();
