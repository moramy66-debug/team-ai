/* eng-ocr: free on-device OCR (Tesseract.js) for images and scanned PDFs. Nothing is uploaded: the image stays in the browser.
   OCR is low confidence by nature, so the text is always shown to the user for review and correction BEFORE it goes to the
   extractor, and the extractor's own verify + confirm steps still apply. No digit is "auto-fixed". */
(function () {
  'use strict';
  var CDN = 'https://cdn.jsdelivr.net/npm/';
  var ASSETS = {
    lib: { url: CDN + 'tesseract.js@5.1.1/dist/tesseract.min.js', sri: 'sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F' },
    worker: { url: CDN + 'tesseract.js@5.1.1/dist/worker.min.js', sri: 'sha384-zxn+VqofFzXpH99dUb3fa4ywoSBQJPy6/6oEaJHPlblZXr53a0g1Jl6720vgSzB7' },
    coreSimd: { url: CDN + 'tesseract.js-core@5.1.1/tesseract-core-simd.wasm.js', sri: 'sha384-hNVvIUO5mtxtc6kr3vl1nWCbnph28J6MjWxvsCPoydj5qpEnNw2vaLXQL3UjAgEp' },
    core: { url: CDN + 'tesseract.js-core@5.1.1/tesseract-core.wasm.js', sri: 'sha384-C2bNue2yuUPqLer+YreueDoUKqU+isWdGi7awwKp/1/QVE2tYIXVn6IUxmToMqvy' },
    langDir: CDN + '@tesseract.js-data/eng@1.0.0/4.0.0_best_int',
    lang: { url: CDN + '@tesseract.js-data/eng@1.0.0/4.0.0_best_int/eng.traineddata.gz', sri: 'sha384-JI+fraGAoc5GBGIliuqzHRnP1nJyrukg5ggNSBv/TO+YOVj+6Te6XXQOx7ia10xq' }
  };
  var LOW_WORD = 70, LOW_PAGE = 60, MAX_PAGES = 5, MAX_IMG_PX = 4200;

  /* pure: tesseract result -> {text, conf, low:[words under LOW_WORD that contain a digit or are short tokens], poor} */
  function summarize(data) {
    data = data || {};
    var text = String(data.text || '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    var words = Array.isArray(data.words) ? data.words : [], low = [], seen = {};
    words.forEach(function (w) {
      if (!w || typeof w.text !== 'string') return;
      var c = Number(w.confidence); if (!isFinite(c)) c = 0;
      var t = w.text.trim(); if (!t || seen[t]) return;
      if (c < LOW_WORD && /[0-9]/.test(t)) { seen[t] = 1; low.push(t); }
    });
    var conf = typeof data.confidence === 'number' ? data.confidence : NaN;
    if (!isFinite(conf)) { var ws = words.filter(function (w) { return w && typeof w.text === 'string'; }); conf = ws.length ? ws.reduce(function (s, w) { return s + (Number(w.confidence) || 0); }, 0) / ws.length : 0; }
    conf = Math.max(0, Math.min(100, Math.round(conf)));
    return { text: text, conf: conf, low: low.slice(0, 30), poor: conf < LOW_PAGE || text.replace(/\s/g, '').length < 8 };
  }
  /* pure: merge page results */
  function mergePages(list) {
    var ok = list.filter(function (p) { return p && p.text; });
    if (!ok.length) return { text: '', conf: 0, low: [], poor: true };
    var conf = Math.round(ok.reduce(function (s, p) { return s + p.conf; }, 0) / ok.length), low = [];
    ok.forEach(function (p) { p.low.forEach(function (t) { if (low.indexOf(t) < 0) low.push(t); }); });
    return { text: ok.map(function (p, i) { return (ok.length > 1 ? '[page ' + (i + 1) + ']\n' : '') + p.text; }).join('\n\n'), conf: conf, low: low.slice(0, 30), poor: conf < LOW_PAGE };
  }
  function imgOk(mime, name) { return /^image\/(png|jpe?g|bmp|webp|gif)/i.test(mime || '') || /\.(png|jpe?g|bmp|webp|gif)$/i.test(name || ''); }

  var _lib = null, _worker = null;
  function loadScript(src, sri) {
    return new Promise(function (res, rej) {
      var sc = document.createElement('script'); sc.src = src; sc.integrity = sri; sc.crossOrigin = 'anonymous';
      sc.onload = res; sc.onerror = function () { rej(new Error('OCR library not loaded')); }; document.head.appendChild(sc);
    });
  }
  function fetchBlob(a, suffix) {
    return fetch(a.url, { integrity: a.sri }).then(function (r) { if (!r.ok) throw new Error('OCR asset not loaded'); return r.blob(); })
      .then(function (b) { return URL.createObjectURL(b) + (suffix || ''); });
  }
  function simdOk() { try { return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])); } catch (e) { return false; } }
  function getWorker(progress) {
    if (_worker) return _worker;
    _worker = (window.Tesseract ? Promise.resolve() : loadScript(ASSETS.lib.url, ASSETS.lib.sri)).then(function () {
      return Promise.all([fetchBlob(ASSETS.worker), fetchBlob(simdOk() ? ASSETS.coreSimd : ASSETS.core, '#core.js'),
        fetch(ASSETS.lang.url, { integrity: ASSETS.lang.sri }).then(function (r) { if (!r.ok) throw new Error('OCR language data not loaded'); return r.arrayBuffer(); })]);
    }).then(function (u) {
      return window.Tesseract.createWorker('eng', 1, { workerPath: u[0], corePath: u[1], langPath: ASSETS.langDir, workerBlobURL: false, gzip: true,
        logger: function (m) { if (progress && m && typeof m.progress === 'number') progress(m.status || '', m.progress); } });
    });
    _worker.catch(function () { _worker = null; });
    return _worker;
  }
  function recognize(src, progress) { return getWorker(progress).then(function (w) { return w.recognize(src); }).then(function (r) { return summarize(r && r.data); }); }

  function b64ToBlob(b64, mime) { var bin = atob(b64), u = new Uint8Array(bin.length), i; for (i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type: mime || 'image/png' }); }
  function downscale(blob) {
    return (window.createImageBitmap ? createImageBitmap(blob) : Promise.reject(new Error('no bitmap'))).then(function (bm) {
      var s = Math.min(1, MAX_IMG_PX / Math.max(bm.width, bm.height)); if (s >= 1) return blob;
      var cv = document.createElement('canvas'); cv.width = Math.round(bm.width * s); cv.height = Math.round(bm.height * s);
      cv.getContext('2d').drawImage(bm, 0, 0, cv.width, cv.height);
      return new Promise(function (res) { cv.toBlob(function (b) { res(b || blob); }, 'image/png'); });
    }, function () { return blob; });
  }
  function imageText(b64, mime, progress) { return downscale(b64ToBlob(b64, mime)).then(function (b) { return recognize(b, progress); }); }
  /* scanned PDF: render the first pages with pdf.js, then OCR each */
  function pdfScanText(b64, progress) {
    var F = window.EngFileExtract; if (!F || !F.loadPdfJs) return Promise.reject(new Error('pdf.js not available'));
    return F.loadPdfJs().then(function (lib) {
      return lib.getDocument({ data: F.b64ToBytes(b64) }).promise.then(function (doc) {
        var n = Math.min(doc.numPages, MAX_PAGES), out = [], chain = Promise.resolve();
        for (var p = 1; p <= n; p++) (function (pn) {
          chain = chain.then(function () {
            return doc.getPage(pn).then(function (pg) {
              var base = pg.getViewport({ scale: 1 }), sc = Math.min(2.5, MAX_IMG_PX / Math.max(base.width, base.height)), vp = pg.getViewport({ scale: sc });
              var cv = document.createElement('canvas'); cv.width = Math.floor(vp.width); cv.height = Math.floor(vp.height);
              return pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise.then(function () { return recognize(cv, progress); });
            }).then(function (r) { out.push(r); });
          });
        })(p);
        return chain.then(function () { var m = mergePages(out); m.pages = doc.numPages; m.ocrPages = n; return m; });
      });
    });
  }

  /* review card: OCR text is editable; nothing continues until the user presses Use. resolves edited text or null */
  function review(res, name) {
    return new Promise(function (resolve) {
      var fc = document.getElementById('finalCard'); if (!fc || !fc.parentNode) { resolve(null); return; }
      var old = document.getElementById('imp-ocr-review'); if (old) old.remove();
      var w = document.createElement('div'); w.id = 'imp-ocr-review'; w.className = 'card imp-chat-flow';
      var t = document.createElement('div'); t.className = 'imp-chat-t';
      t.textContent = 'OCR \u00b7 ' + name + ': \u0627\u0644\u0646\u0635 \u0627\u062a\u0642\u0631\u0627 \u0645\u0646 \u0627\u0644\u0635\u0648\u0631\u0629 (low confidence ' + res.conf + '%). \u0631\u0627\u062c\u0639\u0647 \u0648\u0635\u062d\u062d \u0623\u064a \u0623\u0631\u0642\u0627\u0645 \u063a\u0644\u0637 \u0642\u0628\u0644 \u0645\u0627 \u0646\u0643\u0645\u0644.';
      w.appendChild(t);
      if (res.low.length) { var lw = document.createElement('div'); lw.className = 'imp-chat-s'; lw.textContent = 'Low-confidence numbers: ' + res.low.join(' , '); w.appendChild(lw); }
      var ta = document.createElement('textarea'); ta.value = res.text; ta.rows = 8; ta.style.cssText = 'width:100%;font-size:16px;direction:ltr;text-align:left'; w.appendChild(ta);
      var ok = document.createElement('button'); ok.type = 'button'; ok.className = 'imp-chip'; ok.textContent = 'Use this text';
      ok.addEventListener('click', function () { var v = ta.value.trim(); try { w.remove(); } catch (e) {} resolve(v || null); });
      var no = document.createElement('button'); no.type = 'button'; no.className = 'imp-chip'; no.textContent = 'Skip';
      no.addEventListener('click', function () { try { w.remove(); } catch (e) {} resolve(null); });
      w.appendChild(ok); w.appendChild(no); fc.parentNode.insertBefore(w, fc);
    });
  }

  window.EngOcr = { ASSETS: ASSETS, summarize: summarize, mergePages: mergePages, imgOk: imgOk, recognize: recognize, imageText: imageText, pdfScanText: pdfScanText, review: review, LOW_WORD: LOW_WORD, LOW_PAGE: LOW_PAGE, MAX_PAGES: MAX_PAGES };
})();
