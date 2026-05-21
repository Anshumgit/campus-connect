"use strict";
/* ============================================================
   faculty-students.js
   Handles:
   1. All Students — shows only students enrolled in THIS faculty's courses
   2. Mark Attendance — course picker → batch picker → session details → P/L/A per student
   3. Performance — per-course attendance table
   4. Enter Grade — course → student dropdown (only enrolled)
============================================================ */

/* ── STATE ── */
let allStudents = [];   // flat list with course_id + course_name per row
let myCourses   = [];
let selCourse   = null; // { id, name, code, ... }
let selBatch    = null; // { id, name, type }
let attStudents = [];   // students loaded for current session
let attState    = {};   // { studentId: 'present'|'late'|'absent' }

/* ════════════════════════════════════
   INIT
════════════════════════════════════ */
document.addEventListener("DOMContentLoaded", () => {
  loadFacultyInfo();
  loadMyCourses().then(() => loadEnrolledStudents());

  // Set today's date
  const d = document.getElementById("sessDate");
  if (d) d.value = new Date().toISOString().split("T")[0];
});

function loadFacultyInfo() {
  fetch("/faculty/data", { credentials: "include" })
    .then(r => r.json())
    .then(d => {
      setText("facultyName",  d.name || "Faculty");
      setText("avatarLetter", (d.name || "F")[0].toUpperCase());
    }).catch(() => {});
}

/* ════════════════════════════════════
   COURSES — load once, populate all dropdowns
════════════════════════════════════ */
function loadMyCourses() {
  return fetch("/faculty/courses/my", { credentials: "include" })
    .then(r => r.json())
    .then(courses => {
      myCourses = courses;

      const opts = courses.map(c =>
        `<option value="${c.id}">${esc(c.name)}${c.code ? " (" + esc(c.code) + ")" : ""}</option>`
      ).join("");

      // Course filter (All Students tab)
      const listSel = document.getElementById("courseFilterList");
      if (listSel) listSel.innerHTML = `<option value="">All My Courses</option>` + opts;

      // Course filter (Performance tab)
      const perfSel = document.getElementById("courseFilterPerf");
      if (perfSel) perfSel.innerHTML = `<option value="">All My Courses</option>` + opts;

      // Course dropdown (Grade tab)
      const gradeSel = document.getElementById("gradeCourse");
      if (gradeSel) gradeSel.innerHTML = `<option value="">Select Course</option>` + opts;

      // Attendance course cards
      renderAttCourseCards(courses);
    })
    .catch(() => { myCourses = []; });
}

/* ════════════════════════════════════
   TAB 1 — ALL STUDENTS
   API: GET /faculty/students/enrolled
════════════════════════════════════ */
function loadEnrolledStudents() {
  fetch("/faculty/students/enrolled", { credentials: "include" })
    .then(r => r.json())
    .then(students => {
      allStudents = students;
      setText("studentCountLabel",
        `${students.length} student${students.length !== 1 ? "s" : ""} across all your courses`);
      renderStudentCards(students);
    })
    .catch(() => {
      // Fallback to old endpoint
      fetch("/faculty/students/list", { credentials: "include" })
        .then(r => r.json())
        .then(s => { allStudents = s; renderStudentCards(s); })
        .catch(() => {
          setText("studentCountLabel", "Failed to load");
          document.getElementById("studentList").innerHTML =
            `<div class="empty-state"><div class="empty-icon">❌</div><p>Could not load students. Check your network.</p></div>`;
        });
    });
}

