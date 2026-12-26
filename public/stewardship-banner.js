// Stewardship §3 banner (draft policy, not adopted): shows the date of the last curator action once it is 30+ days old.
// Reads /api/manifest (domains.stewardship.banner), written with textContent only. Shows nothing when there is no banner
// or the manifest cannot be read: absence is never assumed from a failed read.
(() => {
  fetch("/api/manifest", { headers: { accept: "application/json" } })
    .then((r) => (r.ok ? r.json() : null))
    .then((m) => {
      const text = m && m.domains && m.domains.stewardship && m.domains.stewardship.banner;
      if (!text) return;
      const b = document.createElement("div");
      b.setAttribute("role", "status");
      b.className = "stewardship-banner";
      b.style.cssText = "background:#ebe7dc;border-bottom:2px solid #8a6a12;padding:10px 24px;font:15px/1.45 Georgia,serif;color:#0a0a0a;";
      b.textContent = text;
      document.body.insertBefore(b, document.body.firstChild);
    })
    .catch(() => {});
})();
