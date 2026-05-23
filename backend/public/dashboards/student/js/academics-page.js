"use strict";
/* ============================================================
   academics-page.js
   Tabs: Attendance (overall + course-wise) | Assignments
   - Assignments: per-course, upload modal, overdue label,
     auto-hide 3 days after deadline, completion counter
============================================================ */

let allAssignmentsData = [];   // raw list for filter
let courseFilterList   = [];   // for dropdown

/* ── TAB SWITCHER ── */
function showTab(name, btn) {
  document.querySelectorAll(".tab-panel").forEach(p => {
    p.style.display = "none";
    p.classList.remove("active");
  });
  document.querySelectorAll(".tab").forEach(t => t.classList.remove("active"));

  const panel = document.getElementById("tab-" + name);
  if (panel) { panel.style.display = "block"; panel.classList.add("active"); }
  if (btn) btn.classList.add("active");
}

/* ── INIT ── */
document.addEventListener("DOMContentLoaded", () => {
  loadOverallAttendance();
  loadCourseWiseAttendance();
  loadAllAssignments();
});

/* ══════════════════════════════════════════
   ATTENDANCE
══════════════════════════════════════════ */
function loadOverallAttendance() {
  fetch("/dashboard/academic/attendance", { credentials: "include" })
    .then(r => r.json())
    .then(d => {
      const pct    = d.attendance || 0;
      const pctEl  = document.getElementById("overallAttPct");
      const barEl  = document.getElementById("overallAttBar");
      const noteEl = document.getElementById("overallAttNote");
      const chips  = document.getElementById("overallAttChips");

      if (pctEl) pctEl.innerText = pct + "%";
      if (barEl) barEl.style.width = Math.min(pct, 100) + "%";

      if (noteEl) {
        if (pct >= 75) {
          noteEl.innerText = "✅ Attendance is good — keep it up!";
          noteEl.style.color = "#22c55e";
        } else if (pct >= 60) {
          noteEl.innerText = "⚠️ Below 75% — attendance needs improvement";
          noteEl.style.color = "#f59e0b";
        } else {
          noteEl.innerText = "❌ Critical — attend classes regularly to avoid shortage";
          noteEl.style.color = "#ef4444";
        }
      }

      // Summary chips
      if (chips && d.present !== undefined) {
        chips.innerHTML = `
          <span style="background:#dcfce7;color:#166534;padding:5px 14px;border-radius:20px;font-size:12px;font-weight:700;">
            ✅ Present: ${d.present || 0}
          </span>
          <span style="background:#fee2e2;color:#991b1b;padding:5px 14px;border-radius:20px;font-size:12px;font-weight:700;">
            ❌ Absent: ${d.absent || 0}
          </span>
          ${d.total ? `<span style="background:#f3f4f6;color:#374151;padding:5px 14px;border-radius:20px;font-size:12px;font-weight:700;">
            📅 Total: ${d.total}
          </span>` : ""}`;
      }
    })
    .catch(() => {
      const el = document.getElementById("overallAttPct");
      if (el) el.innerText = "N/A";
    });
}