function renderStudentCards(students) {
  const el = document.getElementById("studentList");
  if (!el) return;

  if (!students.length) {
    el.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">👨‍🎓</div>
        <p>No students found. Students must enroll in your courses using the enrollment key.</p>
      </div>`;
    return;
  }

  el.innerHTML = students.map(s => {
    const lecPct = s.lec_pct ?? s.attendance_pct ?? s.attendance ?? null;
    const attCls = lecPct === null ? "badge-blue"
                 : lecPct >= 75   ? "badge-green"
                 : lecPct >= 60   ? "badge-amber"
                                  : "badge-red";
    return `
      <div class="student-card">
        <div class="student-avatar">${(s.username || "?")[0].toUpperCase()}</div>
        <div class="student-info">
          <div class="student-name">${esc(s.username)}</div>
          <div class="student-meta">
            ${s.email      ? esc(s.email)               : ""}
            ${s.prn        ? " · PRN: " + esc(s.prn)    : ""}
            ${s.class_name ? " · " + esc(s.class_name)  : ""}
          </div>
        </div>
        <div class="student-badges">
          ${s.course_name ? `<span class="badge badge-purple">📚 ${esc(s.course_name)}</span>` : ""}
          ${lecPct !== null
            ? `<span class="badge ${attCls}">✅ ${lecPct}%</span>`
            : `<span class="badge badge-blue">No att.</span>`}
          ${s.gpa ? `<span class="badge badge-teal">GPA ${s.gpa}</span>` : ""}
        </div>
      </div>`;
  }).join("");
}

function filterStudents() {
  const q      = (document.getElementById("searchStudent")?.value || "").toLowerCase();
  const course = document.getElementById("courseFilterList")?.value || "";

  const filtered = allStudents.filter(s => {
    const matchQ = !q ||
      (s.username   || "").toLowerCase().includes(q) ||
      (s.prn        || "").toLowerCase().includes(q) ||
      (s.email      || "").toLowerCase().includes(q) ||
      (s.class_name || "").toLowerCase().includes(q);
    const matchC = !course || String(s.course_id) === String(course);
    return matchQ && matchC;
  });

  renderStudentCards(filtered);
  setText("studentCountLabel", `${filtered.length} of ${allStudents.length} students`);
}

/* ════════════════════════════════════
   TAB 2 — MARK ATTENDANCE
   Flow: pick course → pick batch → session details → mark P/L/A → save
════════════════════════════════════ */
function renderAttCourseCards(courses) {
  const el = document.getElementById("attendCourseList");
  if (!el) return;

  if (!courses.length) {
    el.innerHTML = `
      <div class="empty-state" style="grid-column:1/-1;">
        <div class="empty-icon">📚</div>
        <p>No courses yet. <a href="/faculty/courses" style="color:var(--accent2);font-weight:600;">Create one →</a></p>
      </div>`;
    return;
  }

  el.innerHTML = courses.map(c => `
    <div class="pick-card ${selCourse?.id === c.id ? "sel" : ""}"
      onclick="selectAttCourse(${c.id})">
      <div class="pick-card-name">${esc(c.name)}</div>
      <div class="pick-card-meta">
        ${c.code            ? esc(c.code) + " · "             : ""}
        ${c.enrolled_count !== undefined ? c.enrolled_count + " students" : ""}
        ${c.batch_count    !== undefined ? " · " + c.batch_count + " batch" + (c.batch_count !== 1 ? "es" : "") : ""}
      </div>
    </div>`).join("");
}

function selectAttCourse(courseId) {
  selCourse = myCourses.find(c => c.id === courseId) || null;
  selBatch  = null;

  // Re-render course cards to show selection
  renderAttCourseCards(myCourses);

  // Reset downstream panels
  document.getElementById("attendBatchWrap").style.display    = "none";
  document.getElementById("attendSessionWrap").style.display  = "none";
  document.getElementById("attendMarkWrap").innerHTML = `
    <div class="empty-state">
      <div class="empty-icon">👈</div>
      <p>Select a batch to continue</p>
    </div>`;

  // Load batches for this course
  fetch("/faculty/batches/" + courseId, { credentials: "include" })
    .then(r => r.json())
    .then(batches => {
      const batchEl = document.getElementById("attendBatchList");
      document.getElementById("attendBatchWrap").style.display = "block";

      if (!batches.length) {
        batchEl.innerHTML = `
          <div style="font-size:13px;color:var(--muted);">
            No batches for this course.
            <a href="/faculty/attendance" style="color:var(--accent2);font-weight:600;">
              Create batches in the Attendance portal →
            </a>
          </div>`;
        return;
      }

      batchEl.innerHTML = batches.map(b => `
        <div class="pick-card"
          onclick="selectAttBatch(${b.id}, '${esc(b.name)}', '${esc(b.type)}', this)">
          <div class="pick-card-name">${esc(b.name)}</div>
          <div class="pick-card-meta">${b.type} · ${b.student_count || 0} students</div>
        </div>`).join("");
    })
    .catch(() => {
      document.getElementById("attendBatchWrap").style.display = "block";
      document.getElementById("attendBatchList").innerHTML =
        `<div style="font-size:13px;color:var(--muted);">Failed to load batches</div>`;
    });
}

function selectAttBatch(id, name, type, cardEl) {
  selBatch = { id, name, type };

  // Mark selected batch card
  document.querySelectorAll("#attendBatchList .pick-card").forEach(c => c.classList.remove("sel"));
  if (cardEl) cardEl.classList.add("sel");

  // Pre-fill session type to match batch type
  const st = document.getElementById("sessType");
  if (st && ["Lecture", "Lab", "Tutorial"].includes(type)) st.value = type;

  document.getElementById("attendSessionWrap").style.display = "block";
}

function loadStudentsForAttendance() {
  if (!selBatch) { showAlert("Please select a batch first"); return; }
  const sessDate = document.getElementById("sessDate")?.value;
  if (!sessDate)  { showAlert("Please select a date"); return; }

  const wrap = document.getElementById("attendMarkWrap");
  wrap.innerHTML = `<div class="empty-state"><div class="empty-icon">⏳</div><p>Loading students...</p></div>`;

  fetch("/faculty/attendance/batch-students/" + selBatch.id, { credentials: "include" })
    .then(r => r.json())
    .then(students => {
      attStudents = students;
      attState    = {};
      students.forEach(s => { attState[s.id] = "absent"; });
      renderMarkPanel(students);
    })
    .catch(() => {
      wrap.innerHTML = `<div class="empty-state"><div class="empty-icon">❌</div><p>Failed to load students</p></div>`;
    });
}

function renderMarkPanel(students) {
  const wrap = document.getElementById("attendMarkWrap");

  if (!students.length) {
    wrap.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">👨‍🎓</div>
        <p>No students in this batch. Students need to enroll and select this batch.</p>
      </div>`;
    return;
  }

  wrap.innerHTML = `
    <div class="att-header">
      <div class="att-header-title">✅ Mark Attendance</div>
      <div class="att-header-sub">
        ${esc(selCourse?.name || "—")} › ${esc(selBatch?.name || "—")} › ${document.getElementById("sessType")?.value || "Lecture"}
      </div>
    </div>

    <div class="summary-bar">
      <div class="sum-item"><div class="sum-dot present"></div><span id="sumP">0 Present</span></div>
      <div class="sum-item"><div class="sum-dot late"></div><span id="sumL">0 Late</span></div>
      <div class="sum-item"><div class="sum-dot absent"></div><span id="sumA">0 Absent</span></div>
      <span class="sum-pct" id="sumPct">0%</span>
    </div>

    <div class="quick-row">
      <span class="quick-label">Mark all:</span>
      <button class="mark-all-btn present" onclick="markAllAtt('present')">✅ Present</button>
      <button class="mark-all-btn late"    onclick="markAllAtt('late')">⏰ Late</button>
      <button class="mark-all-btn absent"  onclick="markAllAtt('absent')">❌ Absent</button>
      <input class="search-input" placeholder="🔍 Search student…"
        oninput="filterAttRows(this.value)"
        style="margin-left:auto;width:180px;">
    </div>

    <div class="att-list-header">
      <span>Student</span><span>PRN</span><span style="text-align:center;">P</span>
      <span style="text-align:center;">L</span><span style="text-align:center;">A</span>
    </div>
    <div class="att-students-wrap" id="attStudentRows">
      ${students.map(s => renderAttRow(s)).join("")}
    </div>

    <div class="submit-row">
      <button class="btn btn-primary" onclick="submitAttendance()" id="attSubmitBtn">
        💾 Save Attendance
      </button>
      <span class="submit-hint">Unmarked students = Absent</span>
    </div>
    <div id="attMsg" class="msg"></div>`;

  updateSummary();
}

