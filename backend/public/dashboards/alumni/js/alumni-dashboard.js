"use strict";

const AlumniDashboard = (() => {

  function init() {
    loadDashboardData();
  }

  /* ── LOAD DATA ── */
  function loadDashboardData() {
    fetch("/alumni/data", { credentials: "include" })
      .then(r => r.json())
      .then(data => {
        setText("upcomingEvents", data.upcomingEvents || 0);
        setText("noticeCount",    data.notices        || 0);
        setText("jobsPosted",     data.jobsPosted     || 0);

        renderList("eventList",  data.events     || [], e =>
          `<span style="flex-shrink:0;">📅</span>
           <div>
             <div><strong>${esc(e.title)}</strong></div>
             <div class="date">${e.event_date ? e.event_date.slice(0,10) : "—"}</div>
           </div>`
        );
        renderList("noticeList", data.noticeList || [], n =>
          `<span style="flex-shrink:0;">📢</span><div>${esc(n.title)}</div>`
        );

        setGreeting(data.name || "Alumni");
      })
      .catch(err => console.error("[AlumniDash] load error:", err));
  }

  function setGreeting(name) {
    const el = document.getElementById("greetingText");
    if (el) el.innerHTML = `Welcome back, <em>${esc(name)}</em> 👋`;
  }

  function renderList(id, items, rowFn) {
    const el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = items.length
      ? items.map(i => `<li>${rowFn(i)}</li>`).join("")
      : `<li class="item-muted">Nothing to show</li>`;
  }

  /* ── PANELS ── */
  function openPanel(id) {
    ["jobPanel","searchPanel","notifyPanel"].forEach(p => {
      const el = document.getElementById(p);
      if (el) el.classList.remove("open");
    });
    const t = document.getElementById(id);
    if (t) {
      t.classList.add("open");
      setTimeout(() => t.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    }
  }

  function closePanel(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove("open");
  }

  /* ── IMAGE PREVIEW ── */
  function handleImagePreview(event) {
    const file    = event.target.files[0];
    const preview = document.getElementById("posterPreview");
    const label   = document.querySelector("#uploadArea .upload-label");
    if (!file || !preview) return;
    const reader = new FileReader();
    reader.onload = e => {
      preview.src = e.target.result;
      preview.style.display = "block";
      if (label) label.innerHTML = `<strong>${esc(file.name)}</strong> selected ✓`;
    };
    reader.readAsDataURL(file);
  }

  /* ── POST RECRUITMENT ── */
  // Sends JSON — backend uses express.json() middleware
  function postRecruitment() {
    const msgEl     = document.getElementById("jobMsg");
    const companyEl = document.getElementById("jobCompany");
    const titleEl   = document.getElementById("jobTitle");
    const linkEl    = document.getElementById("jobLink");

    const company = companyEl ? companyEl.value.trim() : "";
    const title   = titleEl   ? titleEl.value.trim()   : "";
    const link    = linkEl    ? linkEl.value.trim()    : "";

    if (!company) { showMsg(msgEl, "⚠️ Company name is required.", "var(--rose)"); return; }
    if (!title)   { showMsg(msgEl, "⚠️ Job title is required.",    "var(--rose)"); return; }

    showMsg(msgEl, "⏳ Posting…", "var(--gold)");

    fetch("/alumni/job/post", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        company_name:     company,
        job_title:        title,
        job_description:  title,
        application_link: link
      })
    })
    .then(r => r.json())
    .then(d => {
      if (d.success) {
        showMsg(msgEl, "✅ Recruitment posted successfully!", "var(--teal)");
        if (companyEl) companyEl.value = "";
        if (titleEl)   titleEl.value   = "";
        if (linkEl)    linkEl.value    = "";
        const preview = document.getElementById("posterPreview");
        if (preview) { preview.src = ""; preview.style.display = "none"; }
        const fileEl = document.getElementById("posterFile");
        if (fileEl) fileEl.value = "";
        const lbl = document.querySelector("#uploadArea .upload-label");
        if (lbl) lbl.innerHTML = `<strong>Click to upload</strong> or drag & drop<br><small style="color:var(--muted);font-size:11px;">PNG, JPG, WEBP up to 5MB</small>`;
        const cnt = document.getElementById("jobsPosted");
        if (cnt) cnt.innerText = (parseInt(cnt.innerText)||0) + 1;
        setTimeout(() => closePanel("jobPanel"), 2000);
      } else {
        showMsg(msgEl, "❌ " + (d.message || "Failed to post"), "var(--rose)");
      }
    })
    .catch(err => {
      console.error("[PostJob]", err);
      showMsg(msgEl, "❌ Network error", "var(--rose)");
    });
  }

  /* ── SEARCH STUDENTS ── */
  // hits /alumni/students/search — username aliased as name, uses class_name/current_year/prn
  let _searchTimer = null;

  function searchStudents() {
    clearTimeout(_searchTimer);
    _searchTimer = setTimeout(_doSearch, 300);
  }

  function _doSearch() {
    const q      = (document.getElementById("searchInput") ? document.getElementById("searchInput").value : "").trim();
    const listEl = document.getElementById("searchResults");
    if (!listEl) return;

    if (!q) {
      listEl.innerHTML = `<li style="color:var(--muted);font-size:13px;font-style:italic;">Start typing to search students…</li>`;
      return;
    }

    listEl.innerHTML = `<li style="color:var(--muted);font-size:13px;">Searching…</li>`;

    fetch("/alumni/students/search?q=" + encodeURIComponent(q), { credentials: "include" })
      .then(function(r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then(function(data) {
        var students = Array.isArray(data) ? data
                     : Array.isArray(data.students) ? data.students
                     : [];

        if (!students.length) {
          listEl.innerHTML = `<li style="color:var(--muted);font-size:13px;font-style:italic;">No students found for "<strong>${esc(q)}</strong>"</li>`;
          return;
        }

        listEl.innerHTML = students.map(function(s) {
          var name     = s.name || s.username || "—";
          var initials = name.split(" ").map(function(w){ return w[0]; }).join("").slice(0,2).toUpperCase();
          var dept     = s.class_name || s.department || "—";
          var yr       = s.current_year || s.year || "—";
          var prn      = s.prn ? ' <span style="color:var(--muted);font-size:11px;">· ' + esc(s.prn) + '</span>' : "";
          return '<li><div class="stu-card">' +
            '<div class="stu-avatar">' + esc(initials) + '</div>' +
            '<div class="stu-info">' +
              '<h4>' + esc(name) + prn + '</h4>' +
              '<p>' + esc(String(dept)) + ' · ' + esc(String(yr)) + '</p>' +
            '</div></div></li>';
        }).join("");
      })
      .catch(function(err) {
        console.error("[Search]", err);
        listEl.innerHTML = `<li style="color:var(--rose);font-size:13px;">❌ Search failed: ${esc(err.message)}</li>`;
      });
  }

  /* ── NOTIFY STUDENTS ── */
  function sendNotification() {
    const msgTextEl = document.getElementById("notifyMsg");
    const resultEl  = document.getElementById("notifyResult");
    const message   = msgTextEl ? msgTextEl.value.trim() : "";
    if (!message) { showMsg(resultEl, "⚠️ Enter a message.", "var(--gold)"); return; }

    showMsg(resultEl, "⏳ Sending…", "var(--gold)");

    fetch("/alumni/notify", {
      method: "POST", credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: message, target_role: "student" })
    })
    .then(r => r.json())
    .then(d => {
      if (d.success) {
        showMsg(resultEl, "✅ Sent to " + d.sent + " student" + (d.sent !== 1 ? "s" : "") + "!", "var(--teal)");
        if (msgTextEl) msgTextEl.value = "";
        setTimeout(() => closePanel("notifyPanel"), 2000);
      } else {
        showMsg(resultEl, "❌ Failed to send", "var(--rose)");
      }
    })
    .catch(() => showMsg(resultEl, "❌ Network error", "var(--rose)"));
  }

  /* ── HELPERS ── */
  function setText(id, val) {
    const el = document.getElementById(id);
    if (el) el.innerText = val;
  }

  function showMsg(el, text, color) {
    if (!el) return;
    el.style.color = color;
    el.innerText   = text;
  }

  function esc(str) {
    if (!str) return "";
    return String(str)
      .replace(/&/g,"&amp;").replace(/</g,"&lt;")
      .replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#039;");
  }

  return { init, openPanel, closePanel, postRecruitment, searchStudents, sendNotification, handleImagePreview };
})();

window.openPanel          = AlumniDashboard.openPanel;
window.closePanel         = AlumniDashboard.closePanel;
window.postRecruitment    = AlumniDashboard.postRecruitment;
window.searchStudents     = AlumniDashboard.searchStudents;
window.sendNotification   = AlumniDashboard.sendNotification;
window.handleImagePreview = AlumniDashboard.handleImagePreview;

document.addEventListener("DOMContentLoaded", AlumniDashboard.init);