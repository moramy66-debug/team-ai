/* Ramz - voice dictation helper for the chat-to-calculator flow.
   Speech recognition (browser, free) is error prone for technical terms and number words. Before anything is
   extracted, the dictated text is cleaned by fixed rules (spoken terms, Arabic digits), shown to the user in an
   editable box, and only the text the user confirms goes on. Nothing is calculated here. */
(function () {
  'use strict';
  var ALIASES = [
    [/\u0643\u064a\u0644\u0648 \u0641\u0648\u0644\u062a \u0623\u0645\u0628\u064a\u0631|\u0643\u064a\u0644\u0648 \u0641\u0648\u0644\u062a \u0627\u0645\u0628\u064a\u0631/g, 'kVA'],
    [/\u0625?\u0627?\u0643\u0633 \u0625?\u0627?\u0644 \u0628\u064a \u0625?\u0627?\u064a|\u0627\u0643\u0633 \u0627\u0644 \u0628\u064a \u0627\u064a|\u0625\u0643\u0633 \u0625\u0644 \u0628\u064a \u0625\u064a/g, 'XLPE'],
    [/\u0628\u064a \u0641\u064a \u0633\u064a/g, 'PVC'],
    [/\u0627\u0645 \u0633\u064a \u0633\u064a \u0628\u064a|\u0625\u0645 \u0633\u064a \u0633\u064a \u0628\u064a/g, 'MCCB'],
    [/\u0627\u0645 \u0633\u064a \u0628\u064a|\u0625\u0645 \u0633\u064a \u0628\u064a/g, 'MCB'],
    [/\u0643\u064a\u0628\u0644|\u0643\u064a\u0628\u0648\u0644|\u0643\u0627\u0628\u0644\u0627\u062a?/g, function (m) { return m === '\u0643\u0627\u0628\u0644\u0627\u062a' ? m : '\u0643\u0627\u0628\u0644'; }],
    [/(?:\u062a\u0644\u0627\u062a\u0629|\u062b\u0644\u0627\u062b\u0629|\u062a\u0644\u0627\u062a|\u062b\u0644\u0627\u062b) (\u0641\u0627\u0632)/g, '3 $1'],
    [/\u0645\u0644\u064a \u0645\u062a\u0631 \u0645\u0631\u0628\u0639|\u0645\u0644\u0645 \u0645\u0631\u0628\u0639|\u0645\u0645 \u0645\u0631\u0628\u0639/g, 'mm2']
  ];
  function normalizeSpoken(t) {
    var x = String(t == null ? '' : t);
    if (window.EngAiExtract) x = window.EngAiExtract.normDigits(x); // Arabic-Indic digits and separators
    ALIASES.forEach(function (a) { x = x.replace(a[0], a[1]); });
    return x.replace(/\s+/g, ' ').trim();
  }
  /* editable review card; resolves with the confirmed text, or null when skipped */
  function review(text) {
    return new Promise(function (resolve) {
      var fc = document.getElementById('finalCard');
      if (!fc || !fc.parentNode) { resolve(normalizeSpoken(text)); return; }
      var old = document.getElementById('imp-voice-review'); if (old) old.remove();
      var wrap = document.createElement('div'); wrap.id = 'imp-voice-review'; wrap.className = 'card imp-chat-flow';
      var t = document.createElement('div'); t.className = 'imp-chat-t';
      t.textContent = 'Voice: راجع النص اللي اتسمع وعدّله لو في خطأ (أرقام، وحدات، مصطلحات). مفيش حاجة هتتحسب قبل ما تأكد.';
      var ta = document.createElement('textarea'); ta.className = 'ec-input'; ta.dir = 'rtl'; ta.rows = 3; ta.style.width = '100%'; ta.style.fontSize = '16px';
      ta.setAttribute('aria-label', 'Voice transcript'); ta.value = normalizeSpoken(text);
      var ok = document.createElement('button'); ok.type = 'button'; ok.className = 'ec-btn'; ok.textContent = 'Use this text';
      var sk = document.createElement('button'); sk.type = 'button'; sk.className = 'imp-chip'; sk.textContent = 'Skip: let the AI team answer';
      function end(v) { try { wrap.remove(); } catch (e) {} resolve(v); }
      ok.addEventListener('click', function () { end(ta.value.trim() || null); });
      sk.addEventListener('click', function () { end(null); });
      wrap.appendChild(t); wrap.appendChild(ta); wrap.appendChild(ok); wrap.appendChild(sk);
      fc.parentNode.insertBefore(wrap, fc);
      setTimeout(function () { try { wrap.scrollIntoView({ block: 'start' }); } catch (e) {} }, 300);
    });
  }
  window.EngVoice = { normalizeSpoken: normalizeSpoken, review: review };
})();
