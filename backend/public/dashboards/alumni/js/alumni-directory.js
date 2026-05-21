"use strict";

let allAlumni = [];

document.addEventListener("DOMContentLoaded", loadDirectory);

function loadDirectory() {
  fetch("/alumni/directory", { credentials: "include" })
    .then(r => r.json())
    .then(alumni => {
      allAlumni = alumni;
      renderAlumni(alumni);
    })
    .catch(err => {
      console.error("Directory load error:", err);
      const el = document.getElementById("alumniGrid");
      if (el) el.innerHTML = `<p style="color:var(--muted);padding:20px 0;">Failed to load directory.</p>`;
    });
}

function renderAlumni(alumni) {
  const el = document.getElementById("alumniGrid");
  if (!el) return;

  if (!alumni.length) {
    el.innerHTML = `
      <div style="grid-column:1/-1;">
        <div class="empty-msg">
          <span>🎓</span>
          No alumni profiles found.
        </div>
      </div>`;
    return;
  }

  el.innerHTML = alumni.map(a => `
    <div class="alumni-card">
      <div class="card-avatar">${(a.full_name || "?")[0].toUpperCase()}</div>
      <div class="card-name">${esc(a.full_name || "Unknown")}</div>
      <div class="card-degree">
        ${esc(a.degree || "")}${a.graduation_year ? " · " + a.graduation_year : ""}
      </div>
      ${a.company
        ? `<div class="card-company">${esc(a.company)}</div>`
        : ""}
      ${a.job_title
        ? `<div class="card-title">${esc(a.job_title)}</div>`
        : ""}
      ${a.work_location
        ? `<div class="card-location">📍 ${esc(a.work_location)}</div>`
        : ""}
      ${a.linkedin
        ? `<a href="${esc(a.linkedin)}" target="_blank" rel="noopener noreferrer" class="connect-btn">Connect →</a>`
        : ""}
    </div>
  `).join("");
}

function filterAlumni() {
  const q = (document.getElementById("searchInput")?.value || "").toLowerCase();

  const filtered = allAlumni.filter(a =>
    (a.full_name  || "").toLowerCase().includes(q) ||
    (a.company    || "").toLowerCase().includes(q) ||
    (a.degree     || "").toLowerCase().includes(q) ||
    (a.job_title  || "").toLowerCase().includes(q)
  );

  renderAlumni(filtered);
}

function esc(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}