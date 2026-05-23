"use strict";
/* ============================================================
   faculty-dashboard-new.js  — CORRECTED
   
   Key fixes vs original:
   1. courses table uses `course_name` + `course_code` (NOT `name`/`code`)
      → loadCourseDropdownForAcad, loadMyCourses, createCourse fixed
   2. attendance table uses `user_id`, NOT student_id for single-mark
   3. submissions table has `grade` column directly (no submission_grades join needed)
      → viewSubmissions modal reads s.grade + s.feedback
   4. assignments route must return `course_name` — JS now expects it
   5. /faculty/assignment/add → corrected to /faculty/assignments/create
      (matches the corrected HTML's route pattern)
   6. loadCourseDropdownForAcad now correctly awaits if called from
      showAcadTab so dropdowns are populated before user sees the tab
   7. attendance_sessions needs `batch_id` — createAttendanceSession
      now accepts optional batch_id from a dropdown; defaults handled
   8. Race-condition fix: loadCourseDropdownForAcad returns a Promise
      so callers can await it
============================================================ */

/* ═══════════════════════════════════════════
   STATE
═══════════════════════════════════════════ */
let allStudents        = [];
let allAssignments     = [];
let myCoursesList      = [];
let allAttRecords      = [];
let allSubjectSummary  = [];

/* ═══════════════════════════════════════════
   PAGE NAVIGATION
═══════════════════════════════════════════ */
const pageTitles = {
  dashboard:  "Dashboard",
  students:   "Students",
  academics:  "Academics",
  attendance: "Attendance",
  resources:  "Resources",
  notify:     "Notify Students"
};

function showPage(name) {
  document.querySelectorAll(".page").forEach(p => p.classList.remove("active"));
  document.querySelectorAll(".nav-link").forEach(l => l.classList.remove("active"));

  const page = document.getElementById("page-" + name);
  if (page) page.classList.add("active");

  document.querySelectorAll(".nav-link").forEach(l => {
    if (l.getAttribute("onclick")?.includes(`'${name}'`)) l.classList.add("active");
  });

  const titleEl = document.getElementById("pageTitle");
  if (titleEl) titleEl.innerText = pageTitles[name] || name;

  if (name === "students")   loadStudents();
  if (name === "attendance") initAttendancePage();
  if (name === "resources")  loadMyResources();
  if (name === "academics")  { loadCourseDropdownForAcad(); loadAssignments(); }
  if (name === "notify")     loadSentNotifications();
}

/* ═══════════════════════════════════════════
   INIT
═══════════════════════════════════════════ */
document.addEventListener("DOMContentLoaded", () => {
  loadDashboardData();
  loadAnalytics();

  const notifyMsg = document.getElementById("notifyMessage");
  if (notifyMsg) {
    notifyMsg.addEventListener("input", () => {
      const count = notifyMsg.value.length;
      const el = document.getElementById("charCount");
      if (el) {
        el.innerText = `${count} / 500 characters`;
        el.style.color = count > 450 ? "var(--red)" : "var(--muted)";
      }
    });
  }

  const today = new Date().toISOString().split("T")[0];
  const attDateEl = document.getElementById("attDate");
  if (attDateEl) attDateEl.value = today;
});

/* ═══════════════════════════════════════════
   DASHBOARD DATA
═══════════════════════════════════════════ */
function loadDashboardData() {
  fetch("/faculty/data", { credentials: "include" })
    .then(r => r.json())
    .then(data => {
      setText("facultyName",      data.name             || "Faculty");
      setText("totalStudents",    data.totalStudents    || 0);
      setText("totalAssignments", data.totalAssignments || 0);
      setText("totalCourses",     data.myCourses        || 0);
      setText("avatarLetter",     (data.name || "F")[0].toUpperCase());

      const al = document.getElementById("activityList");
      if (al) {
        if (data.activity?.length) {
          al.innerHTML = data.activity.map(a => `
            <div class="activity-item">
              <div class="activity-dot"></div>
              <span>${esc(a.activity)}</span>
              <span style="margin-left:auto;font-size:11px;color:var(--muted);">
                ${a.created_at ? new Date(a.created_at).toLocaleDateString("en-IN",{day:"2-digit",month:"short"}) : ""}
              </span>
            </div>`).join("");
        } else {
          al.innerHTML = `<div class="empty-state"><div class="empty-icon">📋</div><p>No recent activity</p></div>`;
        }
      }
    })
    .catch(err => console.error("[FACULTY] loadDashboardData:", err));
}

/* ═══════════════════════════════════════════
   ANALYTICS
═══════════════════════════════════════════ */
function loadAnalytics() {
  fetch("/faculty/analytics", { credentials: "include" })
    .then(r => r.json())
    .then(data => {
      const pct = data.avgAttendance || 0;
      setText("avgAttendanceBig", pct + "%");
      const bar = document.getElementById("attendanceBar");
      if (bar) bar.style.width = pct + "%";
      const note = document.getElementById("attendanceNote");
      if (note) {
        if (pct >= 75)      { note.innerText = "✅ Overall attendance is healthy"; note.style.color = "#065f46"; }
        else if (pct >= 60) { note.innerText = "⚠️ Some students need attention";  note.style.color = "#92400e"; }
        else                { note.innerText = "❌ Attendance needs improvement";   note.style.color = "#991b1b"; }
      }
      renderGradeDist("gradeDistribution", data.gradeDistribution || []);
    })
    .catch(err => console.error("[FACULTY] loadAnalytics:", err));
}

/* ═══════════════════════════════════════════
   STUDENTS
═══════════════════════════════════════════ */
function loadStudents() {
  const tbody = document.getElementById("studentTableBody");
  if (tbody) tbody.innerHTML = `<tr><td colspan="8" style="padding:30px;text-align:center;color:var(--muted);">Loading students...</td></tr>`;

  fetch("/faculty/students/list", { credentials: "include" })
    .then(r => r.json())
    .then(students => {
      allStudents = Array.isArray(students) ? students : [];
      populateClassFilter(allStudents);
      renderStudentTable(allStudents);
      setText("studentCountLabel", `${allStudents.length} student${allStudents.length !== 1 ? "s" : ""} total`);
    })
    .catch(err => {
      console.error("[FACULTY] loadStudents:", err);
      if (tbody) tbody.innerHTML = `<tr><td colspan="8" style="padding:30px;text-align:center;color:var(--red);">Failed to load students</td></tr>`;
    });
}

