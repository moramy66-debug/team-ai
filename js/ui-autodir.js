/* ui-autodir: each Arabic/English text block gets the direction of its majority language (by words), so Arabic notes with
   English technical terms read right-to-left and formulas like "Ib = I" read left-to-right. Display only, never touches values. */
(function () {
  'use strict';
  var AR = /[\u0600-\u06FF\u0750-\u077F]/, LAT = /[A-Za-z]/;
  /* returns 'rtl' | 'ltr' | '' (no letters: leave as is) */
  function dirFor(text) {
    var words = String(text || '').split(/\s+/), a = 0, l = 0, i, w;
    for (i = 0; i < words.length; i++) { w = words[i]; if (AR.test(w)) a++; else if (LAT.test(w)) l++; }
    if (!a && !l) return '';
    return a >= l && a > 0 ? 'rtl' : 'ltr';
  }
  var SEL = '.ec-modal .ec-warn,.ec-modal .ec-err,.ec-modal .ec-summary,.ec-modal .ec-cx,.ec-modal .ec-ok,.ec-modal .ec-table td,.ec-modal .ec-table th,.ec-modal li,.ec-modal p,.ec-modal .hint,.imp-chat-flow div,.imp-chat-flow li,.imp-chat-flow p,section.card > label,section.card > .hint,section.card > p,.ch span';
  var timer = null, busy = false;
  function apply(root) {
    if (typeof document === 'undefined') return;
    busy = true;
    try {
      var list = (root || document).querySelectorAll(SEL), i, el, d, key;
      for (i = 0; i < list.length; i++) {
        el = list[i]; if (el.children.length > 8 || el.querySelector('input,select,textarea,button')) continue;
        key = el.textContent; if (el.__adTxt === key) continue; el.__adTxt = key;
        d = dirFor(key); if (d) { el.style.direction = d; el.style.textAlign = 'start'; }
      }
    } catch (e) {}
    busy = false;
  }
  function schedule() { if (busy || timer) return; timer = setTimeout(function () { timer = null; apply(); }, 60); }
  if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
    var start = function () { apply(); new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, characterData: true }); };
    if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  }
  if (typeof window !== 'undefined') window.UiAutoDir = { dirFor: dirFor, apply: apply };
})();