function loadCourseWiseAttendance() {
  const container = document.getElementById("courseAttendanceList");
  const countEl   = document.getElementById("enrolledCourseCount");
  if (!container) return;

  fetch("/courses/my", { credentials: "include" })
    .then(r => r.json())
    .then(courses => {
      if (countEl) countEl.innerText = courses.length
        ? `${courses.length} course${courses.length !== 1 ? "s" : ""} enrolled`
        : "";

      if (!courses.length) {
        container.innerHTML = `
          <div class="no-courses-msg">
            <div class="icon">📚</div>
            <p>No courses enrolled yet.</p>
            <p style="font-size:13px;margin-top:6px;">Enroll in courses to see subject-wise attendance.</p>
          </div>`;
        return;
      }

      container.innerHTML = courses.map(c => {
        const lecPct  = c.lec_pct;
        const labPct  = c.lab_pct;
        const mainPct = lecPct !== null ? lecPct : (labPct !== null ? labPct : null);

        const pctClass   = mainPct === null ? "" : mainPct >= 75 ? "att-pct-good" : mainPct >= 60 ? "att-pct-warn" : "att-pct-crit";
        const badgeClass = mainPct === null ? "" : mainPct >= 75 ? "att-badge-good" : mainPct >= 60 ? "att-badge-warn" : "att-badge-crit";
        const badgeText  = mainPct === null ? "No data" : mainPct >= 75 ? "✅ Good" : mainPct >= 60 ? "⚠️ Warning" : "❌ Critical";
        const barColor   = mainPct === null ? "#e5e7eb" : mainPct >= 75 ? "linear-gradient(90deg,#16a34a,#22c55e)"
                         : mainPct >= 60 ? "linear-gradient(90deg,#d97706,#fbbf24)"
                         : "linear-gradient(90deg,#dc2626,#ef4444)";

        return `
          <div class="course-att-card">
            <div class="course-att-header">
              <div>
                <div class="course-att-name">${esc(c.name)}</div>
                <div class="course-att-meta">
                  👨‍🏫 ${esc(c.faculty_name || "—")}
                  ${c.code ? ` · ${esc(c.code)}` : ""}
                  ${c.semester ? ` · Sem ${c.semester}` : ""}
                  ${c.batch_name ? ` · ${esc(c.batch_name)}` : ""}
                </div>
              </div>
              <div style="text-align:right;">
                ${mainPct !== null
                  ? `<span class="course-att-pct ${pctClass}">${mainPct}%</span>
                     <span class="att-status-badge ${badgeClass}">${badgeText}</span>`
                  : `<span style="font-size:13px;color:var(--muted);">No sessions yet</span>`}
              </div>
            </div>

            <div class="att-type-row">
              ${lecPct !== null
                ? `<span class="att-type-chip att-chip-lec">
                     📖 Lecture: <strong>${lecPct}%</strong>
                     (${c.lec_attended}/${c.lec_total})
                   </span>`
                : `<span class="att-type-chip att-chip-lec" style="opacity:.5;">📖 No lecture data</span>`}
              ${labPct !== null
                ? `<span class="att-type-chip att-chip-lab">
                     🔬 Lab: <strong>${labPct}%</strong>
                     (${c.lab_attended}/${c.lab_total})
                   </span>`
                : ""}
            </div>

            ${mainPct !== null ? `
              <div style="margin-top:12px;">
                <div style="height:6px;background:var(--light,#f3f4f6);border-radius:6px;overflow:hidden;">
                  <div style="height:100%;width:${Math.min(mainPct,100)}%;
                    background:${barColor};border-radius:6px;transition:width .5s ease;"></div>
                </div>
              </div>` : ""}

            ${c.pending_assignments > 0
              ? `<div style="margin-top:10px;">
                   <span style="background:#fef3c7;color:#92400e;padding:3px 12px;
                     border-radius:20px;font-size:12px;font-weight:600;">
                     📝 ${c.pending_assignments} pending assignment${c.pending_assignments !== 1 ? "s" : ""}
                   </span>
                 </div>`
              : ""}
          </div>`;
      }).join("");
    })
    .catch(() => {
      container.innerHTML = `<p style="color:var(--muted);">Unable to load course attendance.</p>`;
    });
}

/* ══════════════════════════════════════════
   ASSIGNMENTS
   Loads all enrolled courses, then fetches
   assignments per course, merges + renders
══════════════════════════════════════════ */
function loadAllAssignments() {
  const el = document.getElementById("assignmentList");
  if (el) el.innerHTML = `<p style="color:var(--muted);">Loading...</p>`;

  // First get enrolled courses for the filter dropdown
  fetch("/courses/my", { credentials: "include" })
    .then(r => r.json())
    .then(async courses => {
      courseFilterList = courses;

      // Populate filter dropdown
      const sel = document.getElementById("assignCourseFilter");
      if (sel) {
        sel.innerHTML = `<option value="">📚 All Courses</option>` +
          courses.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("");
      }

      if (!courses.length) {
        if (el) el.innerHTML = `<p style="color:var(--muted);font-style:italic;">No courses enrolled. Enroll in courses to see assignments.</p>`;
        updateCompletionCounter(0, 0);
        return;
      }

      // Fetch assignments for each course in parallel
      const now = new Date();
      const cutoff = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000); // 3 days ago

      const perCourse = await Promise.all(
        courses.map(c =>
          fetch(`/courses/${c.id}/assignments`, { credentials: "include" })
            .then(r => r.json())
            .then(assignments => assignments.map(a => ({ ...a, course_name: c.name, course_id: c.id })))
            .catch(() => [])
        )
      );

      // Flatten + filter out items >3 days overdue
      let all = perCourse.flat().filter(a => {
        if (!a.due_date) return true;
        const due = new Date(a.due_date);
        return due >= cutoff; // keep if due date is within last 3 days or future
      });

      // Sort: upcoming first, then by due date
      all.sort((a, b) => {
        const da = a.due_date ? new Date(a.due_date) : new Date("9999");
        const db = b.due_date ? new Date(b.due_date) : new Date("9999");
        return da - db;
      });

      allAssignmentsData = all;
      renderAssignments(all);

      // Completion counter: submitted vs total (excluding >3d overdue already filtered)
      // Total = all fetched before cutoff filter
      const allBeforeCutoff = perCourse.flat();
      const submitted = allBeforeCutoff.filter(a => a.submission_id).length;
      updateCompletionCounter(submitted, allBeforeCutoff.length);
    })
    .catch(() => {
      if (el) el.innerHTML = `<p style="color:var(--muted);">Failed to load assignments.</p>`;
    });
}

