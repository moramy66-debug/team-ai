/* eng-voice: spoken-text cleanup and the voice-to-extraction path (no live speech or model). */
'use strict';
var fs = require('fs'), path = require('path'), assert = require('assert');
global.window = {};
require(path.join(__dirname, '../js/eng-tables.js')); require(path.join(__dirname, '../js/eng-calc.js'));
window.EngTables.setData(JSON.parse(fs.readFileSync(path.join(__dirname, '../data/eng-tables.json'), 'utf8')));
require(path.join(__dirname, '../js/eng-crosscheck.js')); require(path.join(__dirname, '../js/eng-aiextract.js')); require(path.join(__dirname, '../js/eng-voice.js')); require(path.join(__dirname, '../js/eng-chatcalc.js'));
var V = window.EngVoice, X = window.EngAiExtract, C = window.EngChatCalc, n = 0, fails = 0;
function eq(name, got, want) { n++; if (got !== want && !(typeof want === 'number' && Math.abs(got - want) < 1e-9)) { fails++; console.log('FAIL ' + name + ' got ' + JSON.stringify(got) + ' want ' + JSON.stringify(want)); } }
var seed = 99; function rnd() { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }
function pick(a) { return a[Math.floor(rnd() * a.length)]; }
var AR = function (s) { return String(s).replace(/\d/g, function (d) { return String.fromCharCode(0x0660 + Number(d)); }); };

/* 1. cleanup rules */
[['\u0643\u064a\u0628\u0644 \u0661\u0662\u0660 \u0623\u0645\u0628\u064a\u0631', '\u0643\u0627\u0628\u0644 120 \u0623\u0645\u0628\u064a\u0631'],
 ['\u0627\u0643\u0633 \u0627\u0644 \u0628\u064a \u0627\u064a', 'XLPE'], ['\u0625\u0643\u0633 \u0625\u0644 \u0628\u064a \u0625\u064a', 'XLPE'], ['\u0628\u064a \u0641\u064a \u0633\u064a', 'PVC'], ['\u0627\u0645 \u0633\u064a \u0633\u064a \u0628\u064a', 'MCCB'], ['\u0627\u0645 \u0633\u064a \u0628\u064a', 'MCB'],
 ['\u062a\u0644\u0627\u062a\u0629 \u0641\u0627\u0632', '3 \u0641\u0627\u0632'], ['\u062b\u0644\u0627\u062b\u0629 \u0641\u0627\u0632', '3 \u0641\u0627\u0632'], ['\u0643\u064a\u0644\u0648 \u0641\u0648\u0644\u062a \u0623\u0645\u0628\u064a\u0631', 'kVA'], ['\u0663\u066b\u0665 \u0645\u062a\u0631', '3.5 \u0645\u062a\u0631'], ['\u0661\u066c\u0662\u0660\u0660 \u0645\u062a\u0631', '1,200 \u0645\u062a\u0631'],
 ['  \u0643\u0627\u0628\u0644   \u0662\u0665  \u0645\u0645 \u0645\u0631\u0628\u0639 ', '\u0643\u0627\u0628\u0644 25 mm2'], ['', ''], [null, '']].forEach(function (c, i) { eq('clean ' + i, V.normalizeSpoken(c[0]), c[1]); });
/* cleanup never invents a number */
['\u0643\u0627\u0628\u0644 \u0645\u0646 \u063a\u064a\u0631 \u0623\u0631\u0642\u0627\u0645', 'hello'].forEach(function (t, i) { eq('no digits invented ' + i, /\d/.test(V.normalizeSpoken(t)), false); });

/* 2. dictated text -> detect -> verified extraction (fake model returns quotes from the cleaned text) */
for (var i = 0; i < 300; i++) {
  var A = pick([32, 63, 100, 120, 250, 400]), L = pick([10, 25, 80, 150, 300]), ph = pick([['\u062a\u0644\u0627\u062a\u0629 \u0641\u0627\u0632', '3'], ['\u062b\u0644\u0627\u062b\u0629 \u0641\u0627\u0632', '3']]), ins = pick([['\u0627\u0643\u0633 \u0627\u0644 \u0628\u064a \u0627\u064a', 'XLPE'], ['\u0628\u064a \u0641\u064a \u0633\u064a', 'PVC']]);
  var spoken = pick(['\u0643\u064a\u0628\u0644 ', '\u0627\u062e\u062a\u0627\u0631 \u0643\u0627\u0628\u0644 ']) + AR(A) + ' \u0623\u0645\u0628\u064a\u0631 ' + ph[0] + ' \u0627\u0644\u0637\u0648\u0644 ' + AR(L) + ' \u0645\u062a\u0631 ' + ins[0] + ' \u0646\u062d\u0627\u0633';
  var clean = V.normalizeSpoken(spoken);
  eq('voice detect ' + i, C.detect(clean), 'cable');
  var raw = { calc: 'cable', fields: { currentA: { quote: A + ' \u0623\u0645\u0628\u064a\u0631' }, phases: { quote: '3 \u0641\u0627\u0632' }, lengthM: { quote: L + ' \u0645\u062a\u0631' }, insulation: { quote: ins[1] }, conductor: { quote: '\u0646\u062d\u0627\u0633' } } };
  var r = X.validate(clean, raw);
  eq('voice cur ' + i, r.values.currentA, A); eq('voice ph ' + i, r.values.phases, '3'); eq('voice len ' + i, r.values.lengthM, L); eq('voice ins ' + i, r.values.insulation, ins[1]); eq('voice cond ' + i, r.values.conductor, 'Cu'); eq('voice none rejected ' + i, r.rejected.length, 0);
  // a mis-heard number that the user did not correct is still just the number in the text: the review step is what protects it.
  // a quote that is not in the confirmed text is rejected
  var bad = X.validate(clean, { calc: 'cable', fields: { currentA: { quote: (A + 7) + ' \u0623\u0645\u0628\u064a\u0631' } } }); eq('voice hostile ' + i, bad.values.currentA, undefined);
}
/* spoken kVA must not become kW */
var kv = X.validate(V.normalizeSpoken('\u0645\u0648\u0644\u062f 300 \u0643\u064a\u0644\u0648 \u0641\u0648\u0644\u062a \u0623\u0645\u0628\u064a\u0631'), { calc: 'generator', fields: { continuousKw: { quote: '300 kVA' } } });
eq('spoken kVA rejected', kv.values.continuousKw, undefined); eq('spoken kVA reason', kv.rejected[0].why, 'kva');
/* flow without voice flag goes straight to the normal path (no review step, no DOM needed) */
window.__voiceTask = false; var p = C.flow('hello'); eq('flow returns a promise', typeof p.then, 'function');
p.then(function (v) { eq('flow null for non calc', v, null); console.log(n + ' checks, ' + fails + ' failed'); if (fails) process.exit(1); console.log('ALL VOICE TESTS PASSED'); });