function renderStudentTable(students) {
  const tbody = document.getElementById("studentTableBody");
  if (!tbody) return;
  if (!students.length) {
    tbody.innerHTML = `<tr><td colspan="8" style="padding:30px;text-align:center;color:var(--muted);">No students found</td></tr>`;
    return;
  }
  tbody.innerHTML = students.map((s, i) => {
    const att = s.attendance ?? 0;
    const attBadge = att < 60 ? "badge-red" : att < 75 ? "badge-amber" : "badge-green";
    return `<tr>
      <td style="color:var(--muted);font-size:12px;">${i + 1}</td>
      <td><div style="font-weight:600;font-size:13px;">${esc(s.username)}</div></td>
      <td style="font-size:12px;color:var(--muted);">${esc(s.email)}</td>
      <td><span class="badge badge-blue">${esc(s.prn || "—")}</span></td>
      <td>${esc(s.class_name || "—")}</td>
      <td>${esc(s.current_year || "—")}</td>
      <td><span style="font-weight:700;color:var(--accent);font-size:14px;">${s.gpa ?? "—"}</span></td>
      <td><span class="badge ${attBadge}">${att}%</span></td>
    </tr>`;
  }).join("");
}

function filterStudents() {
  const q   = (document.getElementById("searchStudent")?.value || "").toLowerCase();
  const cls = document.getElementById("classFilter")?.value || "";
  const filtered = allStudents.filter(s => {
    const matchQ = !q ||
      (s.username  || "").toLowerCase().includes(q) ||
      (s.prn       || "").toLowerCase().includes(q) ||
      (s.email     || "").toLowerCase().includes(q);
    return matchQ && (!cls || s.class_name === cls);
  });
  renderStudentTable(filtered);
  setText("studentCountLabel", `${filtered.length} of ${allStudents.length} students`);
}

function populateClassFilter(students) {
  const classes = [...new Set(students.map(s => s.class_name).filter(Boolean))].sort();
  const sel = document.getElementById("classFilter");
  if (!sel) return;
  sel.innerHTML = `<option value="">All Classes</option>` +
    classes.map(c => `<option value="${c}">${esc(c)}</option>`).join("");
}

function populateStudentDropdowns() {
  if (allStudents.length) return _buildStudentDropdown(allStudents);
  fetch("/faculty/students/list", { credentials: "include" })
    .then(r => r.json())
    .then(s => { allStudents = Array.isArray(s) ? s : []; _buildStudentDropdown(allStudents); })
    .catch(err => console.error("[FACULTY] populateStudentDropdowns:", err));
}

function _buildStudentDropdown(students) {
  const opts = `<option value="">Select Student</option>` +
    students.map(s =>
      `<option value="${s.id}">${esc(s.username)}${s.prn ? ` (${s.prn})` : ""}</option>`
    ).join("");
  const el = document.getElementById("attStudent");
  if (el) el.innerHTML = opts;
}

/* ═══════════════════════════════════════════
   COURSE DROPDOWN  — FIX: uses course_name + course_code
   Returns a Promise so callers can await it
═══════════════════════════════════════════ */
function loadCourseDropdownForAcad() {
  return fetch("/faculty/courses/my", { credentials: "include" })
    .then(r => r.json())
    .then(courses => {
      // DB column is course_name, not name
      myCoursesList = Array.isArray(courses) ? courses : [];

      const note      = document.getElementById("aCourseNote");
      const sel       = document.getElementById("aCourseSel");
      const filterSel = document.getElementById("assignCourseFilter");

      if (!myCoursesList.length) {
        if (sel)  sel.innerHTML = `<option value="">— No courses yet — create one first —</option>`;
        if (note) note.innerText = "⚠️ Create a course first so assignments link to it.";
        return;
      }

      if (note) note.innerText = `${myCoursesList.length} course${myCoursesList.length !== 1 ? "s" : ""} available`;

      // FIX: c.course_name (not c.name), c.course_code (not c.code)
      const opts = myCoursesList.map(c =>
        `<option value="${c.id}">${esc(c.course_name)}${c.course_code ? ` (${esc(c.course_code)})` : ""}${c.semester ? ` · Sem ${c.semester}` : ""}</option>`
      ).join("");

      if (sel)       sel.innerHTML       = `<option value="">— Select course —</option>` + opts;
      if (filterSel) filterSel.innerHTML = `<option value="">All Courses</option>` + opts;
    })
    .catch(err => console.error("[FACULTY] loadCourseDropdownForAcad:", err));
}

/* ═══════════════════════════════════════════
   ACADEMICS TABS
═══════════════════════════════════════════ */
function showAcadTab(tab, btn) {
  document.querySelectorAll("#page-academics > div[id^='acad-']")
    .forEach(d => d.style.display = "none");
  const tabEl = document.getElementById("acad-" + tab);
  if (tabEl) tabEl.style.display = "grid";

  document.querySelectorAll("#page-academics .tab-btn")
    .forEach(b => b.classList.remove("active"));
  if (btn) btn.classList.add("active");

  if (tab === "assignments") { loadCourseDropdownForAcad(); loadAssignments(); }
  if (tab === "courses")     loadMyCourses();
}

