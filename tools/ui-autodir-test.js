'use strict';
global.window = {}; require('../js/ui-autodir.js');
var D = window.UiAutoDir.dirFor, n = 0, f = 0;
function eq(name, got, want) { n++; if (got !== want) { f++; console.log('FAIL ' + name + ' got ' + got + ' want ' + want); } }
[['Ib = I (\u0645\u062f\u062e\u0644)', 'ltr'], ['Voltage Drop \u0647\u0646\u0627 \u0645\u062d\u0633\u0648\u0628 \u0645\u0646 Resistance \u0648 Reactance \u0627\u0644\u062c\u062f\u0648\u0644 \u0645\u062a\u0627\u062d', 'rtl'],
 ['Cross-section: 10 mm2 | Breaker: 63 A | Iz = 68.2 A', 'ltr'], ['\u0644\u0645 \u062a\u064f\u062d\u0633\u0628 \u0634\u0631\u0648\u0637 short-circuit (I2t) \u0648\u0644\u0627 \u0637\u0631\u064a\u0642\u0629 \u0627\u0644\u062a\u0631\u0643\u064a\u0628', 'rtl'],
 ['123.45', ''], ['', ''], [null, ''], ['\u0627\u0644\u062e\u0637\u0648\u0629', 'rtl'], ['Design Current Ib', 'ltr'], ['400 V', 'ltr'], ['\u0661\u0662\u0663 \u0623\u0645\u0628\u064a\u0631', 'rtl']].forEach(function (c) { eq('dir <' + c[0] + '>', D(c[0]), c[1]); });
console.log('ui-autodir-test: ' + n + ' checks, ' + f + ' failed'); process.exit(f ? 1 : 0);
