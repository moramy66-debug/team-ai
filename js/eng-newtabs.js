/* Ramz - four new Eng Calc tabs, STRUCTURE ONLY: Earthing & Lightning, Fire Alarm, Harmonics, Cable Pulling.
   Per the Ramz rule there are no formulas, constants or tables here until the user supplies and approves the
   official source (Saudi code first). Each tab collects the inputs, can save them to the Project Summary, and lists
   exactly which source is still needed. Nothing is calculated. Standard names below are candidates for the user to
   approve, not verified sources, and no clause, page or edition numbers are stated. */
(function () {
  'use strict';
  var TABS = [
    { id: 'earthing', label: 'Earthing & Lightning',
      intro: 'Earthing system design and lightning protection risk. هنا بنجمع المدخلات بس لحد ما المصدر الرسمي يتحدد.',
      fields: [
        ['soil', 'Soil resistivity (ohm.m)', 'number'], ['elec', 'Electrode type', 'select', ['Rod', 'Plate', 'Ring', 'Mesh', 'Other']],
        ['len', 'Electrode length (m)', 'number'], ['n', 'Number of electrodes', 'number'], ['spacing', 'Electrode spacing (m)', 'number'],
        ['ife', 'Earth fault current (kA)', 'number'], ['tclr', 'Fault clearing time (s)', 'number'],
        ['sh', 'Structure height (m)', 'number'], ['sl', 'Structure length (m)', 'number'], ['sw', 'Structure width (m)', 'number'],
        ['use', 'Structure use / occupancy', 'text'], ['ng', 'Ground flash density value and its source', 'text']
      ],
      needs: [
        'Earthing: the Saudi code (for example SBC 401 or the project-approved code, candidate only) and its edition, with the clauses for earth resistance limits and touch/step voltage limits, supplied or approved by you.',
        'Earth electrode resistance and conductor sizing formulas: the standard and equation you approve (IEC, IEEE or SEC, candidates only).',
        'Lightning: the risk assessment standard you approve (IEC 62305 or NFPA 780, candidates only) with its tables (collection area, risk factors, protection level).',
        'Ground flash density for the project location: an official map or data source you approve.'
      ] },
    { id: 'firealarm', label: 'Fire Alarm Battery & Cable',
      intro: 'Fire alarm panel battery capacity and loop cable check. المدخلات بس لحد ما المصدر والمعادلة يتحددوا.',
      fields: [
        ['pstby', 'Panel standby current (A)', 'number'], ['nd', 'Number of detectors / devices on standby', 'number'], ['istd', 'Standby current per device (mA)', 'number'],
        ['ns', 'Number of sounders / strobes', 'number'], ['ial', 'Alarm current per sounder (mA)', 'number'],
        ['tstd', 'Required standby duration (h)', 'number'], ['tal', 'Required alarm duration (min)', 'number'], ['vb', 'Battery voltage (V)', 'number'],
        ['ll', 'Loop / circuit cable length (m)', 'number'], ['cs', 'Cable cross-section (mm2)', 'number'], ['vmin', 'Minimum device operating voltage (V)', 'number']
      ],
      needs: [
        'Required standby and alarm durations: the Saudi Civil Defense requirement or the project specification you approve, with its source.',
        'Battery capacity method: the formula, ageing / derating factors and the standard you approve (NFPA 72 or another, candidate only).',
        'Allowed voltage drop at the end of the circuit: the manufacturer data or standard you approve.',
        'Cable resistance values: the cable table source you approve (the app already has sourced cable tables in Tables, tell me if those can be reused).'
      ] },
    { id: 'harmonics', label: 'Harmonics & K-factor',
      intro: 'Harmonic content and transformer K-factor / derating. المدخلات بس لحد ما المعيار والمعادلة يتحددوا.',
      fields: [
        ['kva', 'Transformer rating (kVA)', 'number'], ['v', 'System voltage (V)', 'number'], ['i1', 'Fundamental current I1 (A)', 'number'],
        ['spec', 'Harmonic spectrum as "order: current in A" pairs, e.g. 5: 12, 7: 8', 'text'],
        ['il', 'Maximum demand current IL (A)', 'number'], ['isc', 'Short-circuit current at PCC (kA)', 'number'], ['src', 'Where the spectrum came from (measurement / datasheet)', 'text']
      ],
      needs: [
        'Harmonic limits: the standard you approve (IEEE 519, IEC 61000 series or the SEC requirement, candidates only) and its limit tables.',
        'K-factor and transformer derating method: the standard and equations you approve (candidates: IEEE C57.110 or IEC 60076-series).',
        'Typical harmonic spectra for load types: only from a datasheet or standard you supply, never typical values from memory.'
      ] },
    { id: 'pulling', label: 'Cable Pulling & Conduit Fill',
      intro: 'Conduit fill and pulling tension. المدخلات بس لحد ما المصدر والمعادلة يتحددوا.',
      fields: [
        ['ctype', 'Raceway type', 'select', ['Conduit', 'Trunking', 'Cable duct', 'Other']], ['cid', 'Raceway internal diameter or area (mm / mm2)', 'text'],
        ['nc', 'Number of cables', 'number'], ['od', 'Cable outer diameter (mm)', 'number'], ['wt', 'Cable weight (kg/m)', 'number'],
        ['len', 'Run length (m)', 'number'], ['bends', 'Number of bends', 'number'], ['bang', 'Total bend angle (deg)', 'number'],
        ['mu', 'Friction coefficient and its source', 'text'], ['mpt', 'Max allowed pulling tension and its source (N)', 'text']
      ],
      needs: [
        'Conduit fill limits: the Saudi code or standard you approve (SBC 401 or IEC 60364, candidates only) with the fill percentage table.',
        'Cable outer diameters: from the manufacturer datasheet you supply for the specific cable.',
        'Pulling tension equations and friction coefficients: the reference or manufacturer guide you approve, never from memory.',
        'Maximum allowed tension and sidewall pressure: the cable manufacturer data.'
      ] }
  ];

  function register() {
    if (!window.EngUI || typeof window.EngUI.registerTab !== 'function' || !window.EngUI.helpers) return false;
    var h = window.EngUI.helpers, el = h.el;
    TABS.forEach(function (T) {
      window.EngUI.registerTab(T.id, T.label, function (body) {
        body.appendChild(el('div', 'ec-summary', T.intro));
        body.appendChild(el('div', 'ec-warn', 'Status: needs_source. مفيش معادلات ولا جداول في التاب ده لحد ما تعتمد المصدر الرسمي. مفيش أرقام بتتحسب هنا.'));
        var g = el('div', 'ec-grid');
        T.fields.forEach(function (f) {
          if (f[2] === 'select') g.appendChild(h.createField('nt-' + T.id + '-' + f[0], f[1], 'select', f[3].map(function (v, i) { return { value: v, label: v, selected: i === 0 }; })));
          else g.appendChild(h.createField('nt-' + T.id + '-' + f[0], f[1], f[2], ''));
        });
        body.appendChild(g);
        var status = el('div', 'ec-status', '');
        var row = el('div', 'ec-actions'), save = el('button', 'ec-btn', 'Save inputs to Project Summary');
        save.type = 'button';
        save.addEventListener('click', function () {
          var rows = [];
          T.fields.forEach(function (f) { var v = h.val('nt-' + T.id + '-' + f[0]); if (v) rows.push([f[1], v]); });
          if (!rows.length) { status.textContent = 'مفيش مدخلات اتكتبت.'; return; }
          if (window.EngProject) { window.EngProject.recordPending(T.id, T.label, rows, T.needs); status.textContent = 'اتحفظت ' + rows.length + ' مدخلات في Project Summary (بدون حساب).'; }
          else status.textContent = 'Project Summary غير محمل.';
        });
        row.appendChild(save); body.appendChild(row); body.appendChild(status);
        body.appendChild(el('div', 'ec-sumcard-t', 'Source needed before this tab can calculate'));
        T.needs.forEach(function (n) { body.appendChild(el('div', 'ec-warn', n)); });
        body.appendChild(el('div', 'ec-hint', 'Standard names are candidates only for you to approve. They are not verified and no clause or table numbers are stated.'));
      });
    });
    return true;
  }
  if (!register()) { var n = 0, t = setInterval(function () { if (register() || ++n > 60) clearInterval(t); }, 250); }
})();
