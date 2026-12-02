/* Access screen: Chauvet work email + team password, with "Remember me". */
(function () {
  "use strict";
  const C = window.ACCESS_CONFIG, SALT = "chauvet-douanecontrole-v1", KEY = "eta-changes-access", MAILKEY = "eta-changes-email";
  const $ = (s) => document.querySelector(s);
  async function sha(text) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  function unlock(email) {
    document.body.classList.remove("locked");
    $("#gate").hidden = true; $("#app").hidden = false;
    $("#who").textContent = email;
  }
  function valid(raw) {
    try { const v = JSON.parse(raw || "null"); if (v && v.h === C.passwordHash && v.until > Date.now() && C.allowedDomain.test(v.email)) return v.email; } catch (e) {}
    return null;
  }
  function saved() { // remembered on this computer, or signed in during this browser session
    let a = null, b = null;
    try { a = valid(localStorage.getItem(KEY)); } catch (e) {}
    try { b = valid(sessionStorage.getItem(KEY)); } catch (e) {}
    return a || b;
  }
  const s = saved(); if (s) unlock(s);
  try { const m = localStorage.getItem(MAILKEY); if (m) $("#gEmail").value = m; } catch (e) {}
  // The browser saves the password as "<email> (ETA Changes)", apart from the Customs Checker password.
  const tag = () => { const v = $("#gEmail").value.trim(); $("#gUser").value = v ? v + " (ETA Changes)" : ""; };
  $("#gEmail").addEventListener("input", tag); tag();
  $("#gShow").addEventListener("click", () => { const p = $("#gPass"), show = p.type === "password"; p.type = show ? "text" : "password"; $("#gShow").textContent = show ? "hide" : "show"; });
  const emailOk = () => C.allowedDomain.test($("#gEmail").value.trim());
  $("#gForm").addEventListener("submit", async (e) => {
    e.preventDefault(); tag();
    const email = $("#gEmail").value.trim(), msg = $("#gMsg"), remember = $("#gRemember").checked;
    if (!emailOk()) { msg.textContent = "Please use your Chauvet email address (…@chauvetlighting.com or …@chauvetlighting.eu)."; return; }
    const typed = await sha(SALT + $("#gPass").value);
    if (typed !== C.passwordHash) {
      // The browser may still hold an old config.js (GitHub Pages lets it keep files for 10 minutes):
      // fetch the newest password code from the site before refusing.
      try {
        const t = await (await fetch("config.js?nc=" + Date.now(), { cache: "no-store" })).text();
        const m = t.match(/passwordHash:\s*"([0-9a-f]{64})"/i);
        if (m && m[1].toLowerCase() !== C.passwordHash) C.passwordHash = m[1].toLowerCase();
      } catch (e3) {}
    }
    if (typed !== C.passwordHash) { msg.textContent = "The password is not correct. Your browser may have filled in the Customs Checker password: clear the field and type the ETA Changes password (click 'show' to check it). No password yet? Use 'Request access' below."; return; }
    const rec = JSON.stringify({ email, h: C.passwordHash, until: Date.now() + (remember ? C.rememberDays * 864e5 : 864e5) });
    try {
      if (remember) { localStorage.setItem(KEY, rec); localStorage.setItem(MAILKEY, email); }
      else { localStorage.removeItem(KEY); sessionStorage.setItem(KEY, rec); }
    } catch (e2) {}
    msg.textContent = ""; unlock(email);
  });
  $("#logout").addEventListener("click", () => {
    try { localStorage.removeItem(KEY); sessionStorage.removeItem(KEY); } catch (e) {}
    location.reload();
  });
})();
