/* eng-ocr: pure logic around OCR (summary, low-confidence flags, merge, gather wiring, noisy text through the verified extractor). */
'use strict';
var fs = require('fs'), path = require('path');
global.window = {};
require(path.join(__dirname, '../js/eng-tables.js')); require(path.join(__dirname, '../js/eng-calc.js'));
window.EngTables.setData(JSON.parse(fs.readFileSync(path.join(__dirname, '../data/eng-tables.json'), 'utf8')));
require(path.join(__dirname, '../js/eng-aiextract.js')); require(path.join(__dirname, '../js/eng-fileextract.js')); require(path.join(__dirname, '../js/eng-ocr.js'));
var O = window.EngOcr, F = window.EngFileExtract, X = window.EngAiExtract, n = 0, fails = 0;
function ok(name, c, x) { n++; if (!c) { fails++; console.log('FAIL ' + name + (x ? ' :: ' + JSON.stringify(x) : '')); } }
var seed = 99; function rnd() { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }
function pick(a) { return a[Math.floor(rnd() * a.length)]; }

/* assets: every asset is pinned with an sha384 SRI and a versioned URL */
['lib', 'worker', 'coreSimd', 'core', 'lang'].forEach(function (k) { var a = O.ASSETS[k]; ok('asset ' + k + ' sri', /^sha384-[A-Za-z0-9+\/]{64}$/.test(a.sri), a.sri); ok('asset ' + k + ' pinned', /@\d+\.\d+\.\d+/.test(a.url) && /^https:\/\/cdn\.jsdelivr\.net\/npm\//.test(a.url), a.url); });
ok('wasm core ends js', /\.js$/.test(O.ASSETS.coreSimd.url));

/* summarize */
var s = O.summarize({ text: '  Load   55 kW\n\n\n\nLength 80 m ', confidence: 91.4, words: [{ text: '55', confidence: 95 }, { text: '80', confidence: 40 }, { text: 'm', confidence: 30 }, { text: '80', confidence: 41 }] });
ok('sum text', s.text === 'Load 55 kW\n\nLength 80 m', s.text); ok('sum conf', s.conf === 91); ok('sum low digits only, deduped', s.low.length === 1 && s.low[0] === '80', s.low); ok('sum not poor', s.poor === false);
ok('sum empty', O.summarize(null).poor === true && O.summarize({}).text === '');
ok('sum poor conf', O.summarize({ text: 'Load 55 kW and more words', confidence: 40 }).poor === true);
ok('sum tiny text poor', O.summarize({ text: 'ab', confidence: 99 }).poor === true);
ok('sum conf clamp', O.summarize({ text: 'abcdefghij', confidence: 250 }).conf === 100 && O.summarize({ text: 'abcdefghij', confidence: -5 }).conf === 0);
ok('sum conf from words', O.summarize({ text: 'abcdefghij', words: [{ text: 'a', confidence: 80 }, { text: 'b', confidence: 60 }] }).conf === 70);
ok('sum junk words', O.summarize({ text: 'abcdefghij', words: [null, {}, { text: 5 }, { text: '7', confidence: 'x' }] }).low.length === 1);
/* merge */
var m = O.mergePages([{ text: 'p1 55 kW', conf: 90, low: ['55'], poor: false }, null, { text: 'p2 80 m', conf: 70, low: ['55', '80'], poor: false }]);
ok('merge text', /\[page 1\]\np1 55 kW\n\n\[page 2\]\np2 80 m/.test(m.text), m.text); ok('merge conf', m.conf === 80); ok('merge low', m.low.join() === '55,80');
ok('merge single no header', O.mergePages([{ text: 'x 1 A', conf: 90, low: [], poor: false }]).text === 'x 1 A');
ok('merge none', O.mergePages([null, { text: '' }]).poor === true);
/* image types */
[['image/png', 'a'], ['image/jpeg', 'a'], ['image/jpg', 'a'], ['image/webp', 'a'], ['', 'scan.PNG'], ['', 'x.jpeg']].forEach(function (c) { ok('img ok ' + c, O.imgOk(c[0], c[1])); });
[['application/pdf', 'a.pdf'], ['text/plain', 'a.txt'], ['', 'a.xlsx'], ['image/svg+xml', 'a.svg']].forEach(function (c) { ok('img no ' + c, !O.imgOk(c[0], c[1])); });

/* gather wiring with a fake OCR (document is absent in node, so the status line is skipped) */
global.document = { getElementById: function () { return null; } };
var calls = 0, good = { text: 'Load 55 kW\nLength 80 m', conf: 88, low: [], poor: false };
O.imageText = function () { calls++; return Promise.resolve(good); };
var jobs = [];
jobs.push(F.gather([{ name: 'pic.png', mime: 'image/png', b64: 'AAAA' }]).then(function (g) {
  ok('gather image item', g.items.length === 1 && g.items[0].ocr === good && /OCR\) 88%/.test(g.items[0].label) && g.items[0].file === 'pic.png', g); ok('gather image no note', g.notes.length === 0); ok('gather ocr called', calls === 1);
}));
O.imageText = function () { return Promise.resolve({ text: '', conf: 0, low: [], poor: true }); };
jobs.push(F.gather([{ name: 'blank.jpg', mime: 'image/jpeg', b64: 'AAAA' }]).then(function (g) { ok('blank image no item', g.items.length === 0 && g.notes.length === 1, g); }));
O.imageText = function () { return Promise.reject(new Error('lib down')); };
jobs.push(F.gather([{ name: 'x.png', mime: 'image/png', b64: 'AAAA' }]).then(function (g) { ok('ocr failure is a note', g.items.length === 0 && g.notes.length === 1, g); }));
jobs.push(F.gather([{ name: 'a.txt', mime: 'text/plain', b64: Buffer.from('Current: 10 A').toString('base64') }, { name: 'z.zip', mime: 'application/zip', b64: 'AAAA' }]).then(function (g) { ok('txt still works with OCR loaded', g.items.length === 1 && g.notes.length === 1, g); }));

/* noisy OCR text through the verified extractor: wrong reads never become silent values */
var NOISE = [['55 kW', 55], ['55 kVV', null], ['5S kW', null], ['55 KW', 55], ['55kW', 55], ['SS kW', null], ['55 k W', null], ['l20 A', null], ['120 A', 120], ['120 Amps', 120], ['8O m', null], ['80 m', 80], ['80 rn', null], ['4OO V', null], ['400 V', 400], ['4OOV', null]];
var cnt = 0;
for (var i = 0; i < 1500; i++) {
  var c = pick(NOISE), key = /kW|KW|kVV|k W|SS|5S|55/.test(c[0]) && /k|K/.test(c[0]) && !/A|V$/.test(c[0].slice(-1)) ? 'powerKW' : /A|Amps/.test(c[0]) ? 'currentA' : /V/.test(c[0]) ? 'voltageV' : 'lengthM';
  if (/ m$|rn$|O m/.test(c[0])) key = 'lengthM';
  var text = 'scan: ' + c[0] + ' (cable)', r = X.validate(text, { calc: 'cable', fields: (function () { var o = {}; o[key] = { quote: c[0] }; return o; })() });
  cnt++; var got = r.values[key];
  if (c[1] === null) ok('noisy rejected ' + c[0], got === undefined, { got: got, key: key }); else ok('clean read ' + c[0], got !== undefined && Math.abs(got - c[1]) < 1e-9, { got: got, key: key });
}
Promise.all(jobs).then(function () { console.log('eng-ocr-test: ' + n + ' checks, ' + fails + ' failed'); process.exit(fails ? 1 : 0); });
