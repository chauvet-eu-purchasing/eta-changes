/* eta-changes – page logic. Everything runs in the browser: no file leaves this computer. */
(function () {
  "use strict";
  const VERSION = "1.2 (02-12-2026)";
  const $ = (s) => document.querySelector(s);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined && text !== null) e.textContent = text; return e; };
  $("#version").textContent = "Version " + VERSION;
  $("#howName").textContent = EtaCore.fileName(new Date());
  let LOGO = null; // Chauvet logo for the Excel sheet (base64 PNG)
  fetch("img/chauvet-logo.png").then((r) => r.blob()).then((b) => new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(",")[1]); fr.readAsDataURL(b); })).then((b64) => (LOGO = b64)).catch(() => {});

  const files = { 1: null, 2: null };
  let running = false, url = null;

  // A dropped pair is sorted by name: the shipping plan goes to box 1, the purchase order details to box 2.
  const guess = (f) => /purchase|order.?details/i.test(f.name) ? 2 : /shipping|plan/i.test(f.name) ? 1 : 0;
  function setFile(i, f) {
    if (!f) return;
    files[i] = f;
    $("#name" + i).textContent = f.name;
    $("#drop" + i).classList.add("has");
    $("#run").disabled = !(files[1] && files[2]);
    $("#runHint").textContent = files[1] && files[2] ? "Ready." : "Now choose the other file.";
  }
  function take(list, box) {
    list = [...list].filter((f) => /\.(xlsx|xlsm|xls)$/i.test(f.name));
    if (list.length >= 2) { list.slice(0, 2).forEach((f, k) => setFile(guess(f) || (k + 1), f)); return; }
    if (list.length === 1) setFile(guess(list[0]) || box, list[0]);
  }
  [1, 2].forEach((i) => {
    const d = $("#drop" + i), p = $("#picker" + i);
    d.addEventListener("click", () => { if (!running) p.click(); });
    d.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && !running) { e.preventDefault(); p.click(); } });
    d.addEventListener("dragover", (e) => { e.preventDefault(); d.classList.add("over"); });
    d.addEventListener("dragleave", () => d.classList.remove("over"));
    d.addEventListener("drop", (e) => { e.preventDefault(); d.classList.remove("over"); if (!running) take(e.dataTransfer.files, i); });
    p.addEventListener("change", () => { if (p.files[0]) setFile(i, p.files[0]); p.value = ""; });
  });

  function setStep(n) { document.querySelectorAll("#steps li").forEach((li, k) => { li.classList.toggle("done", k + 1 < n); li.classList.toggle("now", k + 1 === n); }); }
  const pause = () => new Promise((r) => setTimeout(r, 40));

  $("#run").addEventListener("click", async () => {
    if (running || !files[1] || !files[2]) return;
    running = true; $("#err").hidden = true; $("#intro").hidden = true; $("#result").hidden = true; $("#work").hidden = false;
    try {
      setStep(1); await pause();
      const plan = EtaCore.readPlan(XLSX, new Uint8Array(await files[1].arrayBuffer()));
      setStep(2); await pause();
      const po = EtaCore.readPO(XLSX, new Uint8Array(await files[2].arrayBuffer()));
      setStep(3); await pause();
      const rows = EtaCore.build(plan, po);
      setStep(4); await pause();
      const name = EtaCore.fileName(new Date());
      const data = await EtaCore.toXlsx(ExcelJS, JSZip, rows, name, LOGO);
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(new Blob([data], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const a = $("#dl"); a.href = url; a.download = name + ".xlsx";
      setStep(5); show(rows, name, plan.length);
    } catch (e) {
      console.error(e);
      $("#err").textContent = "The report could not be built: " + (e && e.message ? e.message : e) + " Check that file 1 is the EU Shipping Plan and file 2 the EU Purchase Orders Details.";
      $("#err").hidden = false; $("#intro").hidden = false;
    }
    $("#work").hidden = true; $("#againWrap").hidden = false; running = false;
  });

  const CLS = { "Date improved": "imp", "Minor delay": "minor", "Date delayed": "late" };
  function show(rows, name, planCount) {
    const s = EtaCore.summary(rows), C = EtaCore.C, f = EtaCore.fmt;
    const changed = (s[C.improved] || 0) + (s[C.minor] || 0) + (s[C.delayed] || 0);
    $("#vRef").textContent = files[1].name + "  →  " + files[2].name;
    $("#vTitle").textContent = name;
    $("#vSub").textContent = changed + " ETA change" + (changed === 1 ? "" : "s") + ", " + (s[C.shipped] || 0) + " shipped since the plan. " +
      rows.length + " lines in the workbook (" + planCount + " on the shipping plan; locations 4 and 104 left out).";
    const tiles = [[C.improved, "imp"], [C.minor, "minor"], [C.delayed, "late"], [C.shipped, "shp"], [C.received, ""], [C.noeta, ""], [C.missing, ""], [C.same, "off"], [C.newpo, "off"]];
    const facts = $("#facts"); facts.textContent = "";
    tiles.filter((t) => s[t[0]]).forEach((t) => { const d = el("div", "fact " + t[1]); d.append(el("span", "fv", s[t[0]]), el("span", "fl", t[0] + (EtaCore.HIDE.includes(t[0]) ? " (filtered out)" : ""))); facts.append(d); });
    const tb = $("#tb"); tb.textContent = "";
    const vis = rows.filter((r) => !EtaCore.HIDE.includes(r.comment));
    vis.forEach((r) => {
      const tr = el("tr"), k = CLS[r.comment] || "";
      const cells = [[r.loc, "c"], [r.line, "c"], [r.po], [r.item], [r.qty, "c"], [r.ship, "c"], [f(r.eta), "c"], [f(r.pEta), "c"],
        [r.diff == null ? "" : (r.diff > 0 ? "+" : "") + r.diff, "c " + k], [f(r.rdy), "c"], [f(r.pRdy), "c"], [r.status], [r.remark], [r.comment, k]];
      cells.forEach(([v, c]) => tr.append(el("td", c || "", v == null ? "" : v)));
      tb.append(tr);
    });
    $("#changes").hidden = !vis.length;
    $("#result").hidden = false;
  }

  $("#again").addEventListener("click", () => {
    files[1] = files[2] = null;
    [1, 2].forEach((i) => { $("#name" + i).textContent = ""; $("#drop" + i).classList.remove("has"); });
    $("#run").disabled = true; $("#runHint").textContent = "Choose both files. Tip: you can also drop both files at once on either box.";
    $("#result").hidden = true; $("#err").hidden = true; $("#againWrap").hidden = true; $("#intro").hidden = false; setStep(0);
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
})();
