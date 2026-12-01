/* Load Estimate: area x density from the DPS-01 table, then demand factor once. Anything not in the table is an assumption and is labeled as one. */
(function () {
  'use strict';
  var TID = 'sec_dps01_load_density_demand';
  function num(x) { return x === undefined || x === null || x === '' ? NaN : Number(x); }
  function r1(x) { return Math.round(x * 10) / 10; }
  function r2(x) { return Math.round(x * 100) / 100; }
  /* Unit-AC share (VA/m2) = Table 19 'with AC' minus 'without AC (district cooling)'. Taken from the user's workbook (SEC Tables sheet), not read from the standard by Ramz: needs_review. C7 176-72, C6 188-76. */
  var UNIT_AC = { C7: 104, C6: 112 };
  function pos(x) { return typeof x === 'number' && isFinite(x) && x > 0; }

  function calculate(inp, tablesApi) {
    var a = tablesApi || window.EngTables, o = inp || {};
    var t = a && a.get ? a.get(TID) : null;
    if (!t) return { ok: false, error: 'الجدول غير موجود في ملف البيانات: ' + TID };
    var rowsIn = o.areas || [];
    if (!rowsIn.length) return { ok: false, error: 'ضيف مساحة واحدة على الأقل.' };
    var steps = [], warnings = [], rows = [], tot = { area: 0, cl: 0, dl: 0 }, tot15 = { cl: 0, dl: 0, dl2: 0 }, anyCustom = false, i;
    var sens = t.sensitivity_edition_2015;
    var A0 = o.assumptions || {}, modeB = A0.acMode === 'B', ruleOn = A0.acRule === 'yes', acInfo = {}, unitOf = [];
    if (modeB) {
      if (A0.acRule !== 'yes' && A0.acRule !== 'no') return { ok: false, error: 'Scenario B: اختار القاعدة (Yes أو No) الأول.' };
      rowsIn.forEach(function (r0, k0) {
        var c0 = String(r0.category || ''), sh0 = c0 === 'custom' ? num(r0.acShareVaM2) : UNIT_AC[c0], a0 = num(r0.areaM2);
        if (!(sh0 >= 0) || !isFinite(sh0)) { unitOf[k0] = NaN; return; }
        unitOf[k0] = a0 * sh0 / 1000;
        var gid = r0.acGroup || ('row' + k0), g0 = acInfo[gid] || (acInfo[gid] = { M: 0, area: 0, E: 0, seenE: false });
        g0.M += unitOf[k0]; g0.area += a0;
        if (r0.centralAcKva !== undefined && r0.centralAcKva !== null && r0.centralAcKva !== '' && !g0.seenE) { g0.E = num(r0.centralAcKva); g0.seenE = true; }
      });
      for (var k1 = 0; k1 < rowsIn.length; k1++) if (isNaN(unitOf[k1])) return { ok: false, error: 'Scenario B: الصف ' + (k1 + 1) + ' (' + (rowsIn[k1].category) + ') مفيش له AC share (VA/m2). اكتبه للـ Custom، أو اختار Scenario A.' };
      Object.keys(acInfo).forEach(function (gid) { var g1 = acInfo[gid]; if (!(g1.E >= 0)) g1.E = 0; g1.applied = ruleOn ? Math.max(g1.E, g1.M) : g1.E; });
    }
    for (i = 0; i < rowsIn.length; i++) {
      var r = rowsIn[i], cat = String(r.category || ''), area = num(r.areaM2), dens, df, src, name = r.label || cat, row15 = null;
      if (!pos(area)) return { ok: false, error: 'المساحة في الصف ' + (i + 1) + ' غير صالحة (' + r.areaM2 + '): لازم تكون أكبر من صفر.' };
      if (cat === 'custom') {
        dens = num(r.densityVaM2); df = num(r.demandFactor);
        if (!pos(dens)) return { ok: false, error: 'Density في الصف ' + (i + 1) + ' لازم تكون أكبر من صفر (VA/m2).' };
        if (!(df > 0 && df <= 1)) return { ok: false, error: 'Demand factor في الصف ' + (i + 1) + ' لازم يكون بين 0 و1.' };
        src = 'assumption (user entered, not from DPS-01)'; anyCustom = true;
      } else {
        var tr = t.rows.filter(function (x) { return x[0] === cat; })[0];
        if (!tr) return { ok: false, error: 'Category غير معروفة (' + cat + '): المتاح C7 أو C6 أو custom.' };
        name = r.label || tr[1]; dens = tr[2]; df = tr[3]; src = 'DPS-01 (2023) Table 19 / Table 20, code ' + cat;
        if (sens && sens.density[cat]) row15 = sens.density[cat];
      }
      var cl = area * dens / 1000, dl, acx = null;
      if (modeB) { var gi0 = acInfo[r.acGroup || ('row' + i)], u0 = unitOf[i], ap = gi0.M > 0 ? gi0.applied * u0 / gi0.M : gi0.applied * area / gi0.area; acx = { unit: u0, applied: ap, entered: gi0.E, minimum: gi0.M, groupApplied: gi0.applied }; cl = cl - u0 + ap; }
      dl = cl * df;
      tot.area += area; tot.cl += cl; tot.dl += dl;
      if (row15) { var c15 = area * row15 / 1000; tot15.cl += c15; tot15.dl += c15 * sens.demand_factor_candidates[0]; tot15.dl2 += c15 * sens.demand_factor_candidates[1]; } else if (sens) { tot15.skip = true; }
      rows.push({ label: name, category: cat, areaM2: area, densityVaM2: dens, demandFactor: df, connectedKva: cl, demandKva: dl, basis: src, heightM: r.heightM, ac: acx });
      if (acx) steps.push({ step: name + ' (' + cat + '): Scenario B central AC', formula: 'CL = area x density / 1000 - unit AC + AC applied', substitution: r2(area * dens / 1000) + ' - ' + r2(acx.unit) + ' + ' + r2(acx.applied), result: 'unit AC = ' + r2(acx.unit) + ' kVA (' + (cat === 'custom' ? 'user-entered share' : UNIT_AC[cat] + ' VA/m2, needs_review') + ') | entered (group) = ' + r2(acx.entered) + ' kVA | group AC minimum = ' + r2(acx.minimum) + ' kVA | AC applied (this line) = ' + r2(acx.applied) + ' kVA | CL = ' + r2(cl) + ' kVA' });
      steps.push({ step: name + ' (' + cat + ')', formula: 'CL = area x density / 1000 ; DL = CL x DF', substitution: area + ' x ' + dens + ' / 1000 = ' + r2(cl) + ' kVA ; ' + r2(cl) + ' x ' + df, result: 'CL = ' + r2(cl) + ' kVA | DL = ' + r2(dl) + ' kVA | ' + src, value: dl, unit: 'kVA' });
    }
    steps.push({ step: 'Total', formula: 'sum of rows (demand factor applied once per row, no extra diversity)', substitution: rows.length + ' rows', result: 'CL = ' + r2(tot.cl) + ' kVA | DL = ' + r2(tot.dl) + ' kVA', value: tot.dl, unit: 'kVA' });
    var ch = [], asm = [], A = o.assumptions || {}, extraCl = 0, extraDl = 0;
    function applyCeil(fn) { rows.forEach(function (x) { var e = fn(x); if (!(e > 0)) return; x.ceilExtraKva = e; x.connectedKva += e; x.demandKva += e * x.demandFactor; extraCl += e; extraDl += e * x.demandFactor; }); }
    var perFloor = rows.some(function (x) { return pos(num(x.heightM)); });
    if (A.ceiling === 'above' && perFloor) {
      var rateF = Number(A.rate) === 30 ? 30 : 24, exF = 0, parts = [];
      rows.forEach(function (x) { var H = num(x.heightM); if (pos(H) && H > 3.5) { var v = x.areaM2 * (H - 3.5); exF += v; parts.push(r2(x.areaM2) + ' x (' + H + ' - 3.5)'); } });
      if (!(exF > 0)) return { ok: false, error: 'Ceiling: مفيش دور ارتفاعه أكبر من 3.5 m. اختار "No" أو اكتب الارتفاع الصح لكل دور.' };
      applyCeil(function (x) { var H = num(x.heightM); return pos(H) && H > 3.5 ? x.areaM2 * (H - 3.5) * rateF / 1000 : 0; });
      ch.push('Ceiling heights per floor (above 3.5 m only): extra ' + rateF + ' VA/m3 of excess volume = ' + r2(extraCl) + ' kVA, added to the connected load of its row, then the row demand factor is applied (DPS-01 Rev-02 2023, sec 2.4 p.25, unofficial copy). The code writes this rule for C1 / C2 only; using it for C7 / C6 is an extension you approved (needs review).');
      steps.push({ step: 'Ceiling above 3.5 m (per floor)', formula: 'extra = sum of area x (H - 3.5) x rate / 1000, floors above 3.5 m only', substitution: parts.join(' + ') + ' , x ' + rateF + ' / 1000', result: r2(extraCl) + ' kVA added to CL, DL gets x row DF = ' + r2(extraDl) + ' kVA', value: extraDl, unit: 'kVA' });
    } else if (A.ceiling === 'above' && pos(num(A.heightM)) && num(A.heightM) > 3.5) {
      var rate = Number(A.rate) === 30 ? 30 : 24, exV = tot.area * (num(A.heightM) - 3.5);
      applyCeil(function (x) { return x.areaM2 * (num(A.heightM) - 3.5) * rate / 1000; });
      ch.push('Ceiling height ' + num(A.heightM) + ' m (above 3.5 m): extra ' + rate + ' VA/m3 of excess volume = ' + r2(extraCl) + ' kVA, added to the connected load of each row, then the row demand factor is applied (' + (rate === 24 ? 'DPS-01 Rev-02 2023 sec 2.4 p.25, unofficial copy' : 'SERA Electricity Service Guide 9th ed. (2025), not checked here') + '). One ceiling height is applied to all rows. The code writes this rule for C1 / C2 only; using it for C7 / C6 is an extension you approved (needs review).');
      steps.push({ step: 'Ceiling above 3.5 m', formula: 'extra = area x (H - 3.5) x rate / 1000', substitution: r2(tot.area) + ' x (' + num(A.heightM) + ' - 3.5) x ' + rate + ' / 1000', result: r2(extraCl) + ' kVA added to CL, DL gets x row DF = ' + r2(extraDl) + ' kVA', value: extraDl, unit: 'kVA' });
    } else if (A.ceiling === 'above') {
      return { ok: false, error: 'Ceiling height لازم يكون أكبر من 3.5 m لما تختار "Yes, above 3.5 m" (القيمة المدخلة: ' + A.heightM + '). اكتب الارتفاع أو اختار "No".' };
    } else if (A.ceiling === 'not_above') ch.push('Ceiling height: not above 3.5 m (no extra load).');
    else asm.push('Ceiling height not chosen: no extra load applied for ceilings over 3.5 m (assumption).');
    if (modeB) {
      ch.push('Scenario B (central AC entered by the user): connected load = density load - unit AC + AC applied. Rule "declared AC below the unit-AC minimum is ignored": ' + (ruleOn ? 'ON (AC applied = larger of the entered AC and the minimum)' : 'OFF (AC applied = exactly what was entered)') + '.');
      asm.push('Scenario B is needs_review: unit-AC shares for C7 (104 VA/m2) and C6 (112 VA/m2) are derived as Table 19 with-AC minus without-AC (the same relation gives the code\'s 81 and 120 VA/m2 for C1/C2, sec 2.4 p.24, unofficial copy); the code does not state them for C7/C6. The code states the minimum-AC rule for C1/C2 only, so using it for C7/C6 is an extension. The minimum is applied per space group (all floors together), not per shop. Ceiling extra is NOT part of the minimum here.');
    }
    if (A.cooling === 'standard') ch.push('Cooling type: standard (the density in the app table).');
    else if (A.cooling === 'winter' || A.cooling === 'district') asm.push('Cooling type chosen: ' + (A.cooling === 'winter' ? 'winter-peak' : 'district cooling') + '. NOT applied: the app has no verified density for it (reviewer-reported values are unverified), so the standard density is used and the result may be overestimated.');
    else asm.push('Cooling type not decided: standard density assumed (assumption). District cooling or winter-peak would give lower values, but their densities are not verified in the app.');
    if (A.special === 'add' && pos(num(A.specialKva))) {
      extraDl += num(A.specialKva); extraCl += num(A.specialKva);
      ch.push('Special loads (lifts, pumps, central plant, kitchen): ' + num(A.specialKva) + ' kVA entered by the user, added as is to connected and demand.');
      steps.push({ step: 'Special loads', formula: 'added as entered', substitution: num(A.specialKva) + ' kVA', result: num(A.specialKva) + ' kVA (user entered)', value: num(A.specialKva), unit: 'kVA' });
    } else if (A.special === 'none') ch.push('Special loads: none declared.');
    else asm.push('Special loads not chosen: none included (assumption).');
    if (A.supply === 'single') ch.push('Supply: single supply point selected, coincidence factor 1.');
    else if (A.supply === 'multiple') asm.push('Several meters chosen: the coincidence factor table was not retrieved, so none is applied (unsourced).');
    else asm.push('Supply points not chosen: single supply point assumed, coincidence factor 1 (assumption).');
    var cats = rows.map(function (x) { return x.category; });
    var T = A.touched || {}, catUser = [], catDef = [];
    var custRows = [];
    rows.forEach(function (x, ix) { if (x.category === 'custom') { custRows.push(x.label); return; } var d = x.label + ' = ' + x.category; (T['c' + (rowsIn[ix].slot || (ix + 1))] ? catUser : catDef).push(d); });
    if (custRows.length) ch.push('Custom rows (' + custRows.join(', ') + '): density and demand factor entered by the user, not from DPS-01.');
    if (catUser.length) ch.push('Category per space: ' + catUser.join('; ') + '.');
    if (catDef.length) asm.push('Category left at the app proposal / default selection: ' + catDef.join('; ') + '. Confirm each space is really that DPS-01 category.');
    var methodNote = 'Method: demand factor source = ' + (anyCustom ? 'DPS-01 (2023) Table 20 for coded rows, user-entered for custom rows.' : 'DPS-01 (2023) Table 20.') + ' Coverage: only C6 (restaurant / cafe) and C7 (offices) are in the app table; other space types need a Custom row.';
    if (A.source) ch.push(A.source);
    if (extraDl) { tot.dl += extraDl; tot.cl += extraCl; steps.push({ step: 'Total with additions', formula: 'DL + additions', substitution: '', result: 'CL = ' + r2(tot.cl) + ' kVA | DL = ' + r2(tot.dl) + ' kVA', value: tot.dl, unit: 'kVA' }); }
    warnings.push(methodNote);
    ch.forEach(function (x) { warnings.push('User entered: ' + x); });
    asm.forEach(function (x) { warnings.push('Default / assumption: ' + x); });
    warnings.push('Not in the DPS-01 table, so never labeled "from the code": the ceiling-height extra, special loads and the coincidence factor. They count only as the choices or assumptions listed above.');
    warnings.push('Demand factor is applied once, from Table 20. No separate diversity factor is stacked on it because no source was given for one.');
    if (anyCustom) warnings.push('Rows marked "assumption" use values the user entered. They are not from DPS-01.');
    var sensTxt = null;
    var partial15 = !!(sens && o.sensitivity && tot15.skip && tot15.cl > 0);
    if (sens && o.sensitivity && tot15.skip && !partial15) warnings.push('2015 sensitivity not shown: no coded row has a 2015 value.');
    if (sens && o.sensitivity && (!tot15.skip || partial15)) {
      sensTxt = 'Sensitivity only (previous edition DPS-01 Rev-02, Sep 2015, needs_review)' + (partial15 ? ', coded rows only, custom rows n/a (no 2015 value)' : '') + ': CL = ' + r2(tot15.cl) + ' kVA, DL = ' + r2(tot15.dl) + ' kVA if DF 0.6 or ' + r2(tot15.dl2) + ' kVA if DF 0.70 (the 2015 demand factor is unconfirmed)';
      warnings.push(sensTxt + '. Do not use for design.');
      steps.push({ step: 'Sensitivity (2015 edition)', formula: 'same method with 2015 densities (offices 220, restaurant 235 VA/m2), DF 0.6 or 0.70 unconfirmed', substitution: 'for comparison only', result: sensTxt, value: tot15.dl, unit: 'kVA' });
    }
    var used = [{ id: TID, source: (a.meta(TID) || {}).source || '', status: (a.meta(TID) || {}).status || 'unknown', title: (a.meta(TID) || {}).title || '' }];
    return { ok: true, rows: rows, totalAreaM2: tot.area, connectedKva: tot.cl, demandKva: tot.dl, sensitivity: sens && o.sensitivity && (!tot15.skip || partial15) ? { partial: partial15, connectedKva: tot15.cl, demandKva: tot15.dl, demandKvaDf070: tot15.dl2 } : null,
      steps: steps, tablesUsed: used, warnings: warnings,
      summary: 'Connected ' + r1(tot.cl) + ' kVA | Demand ' + r1(tot.dl) + ' kVA | Area ' + r1(tot.area) + ' m2 | Source: SEC DPS-01 Rev-02 (Nov 2023), Table 19 pp.26-27 and Table 20 p.29 as reported by a reviewer (other sources say p.30) (secondary copies, not official SEC)' + (anyCustom || asm.length || extraDl ? ' | includes custom rows, additions or default assumptions, see the list' : '') };
  }

  function register() {
    if (!window.EngUI || !window.EngUI.registerTab || !window.EngUI.helpers) return false;
    var h = window.EngUI.helpers;
    window.EngUI.registerTab('loadest', 'Load Estimate', function (body) {
      body.appendChild(h.el('div', 'ec-note', 'التقدير ده بيستخدم جدول SEC DPS-01 (إصدار 2023) المسجل في التطبيق. أي قيمة مش في الجدول بتظهر في التقرير كـ assumption.'));
      if (window.EngAreaImport) window.EngAreaImport.mount(body, h);
      body.appendChild(h.el('div', 'ec-note', 'Or enter the spaces by hand (fallback when there is no file).'));
      var grid = h.el('div', 'ec-grid');
      var cats = [{ value: 'C7', label: 'Offices (C7)', selected: true }, { value: 'C6', label: 'Restaurant / cafe (C6)' }, { value: 'custom', label: 'Custom (assumption)' }];
      [1, 2, 3].forEach(function (n) {
        grid.appendChild(h.createField('le-c' + n, 'Space ' + n + ' - Category', 'select', n === 2 ? [{ value: 'C7', label: 'Offices (C7)' }, { value: 'C6', label: 'Restaurant / cafe (C6)', selected: true }, { value: 'custom', label: 'Custom (assumption)' }] : cats.map(function (c) { return { value: c.value, label: c.label, selected: n === 1 && c.value === 'C7' }; })));
        grid.appendChild(h.createField('le-a' + n, 'Space ' + n + ' - Area (m2)', 'number', ''));
        grid.appendChild(h.createField('le-d' + n, 'Space ' + n + ' - Density VA/m2 (custom only)', 'number', ''));
        grid.appendChild(h.createField('le-f' + n, 'Space ' + n + ' - Demand factor (custom only)', 'number', ''));
      });
      grid.appendChild(h.createField('le-ceil', 'Ceiling height above 3.5 m?', 'select', [{ value: 'undecided', label: 'Not decided (assumption: no extra)', selected: true }, { value: 'not_above', label: 'No, 3.5 m or lower' }, { value: 'above', label: 'Yes, above 3.5 m' }]));
      grid.appendChild(h.createField('le-h', 'Ceiling height (m) - if above', 'number', ''));
      grid.appendChild(h.createField('le-rate', 'Extra load rate - if above', 'select', [{ value: '24', label: '24 VA/m3 (DPS-01 2023)', selected: true }, { value: '30', label: '30 VA/m3 (SERA Electricity Service Guide 9th ed. 2025)' }]));
      grid.appendChild(h.createField('le-cool', 'Cooling type', 'select', [{ value: 'undecided', label: 'Not decided (assumption: standard)', selected: true }, { value: 'standard', label: 'Standard' }, { value: 'winter', label: 'Winter-peak (not in app table)' }, { value: 'district', label: 'District cooling (not in app table)' }]));
      grid.appendChild(h.createField('le-sp', 'Special loads (lifts, pumps, central plant, kitchen)', 'select', [{ value: 'undecided', label: 'Not decided (assumption: none)', selected: true }, { value: 'none', label: 'None' }, { value: 'add', label: 'Add kVA below' }]));
      grid.appendChild(h.createField('le-spk', 'Special loads (kVA) - if add', 'number', ''));
      grid.appendChild(h.createField('le-sup', 'Supply points', 'select', [{ value: 'undecided', label: 'Not decided (assumption: single)', selected: true }, { value: 'single', label: 'Single supply point' }, { value: 'multiple', label: 'Several meters (no factor applied)' }]));
      grid.appendChild(h.createField('le-s', 'Show 2015 edition sensitivity', 'select', [{ value: '0', label: 'No', selected: true }, { value: '1', label: 'Yes' }]));
      body.appendChild(grid);
      var btn = h.el('button', 'ec-btn', 'Calculate Load Estimate'); btn.type = 'button'; body.appendChild(btn);
      var out = h.el('div', 'ec-out'); body.appendChild(out);
      var touched = {};
      [1, 2, 3].forEach(function (n) { var e = document.getElementById('le-c' + n); if (e) e.addEventListener('change', function () { touched['c' + n] = true; }); });
      btn.addEventListener('click', function () {
        out.innerHTML = '';
        h.ensureTables().then(function () {
          var areas = [];
          [1, 2, 3].forEach(function (n) {
            var ar = h.numVal('le-a' + n);
            if (ar === undefined) return;
            areas.push({ slot: n, category: h.val('le-c' + n), areaM2: ar, densityVaM2: h.numVal('le-d' + n), demandFactor: h.numVal('le-f' + n) });
          });
          var res = calculate({ areas: areas, sensitivity: h.val('le-s') === '1', assumptions: { touched: touched, cooling: h.val('le-cool'), ceiling: h.val('le-ceil'), heightM: h.numVal('le-h'), rate: h.val('le-rate'), special: h.val('le-sp'), specialKva: h.numVal('le-spk'), supply: h.val('le-sup') } });
          h.showResult(out, res, 'Load Estimate (SEC DPS-01)');
          if (res.ok) { var st = h.el('div', null); h.renderResultActions(out, st); out.appendChild(st); }
        }).catch(function (e) { out.appendChild(h.el('div', 'ec-err', e.message || 'Calculation error')); });
      });
    });
    return true;
  }

  window.EngLoadEst = { calculate: calculate, register: register };
  if (typeof document !== 'undefined') {
    if (!register()) { var n = 0; var iv = setInterval(function () { if (register() || ++n > 40) clearInterval(iv); }, 100); }
  }
})();