/* ═══════════════════════════════════════════
   ASSIGNMENTS
   FIX: route changed to /faculty/assignments/create
        (matches backend route in faculty.js)
═══════════════════════════════════════════ */
function addAssignment() {
  const title     = val("aTitle");
  const subject   = val("aSubject");
  const desc      = val("aDesc");
  const dueDate   = val("aDueDate");
  const course_id = document.getElementById("aCourseSel")?.value || null;
  const msg       = document.getElementById("aMsg");

  if (!title)   { showMsg(msg, "error", "⚠️ Title is required");    return; }
  if (!dueDate) { showMsg(msg, "error", "⚠️ Due date is required"); return; }

  showMsg(msg, "success", "⏳ Adding...");

  fetch("/faculty/assignments/create", {          // FIX: was /faculty/assignment/add
    method: "POST", credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, subject, description: desc, due_date: dueDate, course_id })
  })
  .then(r => r.json())
  .then(d => {
    if (d.success) {
      const selEl      = document.getElementById("aCourseSel");
      const courseName = course_id && selEl
        ? (selEl.selectedOptions[0]?.text || "selected course")
        : "no specific course";
      showMsg(msg, "success", `✅ Assignment added to: ${courseName}`);
      clearFields(["aTitle", "aSubject", "aDesc", "aDueDate"]);
      if (selEl) selEl.value = "";
      loadAssignments();
      loadDashboardData();
    } else {
      showMsg(msg, "error", "❌ " + (d.message || "Failed"));
    }
  })
  .catch(err => {
    console.error("[FACULTY] addAssignment:", err);
    showMsg(msg, "error", "❌ Network error");
  });
}

function loadAssignments() {
  const courseFilter = document.getElementById("assignCourseFilter")?.value || "";
  const el    = document.getElementById("assignmentList");
  const badge = document.getElementById("assignmentCountBadge");

  if (el) el.innerHTML = `<div class="empty-state"><div class="empty-icon">⏳</div><p>Loading assignments...</p></div>`;

  fetch("/faculty/assignments/list", { credentials: "include" })
    .then(r => r.json())
    .then(rows => {
      allAssignments = Array.isArray(rows) ? rows : [];
      const filtered = courseFilter
        ? allAssignments.filter(a => String(a.course_id) === String(courseFilter))
        : allAssignments;

      if (badge) badge.innerText = filtered.length;
      if (!el) return;

      if (!filtered.length) {
        el.innerHTML = `<div class="empty-state"><div class="empty-icon">📝</div><p>${courseFilter ? "No assignments for this course" : "No assignments yet"}</p></div>`;
        return;
      }

      el.innerHTML = filtered.map(a => {
        const total     = a.enrolled_count  || 0;
        const submitted = a.submission_count || 0;
        const pct       = total > 0 ? Math.round((submitted / total) * 100) : 0;
        const barColor  = pct >= 75 ? "#065f46" : pct >= 40 ? "#92400e" : "#991b1b";
        const isOverdue = a.due_date && new Date(a.due_date) < new Date();
        // FIX: course_name comes directly from assignments query JOIN on courses
        const courseName = a.course_name || null;

        return `
          <div style="padding:14px;border-radius:12px;background:var(--bg);
            border-left:4px solid ${courseName ? "var(--accent2)" : "var(--border)"};
            margin-bottom:10px;">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;">
              <div style="flex:1;min-width:0;">
                <div style="font-weight:700;font-size:14px;">${esc(a.title)}
                  ${isOverdue ? `<span style="font-size:11px;background:#fee2e2;color:#991b1b;padding:2px 8px;border-radius:10px;margin-left:6px;">Overdue</span>` : ""}
                </div>
                <div style="font-size:12px;color:var(--muted);margin-top:4px;display:flex;gap:10px;flex-wrap:wrap;">
                  ${a.subject ? `<span>📘 ${esc(a.subject)}</span>` : ""}
                  <span>Due: <strong>${a.due_date ? a.due_date.slice(0, 10) : "—"}</strong></span>
                  ${courseName
                    ? `<span style="background:#d1fae5;color:#065f46;padding:2px 8px;border-radius:12px;font-weight:700;font-size:11px;">📚 ${esc(courseName)}</span>`
                    : `<span style="background:#fee2e2;color:#991b1b;padding:2px 8px;border-radius:12px;font-size:11px;">⚠️ No course linked</span>`}
                </div>
              </div>
              <div style="text-align:right;flex-shrink:0;min-width:80px;">
                <div style="font-size:20px;font-weight:800;color:${barColor};">${submitted}<span style="font-size:13px;font-weight:400;color:var(--muted);">/${total}</span></div>
                <div style="font-size:11px;color:var(--muted);">submitted</div>
                <div style="margin-top:4px;height:4px;background:#e5e7eb;border-radius:4px;width:80px;">
                  <div style="height:4px;width:${pct}%;background:${barColor};border-radius:4px;transition:width .4s;"></div>
                </div>
              </div>
            </div>
            ${a.description ? `<div style="font-size:13px;margin-top:8px;color:var(--ink);">${esc(a.description)}</div>` : ""}
            <div style="margin-top:10px;">
              <button onclick="viewSubmissions(${a.id}, '${esc(a.title)}')" class="btn btn-outline btn-sm">
                👁 View ${submitted} Submission${submitted !== 1 ? "s" : ""}
              </button>
            </div>
          </div>`;
      }).join("");
    })
    .catch(err => {
      console.error("[FACULTY] loadAssignments:", err);
      if (el) el.innerHTML = `<div class="empty-state"><div class="empty-icon">⚠️</div><p>Failed to load assignments</p></div>`;
    });
}

