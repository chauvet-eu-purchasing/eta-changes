/* ETA Changes – Chauvet Europe. Report logic (comparison rules + Excel layout). Works in the browser (globals XLSX, ExcelJS, JSZip) and in Node (passed in). */
var EtaCore = (function () {
  var EXCLUDED_LOC = [4, 104];
  var MINOR_MAX = 7; // 1–7 days later = Minor delay, 8+ = Date delayed
  var C = {
    shipped: 'Shipped, check Incoming Shipments', improved: 'Date improved', minor: 'Minor delay',
    delayed: 'Date delayed', same: 'No change', newpo: 'New PO', received: 'Received',
    noeta: 'ETA missing', missing: 'PO line not in PO file (cancelled?)'
  };
  var ST = { pending: 'Pending - not shipped', transit: 'In transit - shipped', received: 'Received', none: 'Not found' };

  function norm(h) { return h == null ? '' : String(h).trim(); }
  function num(v) { var n = Number(v); return isFinite(n) && v !== '' && v !== null ? n : null; }
  function serial(v) { // Excel serial date (number) or null
    if (v == null || v === '' || v === 0) return null;
    if (typeof v === 'number') return v > 1000 ? Math.floor(v) : null;
    if (v instanceof Date) return Math.floor(v.getTime() / 86400000 + 25569);
    return null;
  }
  function toDate(s) { return s == null ? null : new Date(Math.round((s - 25569) * 86400000)); }
  function fmt(s) { var d = toDate(s); if (!d) return ''; var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + '/' + String(d.getUTCFullYear()).slice(2); }

  // Rows of a sheet as objects keyed by trimmed header; header row = first row (top 15) containing "PO#".
  function sheetObjects(XLSX, ws) {
    var a = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: false });
    var hi = -1;
    for (var i = 0; i < Math.min(15, a.length); i++) if ((a[i] || []).some(function (c) { return norm(c) === 'PO#'; })) { hi = i; break; }
    if (hi < 0) return null;
    var h = a[hi].map(norm), out = [];
    for (var r = hi + 1; r < a.length; r++) {
      var row = a[r]; if (!row) continue;
      var o = {};
      for (var c = 0; c < h.length; c++) if (h[c] && !(h[c] in o)) o[h[c]] = row[c];
      if (norm(o['PO#'])) out.push(o);
    }
    return out;
  }
  function key(o) { return norm(o['PO#']).toUpperCase() + '|' + num(o['Line #']); }

  function readPlan(XLSX, buf) {
    var wb = XLSX.read(buf, { type: 'array', dense: true });
    for (var i = 0; i < wb.SheetNames.length; i++) {
      var rows = sheetObjects(XLSX, wb.Sheets[wb.SheetNames[i]]);
      if (rows && rows.length && 'Exp. Arrival' in rows[0]) return rows;
    }
    throw new Error('No sheet with "PO#" and "Exp. Arrival" columns found in the shipping plan.');
  }
  function readPO(XLSX, buf) {
    var names = ['Pending', 'In Transit', 'Received POs'];
    var wb = XLSX.read(buf, { type: 'array', dense: true, sheets: names });
    var out = {};
    names.forEach(function (n) {
      if (!wb.Sheets[n]) throw new Error('Tab "' + n + '" not found in the purchase order details file.');
      out[n] = sheetObjects(XLSX, wb.Sheets[n]) || [];
    });
    return out;
  }

  // ISO 6346 container number: 3-letter owner code + category letter (U, J or Z) + 6 serial digits + 1 check digit.
  var ISO_VAL = { A: 10, B: 12, C: 13, D: 14, E: 15, F: 16, G: 17, H: 18, I: 19, J: 20, K: 21, L: 23, M: 24, N: 25, O: 26, P: 27, Q: 28,
    R: 29, S: 30, T: 31, U: 32, V: 34, W: 35, X: 36, Y: 37, Z: 38 };
  function isoContainer(v) {
    var s = norm(v).replace(/[\s\-]/g, '').toUpperCase();
    if (!/^[A-Z]{3}[UJZ][0-9]{7}$/.test(s)) return '';
    var sum = 0;
    for (var i = 0; i < 10; i++) { var ch = s.charAt(i); sum += (ISO_VAL[ch] || Number(ch)) * Math.pow(2, i); }
    return (sum % 11) % 10 === Number(s.charAt(10)) ? s : '';
  }

  function remark(status, r) {
    if (status !== ST.transit) return '';
    var m = norm(r['Ship Method']).toUpperCase(), ok = function (v) { v = norm(v); return v && v.toUpperCase() !== 'NA' ? v : ''; };
    if (m === 'SEA') { var c = isoContainer(r['Container #']); return c ? 'Container: ' + c : 'To be advised'; }
    var b = ok(r['BL #']) || ok(r['BL']);
    if (!b) return '';
    return (m === 'AIR' ? 'Tracking: ' : 'Reference: ') + b;
  }

  function build(plan, po) {
    var idx = {};
    [['In Transit', ST.transit], ['Pending', ST.pending], ['Received POs', ST.received]].forEach(function (t) {
      po[t[0]].forEach(function (r) { var k = key(r); if (!idx[k]) idx[k] = { st: t[1], r: r }; });
    });
    var rows = [], seen = {};
    var locOf = function (v) { return num(v); };
    plan.forEach(function (s) {
      var k = key(s); if (seen[k]) return;
      var loc = locOf(s['Location']);
      if (EXCLUDED_LOC.indexOf(loc) >= 0) return;
      seen[k] = 1;
      var pEta = serial(s['Exp. Arrival']), pRdy = serial(s['Revised Ready Date']);
      var hit = idx[k];
      if (!hit) {
        rows.push({ loc: loc, line: num(s['Line #']), po: norm(s['PO#']), item: norm(s['Item Number']), qty: num(s['Qty Ordered']),
          ship: norm(s['Ship Method']), eta: null, pEta: pEta, diff: null, rdy: null, pRdy: pRdy, status: ST.none, remark: '', comment: C.missing });
        return;
      }
      var c = hit.r, eta = serial(c['Exp. Arrival']), diff = (eta != null && pEta != null) ? eta - pEta : null, com, rem = remark(hit.st, c);
      if (hit.st === ST.received) { com = C.received; var rd = serial(c['Receipt Date']); rem = rd ? 'Received ' + fmt(rd) : ''; }
      else if (hit.st === ST.transit) com = C.shipped;
      else if (diff == null) com = C.noeta;
      else com = diff < 0 ? C.improved : diff === 0 ? C.same : diff <= MINOR_MAX ? C.minor : C.delayed;
      rows.push({ loc: num(c['Location']) != null ? num(c['Location']) : loc, line: num(c['Line #']), po: norm(c['PO#']), item: norm(c['Item Number']),
        qty: num(c['Qty Ordered']), ship: norm(c['Ship Method']) || norm(s['Ship Method']), eta: eta, pEta: pEta, diff: diff,
        rdy: serial(c['Revised Ready Date']), pRdy: pRdy, status: hit.st, remark: rem, comment: com });
    });
    po['Pending'].forEach(function (c) {
      var k = key(c), loc = locOf(c['Location']);
      if (seen[k] || norm(c['Destination']).toUpperCase() !== 'EU' || EXCLUDED_LOC.indexOf(loc) >= 0) return;
      seen[k] = 1;
      rows.push({ loc: loc, line: num(c['Line #']), po: norm(c['PO#']), item: norm(c['Item Number']), qty: num(c['Qty Ordered']),
        ship: norm(c['Ship Method']), eta: serial(c['Exp. Arrival']), pEta: null, diff: null, rdy: serial(c['Revised Ready Date']), pRdy: null,
        status: ST.pending, remark: '', comment: C.newpo });
    });
    rows.sort(function (a, b) { return (a.loc || 0) - (b.loc || 0) || (a.item < b.item ? -1 : a.item > b.item ? 1 : 0) || (a.po < b.po ? -1 : 1); });
    return rows;
  }

  function isoWeek(d) {
    var t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    var day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day);
    var y = t.getUTCFullYear(), w = Math.ceil(((t - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7);
    return { week: w, year: y };
  }
  function fileName(d) { var w = isoWeek(d || new Date()); return 'Chauvet EU - ETA changes - W' + (w.week < 10 ? '0' : '') + w.week + ' ' + w.year; }

  var HIDE = [C.same, C.newpo];
  var HEAD = ['Loc.', 'Line', 'PO number', 'ITEMNO.', 'Qty', 'Ship method', 'ETA (expected arrival)', 'Previous ETA (shipping plan)', 'Days +/-',
    'Ready at factory', 'Previous ready date (shipping plan)', 'Status', 'Remarks', 'Comments'];
  var WID = [7, 6, 12, 26, 7, 10, 14, 16, 9, 13, 16, 21, 28, 34];

  async function toXlsx(ExcelJS, JSZip, rows, title, logo) {
    var wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('ETA changes', { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = WID.map(function (w) { return { width: w }; });
    var hr = ws.addRow(HEAD); hr.height = 60;
    hr.eachCell(function (c) {
      c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3864' } };
      c.alignment = { wrapText: true, vertical: 'middle', horizontal: 'center' };
    });
    rows.forEach(function (r) {
      var x = ws.addRow([r.loc, r.line, r.po, r.item, r.qty, r.ship || null, toDate(r.eta), toDate(r.pEta), r.diff, toDate(r.rdy), toDate(r.pRdy), r.status, r.remark || null, r.comment]);
      [7, 8, 10, 11].forEach(function (i) { x.getCell(i).numFmt = 'dd/mm/yy'; });
      x.getCell(9).numFmt = '+0;-0;0';
      [1, 2, 5, 6, 7, 8, 9, 10, 11].forEach(function (i) { x.getCell(i).alignment = { horizontal: 'center' }; });
      x.eachCell({ includeEmpty: true }, function (c) { c.border = { bottom: { style: 'thin', color: { argb: 'FFBFBFBF' } } }; });
      if (HIDE.indexOf(r.comment) >= 0) x.hidden = true;
    });
    var n = rows.length + 1;
    ws.autoFilter = 'A1:N' + n;
    var styles = [['Date delayed', 'FFFFC7CE', 'FF9C0006'], ['Date improved', 'FFC6EFCE', 'FF006100'], ['Minor delay', 'FFFCD5B4', 'FF974706']];
    ['N', 'I'].forEach(function (col) {
      ws.addConditionalFormatting({ ref: col + '2:' + col + n, rules: styles.map(function (s, i) {
        return { type: 'expression', priority: i + 1, formulae: ['$N2="' + s[0] + '"'],
          style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: s[1] } }, font: { color: { argb: s[2] } } } };
      }) });
    });
    if (logo) { // Chauvet logo floating to the right of the table, so no cell moves
      var lid = wb.addImage({ base64: logo, extension: 'png' });
      ws.addImage(lid, { tl: { col: 15, row: 0.15 }, ext: { width: 157, height: 100 } });
    }
    wb.title = title; wb.creator = 'Chauvet Europe – ETA Changes';
    var buf = await wb.xlsx.writeBuffer();
    // Default filter on Comments: everything except "No change" and "New PO".
    var zip = await JSZip.loadAsync(buf), p = 'xl/worksheets/sheet1.xml', xml = await zip.file(p).async('string');
    var esc = function (s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
    var vals = Object.keys(rows.reduce(function (m, r) { if (HIDE.indexOf(r.comment) < 0) m[r.comment] = 1; return m; }, {}));
    var fc = '<filterColumn colId="13"><filters>' + vals.map(function (v) { return '<filter val="' + esc(v) + '"/>'; }).join('') + '</filters></filterColumn>';
    xml = xml.replace(/<autoFilter ref="([^"]+)"\s*\/>/, '<autoFilter ref="$1">' + fc + '</autoFilter>');
    zip.file(p, xml);
    return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  }

  function summary(rows) { var s = {}; rows.forEach(function (r) { s[r.comment] = (s[r.comment] || 0) + 1; }); return s; }

  return { isoContainer: isoContainer, readPlan: readPlan, readPO: readPO, build: build, toXlsx: toXlsx, fileName: fileName, summary: summary, fmt: fmt, C: C, HIDE: HIDE };
})();
if (typeof module !== 'undefined') module.exports = EtaCore;
