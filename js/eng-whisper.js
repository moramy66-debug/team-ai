/* Ramz - voice dictation through Groq Whisper (whisper-large-v3) with the browser engine as fallback.
   Tap Voice to start, tap again to stop. The audio is sent to Groq with the user's own Groq key (kept in the app
   settings). The text goes into the task box, the existing review box stays in place, and the engine used is shown.
   Nothing is calculated here. Preference key: ramz-voice-engine ('whisper' default, or 'browser'). */
(function () {
  'use strict';
  var MODEL = 'whisper-large-v3', MAXSEC = 300;
  var PROMPT = 'كابل XLPE ونحاس Cu وألمنيوم Al، قاطع MCB وMCCB، voltage drop، short circuit، transformer، generator، load schedule، kW وkVA وkA وmm2، ثلاث فاز 3-phase.';
  var state = 'idle', rec = null, stream = null, chunks = [], timer = null, lastBlob = null, lastExt = 'webm', fallbackOnce = false, btn = null;
  function $(id) { return document.getElementById(id); }
  function pref() { try { return localStorage.getItem('ramz-voice-engine') || 'whisper'; } catch (e) { return 'whisper'; } }
  function setPref(v) { try { localStorage.setItem('ramz-voice-engine', v); } catch (e) {} }
  function key() { try { var c = JSON.parse(localStorage.getItem('teamai.cfg') || '{}'); return (c.groq && c.groq.key) || ''; } catch (e) { return ''; } }
  function supported() { return !!(window.MediaRecorder && navigator.mediaDevices && navigator.mediaDevices.getUserMedia); }
  function badge(text, retry) {
    var b = $('voiceEngineBadge');
    if (!b) {
      var m = $('mic'); if (!m || !m.parentNode) return;
      b = document.createElement('div'); b.id = 'voiceEngineBadge'; b.className = 'hint'; b.setAttribute('role', 'status'); b.setAttribute('dir', 'auto');
      b.style.cssText = 'margin:6px 0;font-size:13px;';
      m.parentNode.insertAdjacentElement('afterend', b);
    }
    b.textContent = text;
    if (retry) {
      var r = document.createElement('button'); r.type = 'button'; r.className = 'sec'; r.textContent = 'Retry Whisper'; r.style.marginInlineStart = '8px';
      r.addEventListener('click', function () { if (lastBlob) send(lastBlob, lastExt); });
      b.appendChild(r);
    }
  }
  function mime() {
    var c = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
    for (var i = 0; i < c.length; i++) { try { if (MediaRecorder.isTypeSupported(c[i])) return c[i]; } catch (e) {} }
    return '';
  }
  function extOf(m) { return /mp4/.test(m) ? 'm4a' : /ogg/.test(m) ? 'ogg' : 'webm'; }
  function setBtn(t) { if (btn) btn.textContent = t; }
  function fmt(s) { var m = Math.floor(s / 60), r = s % 60; return m + ':' + (r < 10 ? '0' : '') + r; }
  function release() { try { if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} stream = null; clearTimeout(timer); }

  function transcribe(blob, ext, usePrompt) {
    var fd = new FormData();
    fd.append('file', blob, 'voice.' + ext);
    fd.append('model', MODEL); fd.append('language', 'ar'); fd.append('temperature', '0'); fd.append('response_format', 'json');
    if (usePrompt !== false) fd.append('prompt', PROMPT);
    var url = 'https://api.groq.com/openai/v1/audio/transcriptions';
    try { if (typeof proxyRoute === 'function') url = proxyRoute(url); } catch (e) {}
    return fetch(url, { method: 'POST', headers: { authorization: 'Bearer ' + key() }, body: fd }).then(function (r) {
      return r.text().then(function (t) {
        if (!r.ok) { var msg = t; try { msg = JSON.parse(t).error.message; } catch (e) {} var er = new Error('Groq ' + r.status + ': ' + String(msg).slice(0, 160)); er.status = r.status; throw er; }
        var j = {}; try { j = JSON.parse(t); } catch (e) {}
        return clean(String(j.text || ''));
      });
    });
  }
  /* Whisper can echo the prompt or invent filler on silence: drop that instead of passing it on */
  function clean(t) {
    t = t.trim();
    if (!t) return '';
    var core = PROMPT.replace(/[^\u0600-\u06FFA-Za-z0-9]+/g, ' ').trim();
    var tt = t.replace(/[^\u0600-\u06FFA-Za-z0-9]+/g, ' ').trim();
    if (tt === core || (tt.length > 25 && core.indexOf(tt) >= 0)) return '';
    return t;
  }
  function addToTask(text) {
    var ta = $('task'); if (!ta) return;
    ta.value += (ta.value ? ' ' : '') + text; window.__voiceTask = true;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function send(blob, ext, note) {
    state = 'busy'; setBtn('Transcribing...'); badge('Voice engine: Groq Whisper (' + MODEL + '), transcribing...');
    transcribe(blob, ext, true).then(function (text) {
      if (!text) { badge('Voice engine: Groq Whisper. No speech detected, try again closer to the mic.'); return; }
      addToTask(text);
      badge('Voice engine used: Groq Whisper (' + MODEL + '). راجع النص قبل أي حساب.' + (note || ''));
    }).catch(function (e) {
      fallbackOnce = true;
      badge('Groq Whisper failed (' + (e && e.message ? e.message : 'network error') + '). Next tap uses the browser engine, or retry Whisper with the same recording.', true);
    }).then(function () { state = 'idle'; setBtn('Voice'); });
  }
  function start() {
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (s) {
      stream = s; chunks = [];
      var m = mime(); rec = m ? new MediaRecorder(s, { mimeType: m }) : new MediaRecorder(s);
      var ext = extOf(rec.mimeType || m), limitHit = false;
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = function () {
        release();
        var blob = new Blob(chunks, { type: rec.mimeType || m || 'audio/webm' }); rec = null;
        if (blob.size < 800) { state = 'idle'; setBtn('Voice'); badge('Voice engine: Groq Whisper. Recording was empty.'); return; }
        lastBlob = blob; lastExt = ext;
        send(blob, ext, limitHit ? ' التسجيل وقف عند ' + fmt(MAXSEC) + '، لو لسه في كلام اضغط Voice وكمّل.' : '');
      };
      /* timeslice keeps chunks flowing so a crash mid-recording cannot lose everything */
      rec.start(1000); state = 'rec'; setBtn('Stop Voice');
      var t0 = Date.now();
      badge('Voice engine: Groq Whisper. Recording 0:00 / ' + fmt(MAXSEC) + ', tap Stop Voice when you finish.');
      var tick = setInterval(function () {
        if (state !== 'rec') { clearInterval(tick); return; }
        badge('Voice engine: Groq Whisper. Recording ' + fmt(Math.floor((Date.now() - t0) / 1000)) + ' / ' + fmt(MAXSEC) + ', tap Stop Voice when you finish.');
      }, 1000);
      timer = setTimeout(function () { limitHit = true; if (rec && rec.state === 'recording') rec.stop(); }, MAXSEC * 1000);
    }).catch(function (e) {
      state = 'idle'; setBtn('Voice'); fallbackOnce = true;
      badge('Microphone not available (' + (e && e.name ? e.name : 'error') + '). Next tap uses the browser engine.');
    });
  }
  /* true when this tap belongs to Whisper (start, stop or ignore while transcribing) */
  function shouldUse() {
    if (state === 'rec' || state === 'busy') return true;
    if (fallbackOnce) { fallbackOnce = false; return false; }
    return pref() === 'whisper' && !!key() && supported();
  }
  function toggle(b) {
    btn = b || $('mic');
    if (state === 'busy') return;
    if (state === 'rec') { if (rec && rec.state === 'recording') rec.stop(); return; }
    start();
  }

  /* side-by-side test: one recording through Whisper (with and without the term prompt) and the browser engine */
  function openTest() {
    var old = $('voiceTestCard'); if (old) { old.remove(); return; }
    var fc = $('mic'); if (!fc || !fc.parentNode) return;
    var card = document.createElement('div'); card.id = 'voiceTestCard'; card.className = 'card'; card.style.cssText = 'margin:8px 0;padding:12px;';
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    card.innerHTML = '<div class="hint" dir="auto">Voice Test: tap Start, say a sentence with Arabic and English terms, tap Stop. The same recording is read by each engine so you can compare.</div>';
    var go = document.createElement('button'); go.type = 'button'; go.className = 'sec'; go.textContent = 'Start test';
    var out = document.createElement('div'); out.dir = 'auto'; out.style.cssText = 'margin-top:8px;font-size:14px;white-space:pre-wrap;';
    var eng = document.createElement('label'); eng.style.cssText = 'display:block;margin:8px 0;font-size:13px;';
    var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = pref() === 'whisper'; cb.style.marginInlineEnd = '6px';
    cb.addEventListener('change', function () { setPref(cb.checked ? 'whisper' : 'browser'); });
    eng.appendChild(cb); eng.appendChild(document.createTextNode('Use Groq Whisper as the default Voice engine'));
    card.appendChild(go); card.appendChild(eng); card.appendChild(out);
    fc.parentNode.insertAdjacentElement('afterend', card);
    var tr = null, trText = '', mr = null, st = null, ch = [], running = false;
    go.addEventListener('click', function () {
      if (running) { try { if (mr) mr.stop(); if (tr) tr.stop(); } catch (e) {} return; }
      if (!supported()) { out.textContent = 'Recording is not supported in this browser.'; return; }
      navigator.mediaDevices.getUserMedia({ audio: true }).then(function (s) {
        st = s; ch = []; trText = ''; running = true; go.textContent = 'Stop test'; out.textContent = 'Recording...';
        var m = mime(); mr = m ? new MediaRecorder(s, { mimeType: m }) : new MediaRecorder(s);
        var ext = extOf(mr.mimeType || m);
        mr.ondataavailable = function (e) { if (e.data && e.data.size) ch.push(e.data); };
        mr.onstop = function () {
          try { st.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
          running = false; go.textContent = 'Start test'; out.textContent = 'Transcribing...';
          var blob = new Blob(ch, { type: mr.mimeType || m || 'audio/webm' });
          setTimeout(function () {
            var lines = ['Browser engine (ar-EG): ' + (SR ? (trText.trim() || '(nothing recognised)') : 'not available')];
            if (!key()) { lines.push('Groq Whisper: no Groq key saved in Settings.'); out.textContent = lines.join('\n\n'); return; }
            Promise.all([transcribe(blob, ext, true).catch(function (e) { return 'failed: ' + e.message; }), transcribe(blob, ext, false).catch(function (e) { return 'failed: ' + e.message; })]).then(function (r) {
              lines.push('Groq Whisper + term prompt: ' + (r[0] || '(no speech)'));
              lines.push('Groq Whisper, no prompt: ' + (r[1] || '(no speech)'));
              out.textContent = lines.join('\n\n');
            });
          }, 700);
        };
        mr.start();
        if (SR) { try { tr = new SR(); tr.lang = 'ar-EG'; tr.interimResults = false; tr.continuous = true; tr.onresult = function (e) { for (var i = 0; i < e.results.length; i++) { if (!e.results[i].isFinal) continue; var t = String(e.results[i][0].transcript || '').replace(/\s+/g, ' ').trim(); if (!t) continue; trText = trText.trim(); if (!trText) trText = t; else if (t === trText || trText.indexOf(t) === 0) {} else if (t.indexOf(trText) === 0) trText = t; else trText += ' ' + t; } }; tr.onerror = function () {}; tr.start(); } catch (e) { tr = null; } }
      }).catch(function (e) { out.textContent = 'Microphone not available (' + (e && e.name ? e.name : 'error') + ').'; });
    });
  }
  function addTestButton() {
    var m = $('mic'); if (!m || $('micTest') || !m.parentNode) return;
    var b = document.createElement('button'); b.type = 'button'; b.id = 'micTest'; b.className = 'sec'; b.textContent = 'Voice Test';
    b.addEventListener('click', openTest);
    m.insertAdjacentElement('afterend', b);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addTestButton); else setTimeout(addTestButton, 0);
  window.EngWhisper = { shouldUse: shouldUse, toggle: toggle, badge: badge, transcribe: transcribe, clean: clean, getPref: pref, setPref: setPref, PROMPT: PROMPT, MODEL: MODEL, MAXSEC: MAXSEC };
})();