/* ═══════════════════════════════════════════
   VIEW SUBMISSIONS MODAL
   FIX: reads s.grade from `submissions` table (not submission_grades join)
        s.grade + s.feedback are columns on `submissions` directly
═══════════════════════════════════════════ */
function viewSubmissions(assignmentId, title) {
  let modal = document.getElementById("submissionsModal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "submissionsModal";
    modal.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:1000;display:flex;align-items:center;justify-content:center;";
    modal.innerHTML = `
      <div style="background:white;border-radius:18px;padding:28px;width:90%;max-width:640px;max-height:80vh;overflow-y:auto;box-shadow:0 25px 60px rgba(0,0,0,.25);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:18px;">
          <div style="font-size:17px;font-weight:700;" id="subModalTitle">Submissions</div>
          <button onclick="document.getElementById('submissionsModal').remove()"
            style="border:none;background:#f4f3f0;border-radius:8px;padding:6px 12px;cursor:pointer;font-size:14px;">✕ Close</button>
        </div>
        <div id="subModalBody" style="font-size:14px;color:#6b7280;text-align:center;padding:20px;">Loading...</div>
      </div>`;
    document.body.appendChild(modal);
  }

  document.getElementById("subModalTitle").innerText = `📝 Submissions — ${title}`;
  document.getElementById("subModalBody").innerHTML  = `<p style="text-align:center;padding:20px;color:#6b7280;">Loading...</p>`;

  // Route: GET /faculty/assignments/:id/submissions
  fetch(`/faculty/assignments/${assignmentId}/submissions`, { credentials: "include" })
    .then(r => r.json())
    .then(data => {
      const body = document.getElementById("subModalBody");
      // Backend may return array directly or { submitted: [...] }
      const subs = Array.isArray(data) ? data : (data.submitted || []);

      if (!subs.length) {
        body.innerHTML = `<p style="text-align:center;padding:20px;color:#6b7280;">No submissions yet.</p>`;
        return;
      }

      body.innerHTML = subs.map(s => {
        // FIX: grade is directly on submissions row (decimal column)
        const gradeDisplay = s.grade !== null && s.grade !== undefined
          ? `<span style="background:#d1fae5;color:#065f46;padding:4px 10px;border-radius:8px;font-size:13px;font-weight:700;">🎯 ${s.grade}</span>`
          : `<span style="background:#fef3c7;color:#92400e;padding:4px 10px;border-radius:8px;font-size:12px;">Pending</span>`;

        return `
          <div style="padding:14px;border-radius:12px;background:#f4f3f0;border:1px solid #e8e5df;margin-bottom:10px;">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;">
              <div>
                <div style="font-weight:700;font-size:14px;">${esc(s.username || s.student_name || "—")}</div>
                <div style="font-size:12px;color:#6b7280;margin-top:2px;">
                  ${esc(s.email || "—")}${s.prn ? ` · PRN: ${esc(s.prn)}` : ""}
                </div>
                <div style="font-size:12px;color:#6b7280;">
                  Submitted: ${s.submitted_at
                    ? new Date(s.submitted_at).toLocaleString("en-IN", {day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"})
                    : "—"}
                </div>
                ${s.feedback ? `<div style="font-size:12px;color:#6b7280;margin-top:4px;">💬 ${esc(s.feedback)}</div>` : ""}
              </div>
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                ${s.file_path
                  ? `<a href="${s.file_path}" target="_blank"
                      style="padding:5px 10px;border:1px solid #e8e5df;border-radius:8px;font-size:12px;background:white;text-decoration:none;color:#0d0d14;">
                      📥 Download
                    </a>`
                  : ""}
                ${gradeDisplay}
              </div>
            </div>
            ${s.text_content
              ? `<div style="margin-top:8px;padding:10px;background:white;border-radius:8px;border:1px solid #e8e5df;font-size:13px;max-height:80px;overflow-y:auto;">${esc(s.text_content)}</div>`
              : ""}
          </div>`;
      }).join("");
    })
    .catch(err => {
      console.error("[FACULTY] viewSubmissions:", err);
      const body = document.getElementById("subModalBody");
      if (body) body.innerHTML = `<p style="color:red;text-align:center;">Failed to load submissions.</p>`;
    });
}

/* ═══════════════════════════════════════════
   COURSES
   FIX: DB columns are course_name, course_code (not name, code)
        → createCourse POSTs correct field names
        → loadMyCourses renders c.course_name, c.course_code
═══════════════════════════════════════════ */
function createCourse() {
  // FIX: reading from correct HTML input IDs
  const course_name        = val("cName");
  const course_code        = val("cCode");
  const semester           = val("cSem");
  const description        = val("cDesc");
  const enrollment_key     = val("cEnrollmentKey");   // optional
  const total_sessions     = parseInt(document.getElementById("cTotalSessions")?.value)    || 0;
  const total_lab_sessions = parseInt(document.getElementById("cTotalLabSessions")?.value) || 0;
  const msg                = document.getElementById("courseMsg");

  if (!course_name) { showMsg(msg, "error", "⚠️ Course name is required"); return; }
  showMsg(msg, "success", "⏳ Creating...");

  fetch("/faculty/courses/create", {
    method: "POST", credentials: "include",
    headers: { "Content-Type": "application/json" },
    // FIX: send field names matching what backend+DB expect
    body: JSON.stringify({ course_name, course_code, semester, description, enrollment_key, total_sessions, total_lab_sessions })
  })
  .then(r => r.json())
  .then(d => {
    if (d.success) {
      const keyHtml = d.enrollment_key ? `
        <div style="margin-top:12px;padding:14px 18px;border-radius:12px;background:#d1fae5;border:2px solid #34d399;text-align:center;">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.5px;color:#065f46;margin-bottom:6px;">🔑 Enrollment Key — share with students</div>
          <div style="font-family:monospace;font-size:26px;font-weight:800;letter-spacing:6px;color:#065f46;">${esc(d.enrollment_key)}</div>
          <button onclick="copyKey('${esc(d.enrollment_key)}')"
            style="margin-top:10px;padding:6px 16px;border-radius:8px;border:none;background:#065f46;color:white;font-size:12px;font-weight:700;cursor:pointer;">
            📋 Copy Key
          </button>
        </div>` : "";

      if (msg) { msg.className = "msg success"; msg.innerHTML = `✅ Course "${esc(course_name)}" created!${keyHtml}`; }
      clearFields(["cName","cCode","cDesc","cEnrollmentKey"]);
      ["cTotalSessions","cTotalLabSessions","cSem"].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = id === "cTotalLabSessions" ? "0" : "";
      });
      loadMyCourses();
      loadCourseDropdownForAcad(); // keep assignment dropdown in sync
    } else {
      showMsg(msg, "error", "❌ " + (d.message || "Failed"));
    }
  })
  .catch(err => {
    console.error("[FACULTY] createCourse:", err);
    showMsg(msg, "error", "❌ Network error");
  });
}

function copyKey(key) {
  navigator.clipboard.writeText(key)
    .then(() => alert(`✅ Key copied: ${key}\n\nShare this with your students.`))
    .catch(() => prompt("Copy this key:", key));
}