function renderAttRow(s) {
  const st = attState[s.id] || "absent";
  return `
    <div class="att-row" id="arow-${s.id}" data-name="${(s.username || "").toLowerCase()}">
      <div class="att-row-name">${esc(s.username)}</div>
      <div class="att-row-prn">${esc(s.prn || "—")}</div>
      <button class="status-btn ${st === "present" ? "P" : ""}"
        onclick="setStatus(${s.id},'present',this)">P</button>
      <button class="status-btn ${st === "late" ? "L" : ""}"
        onclick="setStatus(${s.id},'late',this)">L</button>
      <button class="status-btn ${st === "absent" ? "A" : ""}"
        onclick="setStatus(${s.id},'absent',this)">A</button>
    </div>`;
}

function setStatus(studentId, status, btn) {
  attState[studentId] = status;
  const row = document.getElementById("arow-" + studentId);
  if (row) {
    row.querySelectorAll(".status-btn").forEach(b => b.className = "status-btn");
    btn.className = "status-btn " +
      (status === "present" ? "P" : status === "late" ? "L" : "A");
  }
  updateSummary();
}

function markAllAtt(status) {
  attStudents.forEach(s => { attState[s.id] = status; });
  const rows = document.getElementById("attStudentRows");
  if (rows) rows.innerHTML = attStudents.map(s => renderAttRow(s)).join("");
  updateSummary();
}

function filterAttRows(q) {
  const lower = q.toLowerCase();
  document.querySelectorAll(".att-row").forEach(row => {
    row.style.display = (!lower || (row.dataset.name || "").includes(lower)) ? "" : "none";
  });
}

