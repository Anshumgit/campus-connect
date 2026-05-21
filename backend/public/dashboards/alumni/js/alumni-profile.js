"use strict";

document.addEventListener("DOMContentLoaded", () => {
  loadProfile();
  document.getElementById("saveBtn").addEventListener("click", saveProfile);
});

/* ── LOAD PROFILE ── */
function loadProfile() {
  fetch("/alumni/profile", { credentials: "include" })
    .then(r => r.json())
    .then(data => {
      if (!data) return;
      ["full_name", "graduation_year", "degree", "company", "job_title", "work_location", "linkedin"].forEach(key => {
        const el = document.getElementById(key);
        if (el && data[key]) el.value = data[key];
      });
      syncSidebar();
    })
    .catch(err => console.error("Load profile error:", err));
}

/* ── LIVE SIDEBAR SYNC ── */
function syncSidebar() {
  const name     = document.getElementById("full_name")?.value.trim()       || "";
  const year     = document.getElementById("graduation_year")?.value.trim() || "—";
  const degree   = document.getElementById("degree")?.value.trim()          || "Alumni";
  const company  = document.getElementById("company")?.value.trim()         || "—";
  const location = document.getElementById("work_location")?.value.trim()   || "—";

  const initials = name
    ? name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase()
    : "?";

  setEl("avatarInitial", initials);
  setEl("avatarName",    name    || "Your Name");
  setEl("avatarDegree",  degree);
  setEl("sideYear",      year);
  setEl("sideCompany",   company);
  setEl("sideLocation",  location);
}

/* ── SAVE PROFILE ── */
function saveProfile() {
  const body = {};
  ["full_name", "graduation_year", "degree", "company", "job_title", "work_location", "linkedin"].forEach(k => {
    const el = document.getElementById(k);
    if (el) body[k] = el.value.trim();
  });

  const msgEl = document.getElementById("saveMsg");
  msgEl.className = "save-msg";
  msgEl.innerText = "⏳ Saving…";

  fetch("/alumni/profile/update", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  })
  .then(r => r.json())
  .then(d => {
    console.log("[Profile] save response:", d);
    // Accept success:true OR status:"ok" OR message:"updated" etc.
    const ok = d.success === true || d.status === "ok" || d.status === "success"
               || d.message === "updated" || d.updated === true;
    msgEl.className = "save-msg " + (ok ? "success" : "error");
    msgEl.innerText = ok
      ? "✅ Profile updated successfully!"
      : "❌ " + (d.message || d.error || "Failed to save. Please try again.");
    if (ok) syncSidebar();
  })
  .catch(err => {
    msgEl.className = "save-msg error";
    msgEl.innerText = "❌ Network error — check console";
    console.error("Save profile error:", err);
  });
}

/* ── HELPER ── */
function setEl(id, val) {
  const el = document.getElementById(id);
  if (el) el.innerText = val;
}

/* expose syncSidebar to inline oninput handlers */
window.syncSidebar = syncSidebar;