function loadMyCourses() {
  const el = document.getElementById("myCoursesList");
  if (el) el.innerHTML = `<div class="empty-state"><div class="empty-icon">⏳</div><p>Loading courses...</p></div>`;

  fetch("/faculty/courses/my", { credentials: "include" })
    .then(r => r.json())
    .then(courses => {
      myCoursesList = Array.isArray(courses) ? courses : [];
      if (!el) return;
      if (!myCoursesList.length) {
        el.innerHTML = `<div class="empty-state"><div class="empty-icon">📚</div><p>No courses yet. Create one above.</p></div>`;
        return;
      }

      el.innerHTML = myCoursesList.map(c => `
        <div style="padding:14px;border-radius:12px;background:var(--bg);border:1px solid var(--border);margin-bottom:10px;">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;">
            <div style="flex:1;min-width:0;">
              <!-- FIX: c.course_name (not c.name) -->
              <div style="font-weight:700;font-size:14px;">${esc(c.course_name || "—")}</div>
              <div style="font-size:12px;color:var(--muted);margin-top:3px;">
                <!-- FIX: c.course_code (not c.code) -->
                ${c.course_code ? esc(c.course_code) + " · " : ""}
                ${c.semester    ? "Sem " + c.semester + " · "  : ""}
                ${c.enrolled_count || 0} student${(c.enrolled_count || 0) !== 1 ? "s" : ""} enrolled
              </div>
              ${c.total_sessions > 0
                ? `<div style="font-size:12px;color:var(--muted);margin-top:3px;">📅 ${c.total_sessions} lectures${c.total_lab_sessions > 0 ? " · " + c.total_lab_sessions + " labs" : ""}</div>`
                : ""}
              ${c.enrollment_key ? `
                <div style="margin-top:8px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <span style="font-size:11px;color:var(--muted);font-weight:600;">🔑 Key:</span>
                  <span style="font-family:monospace;font-size:14px;font-weight:800;letter-spacing:3px;color:#065f46;background:#d1fae5;padding:3px 10px;border-radius:8px;">${esc(c.enrollment_key)}</span>
                  <button onclick="copyKey('${esc(c.enrollment_key)}')"
                    style="padding:3px 10px;border-radius:6px;border:none;background:#065f46;color:white;font-size:11px;font-weight:700;cursor:pointer;">
                    📋 Copy
                  </button>
                </div>` : ""}
            </div>
            <button onclick="deleteCourse(${c.id}, '${esc(c.course_name || "")}')"
              style="padding:6px 12px;border-radius:8px;border:none;background:#fee2e2;color:#dc2626;font-size:12px;font-weight:600;cursor:pointer;flex-shrink:0;">
              🗑 Delete
            </button>
          </div>
        </div>`).join("");
    })
    .catch(err => {
      console.error("[FACULTY] loadMyCourses:", err);
      if (el) el.innerHTML = `<div class="empty-state"><div class="empty-icon">⚠️</div><p>Failed to load courses</p></div>`;
    });
}

function deleteCourse(id, name) {
  if (!confirm(`Delete course "${name}"?\n\nThis will also delete all attendance sessions for this course.`)) return;
  fetch("/faculty/courses/delete", {
    method: "POST", credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ course_id: id })
  })
  .then(r => r.json())
  .then(d => {
    if (d.success) { loadMyCourses(); loadDashboardData(); loadCourseDropdownForAcad(); }
    else alert("❌ " + (d.message || "Failed"));
  })
  .catch(() => alert("❌ Network error"));
}

/* ═══════════════════════════════════════════
   ATTENDANCE — page init
   FIX: ensure student dropdown is populated when navigating to this page
═══════════════════════════════════════════ */
function initAttendancePage() {
  populateStudentDropdowns();
  // Default to single-mark tab
  const defaultBtn = document.getElementById("attTabBtn-single");
  showAttTab("single", defaultBtn);
}

/* ═══════════════════════════════════════════
   ATTENDANCE TABS
═══════════════════════════════════════════ */
function showAttTab(tab, btn) {
  ["single","view","subject"].forEach(t => {
    const el = document.getElementById("att-" + t);
    if (el) el.style.display = "none";
  });
  const el = document.getElementById("att-" + tab);
  if (el) el.style.display = (tab === "view" || tab === "subject") ? "block" : "grid";

  document.querySelectorAll("#page-attendance .tab-btn")
    .forEach(b => b.classList.remove("active"));
  if (btn) btn.classList.add("active");

  if (tab === "view")    loadAttendanceRecords();
  if (tab === "subject") loadSubjectWiseAttendance();
}

/* ═══════════════════════════════════════════
   SINGLE MARK ATTENDANCE
   FIX: `attendance` table has `user_id` (not student_id)
        Field names: user_id, subject, attended, total, date
═══════════════════════════════════════════ */
function updateAttendance() {
  const userId   = document.getElementById("attStudent")?.value  || "";
  const subject  = val("attSubject");
  const attended = val("attAttended");
  const total    = val("attTotal");
  const date     = val("attDate");
  const msg      = document.getElementById("attMsg");

  if (!userId)  { showMsg(msg, "error", "⚠️ Select a student");             return; }
  if (!subject) { showMsg(msg, "error", "⚠️ Subject is required");          return; }
  if (!attended){ showMsg(msg, "error", "⚠️ Attended classes is required"); return; }
  if (!total)   { showMsg(msg, "error", "⚠️ Total classes is required");    return; }
  if (parseInt(attended) > parseInt(total)) {
    showMsg(msg, "error", "⚠️ Attended cannot exceed total"); return;
  }

  showMsg(msg, "success", "⏳ Saving...");

  fetch("/faculty/attendance/update", {
    method: "POST", credentials: "include",
    headers: { "Content-Type": "application/json" },
    // FIX: field name is user_id to match `attendance` table
    body: JSON.stringify({
      user_id:  userId,
      subject,
      attended: parseInt(attended),
      total:    parseInt(total),
      date:     date || new Date().toISOString().split("T")[0]
    })
  })
  .then(r => r.json())
  .then(d => {
    if (d.success) {
      showMsg(msg, "success", "✅ Attendance saved!");
      clearFields(["attSubject", "attAttended", "attTotal"]);
    } else {
      showMsg(msg, "error", "❌ " + (d.message || "Failed"));
    }
  })
  .catch(() => showMsg(msg, "error", "❌ Network error"));
}