function updateSummary() {
  const vals    = Object.values(attState);
  const present = vals.filter(v => v === "present").length;
  const late    = vals.filter(v => v === "late").length;
  const absent  = vals.filter(v => v === "absent").length;
  const total   = vals.length;
  const pct     = total ? Math.round(((present + late) / total) * 100) : 0;
  setText("sumP", present + " Present");
  setText("sumL", late    + " Late");
  setText("sumA", absent  + " Absent");
  setText("sumPct", pct   + "%");
}

function submitAttendance() {
  if (!selCourse?.id || !selBatch?.id) { showAlert("No course/batch selected"); return; }
  const sessDate = document.getElementById("sessDate")?.value;
  const sessType = document.getElementById("sessType")?.value || "Lecture";
  const topic    = (document.getElementById("sessTopic")?.value || "").trim();
  if (!sessDate) { showAlert("Please select a date"); return; }
  if (!Object.keys(attState).length) { showAlert("No students loaded"); return; }

  const records = Object.entries(attState).map(([student_id, status]) => ({
    student_id: parseInt(student_id), status
  }));

  const btn   = document.getElementById("attSubmitBtn");
  const msgEl = document.getElementById("attMsg");
  if (btn) { btn.disabled = true; btn.innerText = "⏳ Saving..."; }

  fetch("/faculty/attendance/session", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      course_id:    selCourse.id,
      batch_id:     selBatch.id,
      session_type: sessType,
      session_date: sessDate,
      topic,
      records
    })
  })
  .then(r => r.json())
  .then(d => {
    if (btn) { btn.disabled = false; btn.innerText = "💾 Save Attendance"; }
    if (d.success) {
      showMsg(msgEl, "success",
        `✅ Saved! ${d.present || 0} present out of ${d.total || records.length}.`);
      // Reset state
      attStudents.forEach(s => { attState[s.id] = "absent"; });
      const rows = document.getElementById("attStudentRows");
      if (rows) rows.innerHTML = attStudents.map(s => renderAttRow(s)).join("");
      updateSummary();
      const topicEl = document.getElementById("sessTopic");
      if (topicEl) topicEl.value = "";
    } else {
      showMsg(msgEl, "error", "❌ " + (d.message || "Save failed"));
    }
  })
  .catch(() => {
    if (btn) { btn.disabled = false; btn.innerText = "💾 Save Attendance"; }
    showMsg(document.getElementById("attMsg"), "error", "❌ Network error");
  });
}

/* ════════════════════════════════════
   TAB 3 — PERFORMANCE
   API: GET /faculty/courses/:id/students  OR  /faculty/students/enrolled
════════════════════════════════════ */
function loadPerformance() {
  const courseId = document.getElementById("courseFilterPerf")?.value || "";
  const tbody    = document.getElementById("perfTableBody");
  if (tbody) tbody.innerHTML =
    `<tr><td colspan="6" class="table-empty">⏳ Loading...</td></tr>`;

  const url = courseId
    ? `/faculty/courses/${courseId}/students`
    : `/faculty/students/enrolled`;

  fetch(url, { credentials: "include" })
    .then(r => r.json())
    .then(students => {
      if (!tbody) return;
      if (!students.length) {
        tbody.innerHTML = `<tr><td colspan="6" class="table-empty">No students found</td></tr>`;
        return;
      }
      tbody.innerHTML = students.map((s, i) => {
        const lecPct = s.lec_pct ?? s.attendance_pct ?? s.attendance ?? null;
        const labPct = s.lab_pct ?? null;
        return `<tr>
          <td style="color:var(--muted);font-size:12px;">${i + 1}</td>
          <td>
            <div style="font-weight:600;">${esc(s.username)}</div>
            <div style="font-size:11px;color:var(--muted);">${esc(s.email || "")}</div>
          </td>
          <td><span class="badge badge-blue">${esc(s.prn || "—")}</span></td>
          <td>${esc(s.course_name || s.class_name || "—")}</td>
          <td>${attBadge(lecPct)}</td>
          <td>${labPct !== null ? attBadge(labPct)
                : '<span style="font-size:12px;color:var(--muted);">N/A</span>'}</td>
        </tr>`;
      }).join("");
    })
    .catch(() => {
      if (tbody) tbody.innerHTML =
        `<tr><td colspan="6" class="table-empty">Failed to load data</td></tr>`;
    });
}