function updateCompletionCounter(submitted, total) {
  const el = document.getElementById("assignCompletionText");
  if (el) el.innerText = `${submitted} / ${total}`;
}

function filterAssignmentsByCourse() {
  const courseId = document.getElementById("assignCourseFilter")?.value || "";
  const filtered = courseId
    ? allAssignmentsData.filter(a => String(a.course_id) === String(courseId))
    : allAssignmentsData;
  renderAssignments(filtered);
}

function renderAssignments(assignments) {
  const el  = document.getElementById("assignmentList");
  if (!el) return;

  if (!assignments.length) {
    el.innerHTML = `
      <div style="text-align:center;padding:40px 20px;color:var(--muted);">
        <div style="font-size:40px;margin-bottom:12px;">🎉</div>
        <div style="font-weight:600;">No assignments to show!</div>
        <div style="font-size:13px;margin-top:6px;">All caught up.</div>
      </div>`;
    return;
  }

  const now = new Date();

  el.innerHTML = assignments.map(a => {
    const dueDate    = a.due_date ? new Date(a.due_date) : null;
    const isOverdue  = dueDate && dueDate < now;
    const isSubmitted = !!a.submission_id;

    // Days remaining / overdue
    let dueBadge = "";
    if (dueDate) {
      const diffMs   = dueDate - now;
      const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
      if (isOverdue) {
        const overdueBy = Math.abs(diffDays);
        dueBadge = `<span style="background:#fee2e2;color:#991b1b;padding:3px 10px;
          border-radius:20px;font-size:11px;font-weight:700;">
          🔴 Overdue${overdueBy > 0 ? ` (${overdueBy}d ago)` : ""}
        </span>`;
      } else if (diffDays <= 2) {
        dueBadge = `<span style="background:#fef3c7;color:#92400e;padding:3px 10px;
          border-radius:20px;font-size:11px;font-weight:700;">
          ⚠️ Due in ${diffDays} day${diffDays !== 1 ? "s" : ""}
        </span>`;
      } else {
        dueBadge = `<span style="background:#f0fdf4;color:#166534;padding:3px 10px;
          border-radius:20px;font-size:11px;font-weight:700;">
          📅 Due in ${diffDays} days
        </span>`;
      }
    }

    const statusBadge = isSubmitted
      ? `<span style="background:#dcfce7;color:#166534;padding:4px 12px;border-radius:20px;font-size:12px;font-weight:700;">✅ Submitted</span>`
      : `<span style="background:#f3f4f6;color:#374151;padding:4px 12px;border-radius:20px;font-size:12px;font-weight:700;">📤 Not Submitted</span>`;

    const gradeInfo = (a.marks !== null && a.marks !== undefined)
      ? `<div style="margin-top:8px;padding:8px 14px;background:#d1fae5;border-radius:10px;
           font-size:13px;font-weight:600;color:#065f46;display:inline-block;">
           🎯 Marks: ${a.marks}${a.max_marks ? ` / ${a.max_marks}` : ""}
           ${a.feedback ? ` · <span style="font-weight:400;">${esc(a.feedback)}</span>` : ""}
         </div>`
      : "";

    // Border color based on state
    const borderColor = isSubmitted ? "#22c55e" : isOverdue ? "#ef4444" : "#6366f1";

    return `
      <div style="padding:18px;border-radius:14px;background:white;
        border:1.5px solid ${borderColor};margin-bottom:14px;
        box-shadow:0 2px 8px rgba(0,0,0,.04);transition:box-shadow .2s;">

        <div style="display:flex;justify-content:space-between;align-items:flex-start;
          gap:10px;flex-wrap:wrap;">
          <div style="flex:1;min-width:0;">
            <div style="font-weight:700;font-size:15px;color:var(--ink);">${esc(a.title)}</div>
            <div style="font-size:12px;color:var(--muted);margin-top:4px;display:flex;gap:8px;flex-wrap:wrap;">
              <span style="background:#eef2ff;color:#4338ca;padding:2px 10px;border-radius:12px;font-weight:600;">
                📚 ${esc(a.course_name || "—")}
              </span>
              ${a.subject ? `<span>📘 ${esc(a.subject)}</span>` : ""}
              ${dueDate ? `<span>🗓 ${dueDate.toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"})}</span>` : ""}
            </div>
            ${a.description ? `<div style="font-size:13px;color:var(--muted);margin-top:8px;">${esc(a.description)}</div>` : ""}
            ${gradeInfo}
          </div>
          <div style="display:flex;flex-direction:column;align-items:flex-end;gap:6px;flex-shrink:0;">
            ${dueBadge}
            ${statusBadge}
          </div>
        </div>

        <!-- Action row -->
        <div style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap;">
          ${!isSubmitted && !isOverdue
            ? `<button onclick="openSubmitModal(${a.id}, '${esc(a.title)}')"
                style="padding:8px 18px;border-radius:10px;border:none;
                  background:linear-gradient(135deg,#6366f1,#8b5cf6);color:white;
                  font-weight:700;font-size:13px;cursor:pointer;">
                📤 Submit
               </button>`
            : ""}
          ${isSubmitted
            ? `<button onclick="openSubmitModal(${a.id}, '${esc(a.title)}')"
                style="padding:8px 18px;border-radius:10px;border:1.5px solid #22c55e;
                  background:white;color:#166534;font-weight:700;font-size:13px;cursor:pointer;">
                🔄 Resubmit
               </button>`
            : ""}
          ${a.submission_file
            ? `<a href="${a.submission_file}" target="_blank"
                style="padding:8px 18px;border-radius:10px;border:1.5px solid var(--border);
                  background:white;color:var(--ink);font-weight:600;font-size:13px;text-decoration:none;">
                📥 My Submission
               </a>`
            : ""}
        </div>
      </div>`;
  }).join("");
}

/* ══════════════════════════════════════════
   SUBMIT MODAL
══════════════════════════════════════════ */
function openSubmitModal(assignmentId, title) {
  document.getElementById("submitAssignmentId").value = assignmentId;
  document.getElementById("submitModalTitle").innerText = `Submit: ${title}`;
  document.getElementById("submitText").value = "";
  document.getElementById("submitFile").value = "";
  const msg = document.getElementById("submitMsg");
  if (msg) { msg.innerText = ""; msg.style.color = ""; }
  document.getElementById("submitModal").style.display = "flex";
}

function closeSubmitModal() {
  document.getElementById("submitModal").style.display = "none";
}

function submitAssignment() {
  const assignmentId = document.getElementById("submitAssignmentId").value;
  const text         = document.getElementById("submitText").value.trim();
  const fileEl       = document.getElementById("submitFile");
  const msg          = document.getElementById("submitMsg");

  if (!text && !fileEl?.files?.length) {
    msg.innerText    = "⚠️ Please provide a text answer or upload a file.";
    msg.style.color  = "#dc2626";
    return;
  }

  msg.innerText    = "⏳ Submitting...";
  msg.style.color  = "#6366f1";

  const formData = new FormData();
  formData.append("assignment_id", assignmentId);
  formData.append("text_content",  text);
  if (fileEl?.files?.length) formData.append("file", fileEl.files[0]);

  fetch("/courses/submit-assignment", {
    method: "POST",
    credentials: "include",
    body: formData
  })
  .then(r => r.json())
  .then(d => {
    if (d.success) {
      msg.innerText   = "✅ Submitted successfully!";
      msg.style.color = "#16a34a";
      setTimeout(() => {
        closeSubmitModal();
        loadAllAssignments(); // refresh list
      }, 1200);
    } else {
      msg.innerText   = "❌ " + (d.message || "Submission failed");
      msg.style.color = "#dc2626";
    }
  })
  .catch(() => {
    msg.innerText   = "❌ Network error. Try again.";
    msg.style.color = "#dc2626";
  });
}

// Close modal on overlay click
document.addEventListener("click", e => {
  const modal = document.getElementById("submitModal");
  if (e.target === modal) closeSubmitModal();
});

function esc(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g,"&amp;").replace(/</g,"&lt;")
    .replace(/>/g,"&gt;").replace(/"/g,"&quot;")
    .replace(/'/g,"&#039;");
}