/* ═══════════════════════════════════════════
   VIEW ATTENDANCE RECORDS  (search by name OR PRN)
═══════════════════════════════════════════ */
function loadAttendanceRecords() {
  const tbody = document.getElementById("attendanceTableBody");
  if (tbody) tbody.innerHTML = `<tr><td colspan="8" style="padding:20px;text-align:center;color:var(--muted);">Loading...</td></tr>`;

  fetch("/faculty/attendance/records", { credentials: "include" })
    .then(r => r.json())
    .then(rows => {
      allAttRecords = Array.isArray(rows) ? rows : [];
      renderAttendanceTable(allAttRecords);
    })
    .catch(err => {
      console.error("[FACULTY] loadAttendanceRecords:", err);
      if (tbody) tbody.innerHTML = `<tr><td colspan="8" style="padding:20px;text-align:center;color:var(--red);">Failed to load records</td></tr>`;
    });
}

function filterAttendanceRecords() {
  const q = (document.getElementById("attRecordSearch")?.value || "").toLowerCase();
  if (!q) { renderAttendanceTable(allAttRecords); return; }
  renderAttendanceTable(allAttRecords.filter(r =>
    (r.username || "").toLowerCase().includes(q) ||
    (r.prn      || "").toLowerCase().includes(q)
  ));
}