function attBadge(pct) {
  if (pct === null || pct === undefined)
    return '<span style="font-size:12px;color:var(--muted);">N/A</span>';
  const cls = pct >= 75 ? "badge-green" : pct >= 60 ? "badge-amber" : "badge-red";
  return `<span class="badge ${cls}">${pct}%</span>`;
}

/* ════════════════════════════════════
   TAB 4 — ENTER GRADE
   API: POST /faculty/grade/add
════════════════════════════════════ */
function loadStudentsForGrade() {
  const courseId = document.getElementById("gradeCourse")?.value;
  const sel      = document.getElementById("gradeStudent");
  if (!sel) return;
  sel.innerHTML = `<option value="">Select Student</option>`;
  if (!courseId) return;

  fetch(`/faculty/courses/${courseId}/students`, { credentials: "include" })
    .then(r => r.json())
    .then(students => {
      sel.innerHTML = `<option value="">Select Student</option>` +
        students.map(s =>
          `<option value="${s.id}">${esc(s.username)}${s.prn ? " (" + esc(s.prn) + ")" : ""}</option>`
        ).join("");
    })
    .catch(() => {});
}

function enterGrade() {
  const courseId  = document.getElementById("gradeCourse")?.value || null;
  const studentId = document.getElementById("gradeStudent")?.value;
  const subject   = (document.getElementById("gradeSubject")?.value || "").trim();
  const grade     = document.getElementById("gradeValue")?.value;
  const marks     = document.getElementById("gradeMarks")?.value;
  const msgEl     = document.getElementById("gradeMsg");

  if (!studentId) { showMsg(msgEl, "error", "⚠️ Please select a student"); return; }
  if (!grade)     { showMsg(msgEl, "error", "⚠️ Please select a grade");   return; }
  showMsg(msgEl, "success", "⏳ Saving...");

  fetch("/faculty/grade/add", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      user_id:   studentId,
      course_id: courseId,
      subject:   subject   || null,
      grade,
      marks:     marks !== "" ? parseFloat(marks) : null
    })
  })
  .then(r => r.json())
  .then(d => {
    if (d.success) {
      showMsg(msgEl, "success", "✅ Grade saved!");
      document.getElementById("gradeMarks").value   = "";
      document.getElementById("gradeSubject").value = "";
      loadRecentGrades();
    } else {
      showMsg(msgEl, "error", "❌ " + (d.message || "Failed"));
    }
  })
  .catch(() => showMsg(msgEl, "error", "❌ Network error"));
}

function loadRecentGrades() {
  fetch("/faculty/grades/list", { credentials: "include" })
    .then(r => r.json())
    .then(rows => {
      const el = document.getElementById("recentGradesList");
      if (!el) return;
      if (!rows.length) {
        el.innerHTML = `<div class="empty-state"><div class="empty-icon">🎓</div><p>No grades entered yet</p></div>`;
        return;
      }
      const colors = {
        "A+":"#065f46","A":"#065f46","B+":"#1e40af","B":"#1e40af",
        "C+":"#92400e","C":"#92400e","D":"#c2410c","F":"#991b1b"
      };
      el.innerHTML = rows.slice(0, 12).map(r => `
        <div class="grade-recent-row">
          <span class="grade-letter" style="color:${colors[r.grade] || "var(--muted)"};">
            ${esc(r.grade)}
          </span>
          <div class="grade-info">
            <div class="grade-student">${esc(r.username || "—")}</div>
            <div class="grade-subject">${esc(r.subject || r.course_name || "—")}</div>
          </div>
          ${r.marks !== null && r.marks !== undefined
            ? `<span class="grade-marks">${r.marks}</span>` : ""}
        </div>`).join("");
    })
    .catch(() => {});
}

/* ════════════════════════════════════
   TAB SWITCHING
════════════════════════════════════ */
function showTab(tab, btn) {
  ["listTab", "attendTab", "perfTab", "gradeTab"].forEach(t => {
    const el = document.getElementById(t);
    if (el) el.style.display = t === tab ? "block" : "none";
  });
  document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
  if (btn) btn.classList.add("active");

  if (tab === "perfTab")  loadPerformance();
  if (tab === "gradeTab") loadRecentGrades();
}

/* ════════════════════════════════════
   UTILITIES
════════════════════════════════════ */
function setText(id, text) {
  const el = document.getElementById(id);
  if (el) el.innerText = text;
}

function showMsg(el, type, text) {
  if (!el) return;
  el.className = "msg " + type;
  el.innerText = text;
}

function showAlert(msg) {
  // Use a non-blocking message if possible, fallback to alert
  const msgEl = document.getElementById("attMsg");
  if (msgEl) { showMsg(msgEl, "error", "⚠️ " + msg); }
  else        { alert(msg); }
}

function esc(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}