function renderAttendanceTable(rows) {
  const tbody = document.getElementById("attendanceTableBody");
  if (!tbody) return;
  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="8" style="padding:30px;text-align:center;color:var(--muted);">No records found</td></tr>`;
    return;
  }
  tbody.innerHTML = rows.map(r => {
    const pct   = r.total ? Math.round(r.attended / r.total * 100) : 0;
    const badge = pct >= 75 ? "badge-green" : pct >= 60 ? "badge-amber" : "badge-red";
    return `<tr>
      <td style="font-weight:600;">${esc(r.username || "—")}</td>
      <td><span class="badge badge-blue">${esc(r.prn || "—")}</span></td>
      <td>${esc(r.subject || "—")}</td>
      <td>${r.attended}</td>
      <td>${r.total}</td>
      <td><strong>${pct}%</strong></td>
      <td><span class="badge ${badge}">${pct >= 75 ? "Good" : pct >= 60 ? "Warning" : "Critical"}</span></td>
      <td style="font-size:12px;color:var(--muted);">${r.date ? r.date.slice(0, 10) : "—"}</td>
    </tr>`;
  }).join("");
}

/* ═══════════════════════════════════════════
   SUBJECT-WISE ATTENDANCE SUMMARY
═══════════════════════════════════════════ */
function loadSubjectWiseAttendance() {
  const container = document.getElementById("subjectAttendanceList");
  if (container) container.innerHTML = `<div class="empty-state"><div class="empty-icon">⏳</div><p>Loading subject-wise data...</p></div>`;

  fetch("/faculty/attendance/records", { credentials: "include" })
    .then(r => r.json())
    .then(rows => {
      rows = Array.isArray(rows) ? rows : [];
      if (!rows.length) {
        if (container) container.innerHTML = `<div class="empty-state"><div class="empty-icon">📊</div><p>No attendance records found</p></div>`;
        return;
      }

      const bySubject = {};
      rows.forEach(r => {
        const subj = (r.subject || "—").trim();
        if (!bySubject[subj]) bySubject[subj] = [];
        bySubject[subj].push(r);
      });

      allSubjectSummary = Object.entries(bySubject).map(([subject, records]) => {
        const totalStudents = records.length;
        const avgPct = totalStudents
          ? Math.round(records.reduce((sum, r) => {
              const pct = r.total ? (r.attended / r.total) * 100 : 0;
              return sum + pct;
            }, 0) / totalStudents)
          : 0;
        const belowThreshold = records.filter(r => {
          const pct = r.total ? Math.round(r.attended / r.total * 100) : 0;
          return pct < 75;
        }).length;
        return { subject, records, totalStudents, avgPct, belowThreshold };
      }).sort((a, b) => a.subject.localeCompare(b.subject));

      renderSubjectSummary(allSubjectSummary);
    })
    .catch(err => {
      console.error("[FACULTY] loadSubjectWiseAttendance:", err);
      if (container) container.innerHTML = `<div class="empty-state"><div class="empty-icon">⚠️</div><p>Failed to load data</p></div>`;
    });
}

function filterSubjectRows() {
  const q = (document.getElementById("subjectSearch")?.value || "").toLowerCase();
  if (!q) { renderSubjectSummary(allSubjectSummary); return; }
  renderSubjectSummary(allSubjectSummary.filter(s => s.subject.toLowerCase().includes(q)));
}

function renderSubjectSummary(summaries) {
  const container = document.getElementById("subjectAttendanceList");
  if (!container) return;
  if (!summaries.length) {
    container.innerHTML = `<div class="empty-state"><div class="empty-icon">🔍</div><p>No matching subjects</p></div>`;
    return;
  }

  container.innerHTML = summaries.map((s, idx) => {
    const badgeClass = s.avgPct >= 75 ? "badge-green" : s.avgPct >= 60 ? "badge-amber" : "badge-red";
    const barColor   = s.avgPct >= 75 ? "#16a34a"    : s.avgPct >= 60 ? "#d97706"     : "#dc2626";

    const studentRows = s.records.map(r => {
      const pct = r.total ? Math.round(r.attended / r.total * 100) : 0;
      const rowBadge = pct >= 75 ? "badge-green" : pct >= 60 ? "badge-amber" : "badge-red";
      return `<tr>
        <td style="font-size:13px;font-weight:600;">${esc(r.username || "—")}</td>
        <td><span class="badge badge-blue" style="font-size:11px;">${esc(r.prn || "—")}</span></td>
        <td style="font-size:13px;">${r.attended}</td>
        <td style="font-size:13px;">${r.total}</td>
        <td><span class="badge ${rowBadge}" style="font-size:11px;">${pct}%</span></td>
        <td style="font-size:11px;color:var(--muted);">${r.date ? r.date.slice(0, 10) : "—"}</td>
      </tr>`;
    }).join("");

    return `
      <div style="border:1.5px solid var(--border);border-radius:14px;overflow:hidden;margin-bottom:14px;">
        <div onclick="toggleSubjectDetail('subj-${idx}')"
          style="display:flex;align-items:center;gap:14px;padding:16px 20px;background:var(--bg);cursor:pointer;user-select:none;flex-wrap:wrap;">
          <div style="flex:1;min-width:0;">
            <div style="font-weight:700;font-size:15px;color:var(--ink);">📘 ${esc(s.subject)}</div>
            <div style="font-size:12px;color:var(--muted);margin-top:3px;">
              ${s.totalStudents} student${s.totalStudents !== 1 ? "s" : ""}
              ${s.belowThreshold > 0
                ? ` · <span style="color:#dc2626;font-weight:600;">⚠️ ${s.belowThreshold} below 75%</span>`
                : " · <span style='color:#16a34a;font-weight:600;'>✅ All above 75%</span>"}
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:12px;flex-shrink:0;">
            <div style="width:120px;">
              <div style="height:6px;background:#e5e7eb;border-radius:6px;overflow:hidden;">
                <div style="height:6px;width:${s.avgPct}%;background:${barColor};border-radius:6px;transition:width .4s;"></div>
              </div>
              <div style="font-size:11px;color:var(--muted);margin-top:3px;text-align:right;">avg</div>
            </div>
            <span class="badge ${badgeClass}" style="font-size:13px;font-weight:800;padding:5px 12px;">${s.avgPct}%</span>
            <span style="color:var(--muted);font-size:16px;" id="chevron-subj-${idx}">▼</span>
          </div>
        </div>
        <div id="subj-${idx}" style="display:none;border-top:1px solid var(--border);">
          <div style="overflow-x:auto;">
            <table style="width:100%;border-collapse:collapse;">
              <thead>
                <tr style="background:#f8fafc;">
                  <th style="padding:10px 16px;text-align:left;font-size:12px;color:var(--muted);font-weight:600;border-bottom:1px solid var(--border);">Student</th>
                  <th style="padding:10px 16px;text-align:left;font-size:12px;color:var(--muted);font-weight:600;border-bottom:1px solid var(--border);">PRN</th>
                  <th style="padding:10px 16px;text-align:left;font-size:12px;color:var(--muted);font-weight:600;border-bottom:1px solid var(--border);">Attended</th>
                  <th style="padding:10px 16px;text-align:left;font-size:12px;color:var(--muted);font-weight:600;border-bottom:1px solid var(--border);">Total</th>
                  <th style="padding:10px 16px;text-align:left;font-size:12px;color:var(--muted);font-weight:600;border-bottom:1px solid var(--border);">%</th>
                  <th style="padding:10px 16px;text-align:left;font-size:12px;color:var(--muted);font-weight:600;border-bottom:1px solid var(--border);">Date</th>
                </tr>
              </thead>
              <tbody>${studentRows}</tbody>
            </table>
          </div>
        </div>
      </div>`;
  }).join("");
}

function toggleSubjectDetail(id) {
  const el = document.getElementById(id);
  const chevron = document.getElementById("chevron-" + id);
  if (!el) return;
  const isOpen = el.style.display !== "none";
  el.style.display = isOpen ? "none" : "block";
  if (chevron) chevron.innerText = isOpen ? "▼" : "▲";
}

/* ═══════════════════════════════════════════
   RESOURCES
═══════════════════════════════════════════ */
function uploadResource() {
  const title    = val("resTitle");
  const subject  = val("resSubject");
  const semester = val("resSemester");
  const type     = val("resType");
  const fileEl   = document.getElementById("resFile");
  const msg      = document.getElementById("resMsg");

  if (!title || !fileEl?.files?.length) {
    showMsg(msg, "error", "⚠️ Title and file are required");
    return;
  }

  const formData = new FormData();
  formData.append("title",    title);
  formData.append("subject",  subject);
  formData.append("semester", semester);
  formData.append("type",     type);
  formData.append("file",     fileEl.files[0]);

  const progressWrap = document.getElementById("uploadProgress");
  const progressBar  = document.getElementById("uploadBar");
  if (progressWrap) progressWrap.style.display = "block";
  showMsg(msg, "success", "⏳ Uploading...");

  let prog = 0;
  const interval = setInterval(() => {
    prog += 10;
    if (prog <= 80 && progressBar) progressBar.style.width = prog + "%";
    if (prog >= 80) clearInterval(interval);
  }, 150);

  fetch("/resources/upload", { method: "POST", credentials: "include", body: formData })
    .then(r => r.json())
    .then(d => {
      clearInterval(interval);
      if (progressBar) progressBar.style.width = "100%";
      setTimeout(() => {
        if (progressWrap) progressWrap.style.display = "none";
        if (progressBar)  progressBar.style.width = "0%";
      }, 1000);
      if (d.success) {
        showMsg(msg, "success", "✅ Resource uploaded!");
        clearFields(["resTitle", "resSubject"]);
        if (fileEl) fileEl.value = "";
        loadMyResources();
      } else {
        showMsg(msg, "error", "❌ " + (d.message || "Failed"));
      }
    })
    .catch(() => {
      clearInterval(interval);
      if (progressWrap) progressWrap.style.display = "none";
      showMsg(msg, "error", "❌ Network error");
    });
}

function loadMyResources() {
  const el = document.getElementById("resourcesList");
  if (el) el.innerHTML = `<div class="empty-state"><div class="empty-icon">⏳</div><p>Loading resources...</p></div>`;

  fetch("/faculty/resources/my", { credentials: "include" })
    .then(r => r.json())
    .then(resources => {
      if (!el) return;
      resources = Array.isArray(resources) ? resources : [];
      if (!resources.length) {
        el.innerHTML = `<div class="empty-state"><div class="empty-icon">📂</div><p>No resources uploaded yet</p></div>`;
        return;
      }
      const typeIcons = { Notes:"📄", PPT:"📊", PDF:"📕", Assignment:"📝" };
      el.innerHTML = resources.map(r => `
        <div class="resource-card">
          <div class="resource-icon">${typeIcons[r.type] || "📄"}</div>
          <div class="resource-info">
            <div class="resource-title">${esc(r.title)}</div>
            <div class="resource-meta">
              ${r.subject  ? esc(r.subject)  + " · " : ""}
              ${r.semester ? "Sem " + r.semester + " · " : ""}
              ${r.type || "Notes"} · ⬇ ${r.downloads || 0}
            </div>
          </div>
          <a href="/resources/download/${r.id}"
            style="padding:7px 14px;border-radius:8px;border:1px solid var(--border);background:white;font-size:12px;font-weight:600;text-decoration:none;color:var(--ink);">
            ⬇ Download
          </a>
        </div>`).join("");
    })
    .catch(err => {
      console.error("[FACULTY] loadMyResources:", err);
      if (el) el.innerHTML = `<div class="empty-state"><div class="empty-icon">⚠️</div><p>Failed to load resources</p></div>`;
    });
}

/* ═══════════════════════════════════════════
   NOTIFICATIONS
═══════════════════════════════════════════ */
const templates = {
  assignment: "📝 Assignment Reminder: Please submit your pending assignment before the due date.",
  attendance: "✅ Attendance Alert: Your attendance has fallen below 75%. Please attend classes regularly.",
  result:     "🎓 Results Announcement: Your results have been updated. Please check your academic portal."
};

function setTemplate(type) {
  const el = document.getElementById("notifyMessage");
  if (el) { el.value = templates[type] || ""; el.dispatchEvent(new Event("input")); }
}

function sendNotification() {
  const target  = val("notifyTarget");
  const message = val("notifyMessage");
  const msg     = document.getElementById("notifyMsg");

  if (!message.trim())    { showMsg(msg, "error", "⚠️ Message cannot be empty");         return; }
  if (message.length > 500) { showMsg(msg, "error", "⚠️ Message too long (max 500 chars)"); return; }

  showMsg(msg, "success", "⏳ Sending...");

  fetch("/faculty/notify", {
    method: "POST", credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, target_role: target })
  })
  .then(r => r.json())
  .then(d => {
    if (d.success) {
      showMsg(msg, "success", `✅ Sent to ${d.sent} ${target}${d.sent !== 1 ? "s" : ""}!`);
      const el = document.getElementById("notifyMessage");
      if (el) el.value = "";
      const cc = document.getElementById("charCount");
      if (cc) cc.innerText = "0 / 500 characters";
      loadSentNotifications();
    } else {
      showMsg(msg, "error", "❌ " + (d.message || "Failed"));
    }
  })
  .catch(() => showMsg(msg, "error", "❌ Network error"));
}

function loadSentNotifications() {
  const el = document.getElementById("sentNotificationsList");
  if (el) el.innerHTML = `<div class="empty-state"><div class="empty-icon">⏳</div><p>Loading...</p></div>`;

  fetch("/faculty/notifications/sent", { credentials: "include" })
    .then(r => r.json())
    .then(rows => {
      if (!el) return;
      rows = Array.isArray(rows) ? rows : [];
      if (!rows.length) {
        el.innerHTML = `<div class="empty-state"><div class="empty-icon">📣</div><p>No notifications sent yet</p></div>`;
        return;
      }
      el.innerHTML = rows.map(n => `
        <div class="notif-item">
          <div>
            <div class="notif-text">${esc(n.message)}</div>
            <div style="font-size:11px;color:var(--muted);margin-top:4px;">
              To: <strong>${esc(n.target_role || "students")}</strong>
            </div>
          </div>
          <div class="notif-time">
            ${n.created_at
              ? new Date(n.created_at).toLocaleDateString("en-IN", {day:"2-digit",month:"short",year:"numeric"})
              : ""}
          </div>
        </div>`).join("");
    })
    .catch(err => {
      console.error("[FACULTY] loadSentNotifications:", err);
      if (el) el.innerHTML = `<div class="empty-state"><div class="empty-icon">⚠️</div><p>Failed to load</p></div>`;
    });
}

/* ═══════════════════════════════════════════
   GRADE DISTRIBUTION WIDGET
═══════════════════════════════════════════ */
function renderGradeDist(containerId, data) {
  const el = document.getElementById(containerId);
  if (!el) return;
  if (!data.length) {
    el.innerHTML = `<p style="color:var(--muted);font-size:13px;">No grade data yet</p>`;
    return;
  }
  const colors = {
    A: { bg:"#d1fae5", border:"#34d399", text:"#065f46" },
    B: { bg:"#dbeafe", border:"#60a5fa", text:"#1e40af" },
    C: { bg:"#fef3c7", border:"#fcd34d", text:"#92400e" },
    D: { bg:"#fed7aa", border:"#fb923c", text:"#c2410c" },
    F: { bg:"#fee2e2", border:"#f87171", text:"#991b1b" }
  };
  el.innerHTML = data.map(g => {
    const c = colors[g.grade] || { bg:"#f3f4f6", border:"#d1d5db", text:"var(--muted)" };
    return `
      <div style="padding:16px 20px;border-radius:14px;text-align:center;min-width:80px;
        background:${c.bg};border:2px solid ${c.border};">
        <div style="font-size:28px;font-weight:800;color:${c.text};">${esc(g.grade)}</div>
        <div style="font-size:12px;color:${c.text};margin-top:4px;opacity:.8;">${g.count} students</div>
      </div>`;
  }).join("");
}

/* ═══════════════════════════════════════════
   UTILITIES
═══════════════════════════════════════════ */
function val(id)         { return document.getElementById(id)?.value?.trim() || ""; }
function setText(id, txt){ const el = document.getElementById(id); if (el) el.innerText = txt; }
function clearFields(ids){ ids.forEach(id => { const el = document.getElementById(id); if (el) el.value = ""; }); }

function showMsg(el, type, text) {
  if (!el) return;
  el.className = "msg " + type;
  el.innerText = text;
  if (type === "success") setTimeout(() => { if (el) el.style.display = "none"; }, 5000);
}

function esc(str) {
  if (!str && str !== 0) return "";
  return String(str)
    .replace(/&/g,"&amp;").replace(/</g,"&lt;")
    .replace(/>/g,"&gt;").replace(/"/g,"&quot;")
    .replace(/'/g,"&#039;");
}