"use strict";
const express = require("express");
const router  = express.Router();
const db      = require("../db");
const path    = require("path");
const auth    = require("../middleware/authMiddleware");
const faculty = require("../middleware/facultyMiddleware");

router.use(auth, faculty);

/* ── HTML PAGE ── */
router.get("/", (req, res) =>
  res.sendFile(path.join(__dirname, "../public/dashboards/faculty/faculty-dashboard.html")));

/* ── FACULTY INFO ── */
router.get("/data", async (req, res) => {
  const fid = req.session.user.id;
  try {
    const [[user]] = await db.promise().query(
      "SELECT id, username AS name, email FROM users WHERE id = ?", [fid]);
    
    // Add counts the dashboard widget may need
    const [[courseCount]] = await db.promise().query(
      "SELECT COUNT(*) AS cnt FROM courses WHERE faculty_id = ?", [fid]);
    const [[assignCount]] = await db.promise().query(
      "SELECT COUNT(*) AS cnt FROM assignments WHERE faculty_id = ?", [fid]);
    const [[studentCount]] = await db.promise().query(
      `SELECT COUNT(DISTINCT ce.student_id) AS cnt 
       FROM course_enrollments ce 
       JOIN courses c ON ce.course_id = c.id 
       WHERE c.faculty_id = ?`, [fid]);

    res.json({
      name:             user?.name || req.session.user.username,
      myCourses:        courseCount.cnt || 0,
      totalAssignments: assignCount.cnt || 0,
      totalStudents:    studentCount.cnt || 0,
    });
  } catch (e) {
    res.json({ name: req.session.user.username, myCourses: 0, totalAssignments: 0, totalStudents: 0 });
  }
});

/* ════════════════════════════════════════
   STUDENTS
════════════════════════════════════════ */

router.get("/students/all", async (req, res) => {
  try {
    const [students] = await db.promise().query(
      `SELECT id, username, email, prn, class_name
       FROM users
       WHERE role = 'student'
       ORDER BY username ASC`
    );
    res.json(students);
  } catch (e) {
    console.error("[FACULTY] /students/all:", e.message);
    res.json([]);
  }
});

router.get("/students/enrolled", async (req, res) => {
  const fid = req.session.user.id;
  try {
    const [students] = await db.promise().query(
      `SELECT
         u.id, u.username, u.email, u.prn, u.class_name,
         c.id          AS course_id,
         c.course_name AS course_name,
         ce.enrolled_at
       FROM course_enrollments ce
       JOIN courses c ON ce.course_id = c.id AND c.faculty_id = ?
       JOIN users   u ON ce.student_id = u.id
       ORDER BY c.course_name ASC, u.username ASC`,
      [fid]
    );
    res.json(students);
  } catch (e) {
    console.error("[FACULTY] /students/enrolled:", e.message);
    res.json([]);

  }
});


router.get("/students/list", async (req, res) => {
  try {
    // Simply get ALL students from database
    const [students] = await db.promise().query(
      `SELECT id, username, email, prn, class_name
       FROM users
       WHERE role = 'student'
       ORDER BY username ASC`
    );
    
    console.log('[FACULTY] /students/list - Found students:', students.length);
    res.json(students);
  } catch (e) {
    console.error("[FACULTY] /students/list ERROR:", e.message);
    res.status(500).json([]);
  }
});

router.post("/students/add", async (req, res) => {
  const { prn, name, email, class_name, course_id } = req.body;

  if (!prn?.trim())  return res.json({ success: false, message: "PRN is required" });
  if (!name?.trim()) return res.json({ success: false, message: "Name is required" });

  try {
    const [[existing]] = await db.promise().query(
      "SELECT id FROM users WHERE prn = ?", [prn.trim()]);

    let studentId;
    if (existing) {
      studentId = existing.id;
    } else {
      const bcrypt = require("bcrypt");
      const hash   = await bcrypt.hash(prn.trim(), 10);
      const [r]    = await db.promise().query(
        `INSERT INTO users (username, email, prn, class_name, role, password)
         VALUES (?, ?, ?, ?, 'student', ?)`,
        [name.trim(), email?.trim() || null, prn.trim(), class_name?.trim() || null, hash]
      );
      studentId = r.insertId;
    }

    if (course_id) {
      await db.promise().query(
        `INSERT IGNORE INTO course_enrollments (student_id, course_id, enrolled_at)
         VALUES (?, ?, NOW())`,
        [studentId, course_id]
      ).catch(() => {});
    }

    res.json({ success: true, student_id: studentId });
  } catch (e) {
    console.error("[FACULTY] /students/add:", e.message);
    res.json({ success: false, message: e.message });
  }
});

router.post("/students/enroll", async (req, res) => {
  const { student_id, course_id } = req.body;
  if (!student_id || !course_id)
    return res.json({ success: false, message: "student_id and course_id required" });
  try {
    await db.promise().query(
      `INSERT IGNORE INTO course_enrollments (student_id, course_id, enrolled_at)
       VALUES (?, ?, NOW())`,
      [student_id, course_id]
    );
    res.json({ success: true });
  } catch (e) {
    console.error("[FACULTY] /students/enroll:", e.message);
    res.json({ success: false, message: e.message });
  }
});

/* ════════════════════════════════════════
   COURSES
════════════════════════════════════════ */

router.get("/courses/my", async (req, res) => {
  const fid = req.session.user.id;
  try {
    const [courses] = await db.promise().query(
      `SELECT c.*,
         (SELECT COUNT(*) FROM course_enrollments ce WHERE ce.course_id = c.id) AS enrolled_count
       FROM courses c
       WHERE c.faculty_id = ?
       ORDER BY c.created_at DESC`,
      [fid]
    );
    res.json(courses);
  } catch (e) {
    console.error("[FACULTY] /courses/my:", e.message);
    res.json([]);
  }
});

router.post("/courses/create", async (req, res) => {
  const fid = req.session.user.id;
  const { name, code, semester, description, enrollment_key } = req.body;

  if (!name?.trim())           return res.json({ success: false, message: "Course name is required" });
  if (!enrollment_key?.trim()) return res.json({ success: false, message: "Enrollment key is required" });

  const key = enrollment_key.trim().toUpperCase();
  try {
    const [[clash]] = await db.promise().query(
      "SELECT id FROM courses WHERE enrollment_key = ?", [key]);
    if (clash) return res.json({ success: false, message: "Enrollment key already in use — pick another" });

    const [r] = await db.promise().query(
      `INSERT INTO courses (course_name, course_code, semester, description, faculty_id, enrollment_key)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [name.trim(), code?.trim() || null, semester || null, description?.trim() || null, fid, key]
    );
    res.json({ success: true, course_id: r.insertId, enrollment_key: key });
  } catch (e) {
    console.error("[FACULTY] /courses/create:", e.message);
    res.json({ success: false, message: e.message });
  }
});

router.post("/courses/delete", async (req, res) => {
  const fid = req.session.user.id;
  const { course_id } = req.body;
  if (!course_id) return res.json({ success: false, message: "course_id required" });
  try {
    const [[course]] = await db.promise().query(
      "SELECT id FROM courses WHERE id = ? AND faculty_id = ?", [course_id, fid]);
    if (!course) return res.json({ success: false, message: "Course not found" });

    await db.promise().query(
      "DELETE FROM course_enrollments WHERE course_id = ?", [course_id]).catch(() => {});
    await db.promise().query(
      "DELETE FROM courses WHERE id = ? AND faculty_id = ?", [course_id, fid]);

    res.json({ success: true });
  } catch (e) {
    console.error("[FACULTY] /courses/delete:", e.message);
    res.json({ success: false, message: e.message });
  }
});

/* ════════════════════════════════════════
   ASSIGNMENTS
════════════════════════════════════════ */

router.get("/assignments/my", async (req, res) => {
  const fid = req.session.user.id;
  try {
    const [rows] = await db.promise().query(
      `SELECT a.id, a.title, a.description, a.due_date, a.course_id,
         a.faculty_id, a.max_marks,
         IFNULL(a.scoring_type, 'percentage') AS scoring_type,
         a.total_marks,
         IFNULL(c.course_name, 'No Course') AS course_name,
         IFNULL(c.course_code, '') AS course_code,
         (SELECT COUNT(*) FROM submissions s WHERE s.assignment_id = a.id) AS submission_count
       FROM assignments a
       LEFT JOIN courses c ON a.course_id = c.id
       WHERE a.faculty_id = ?
       ORDER BY a.id DESC`,
      [fid]
    );
    res.json(rows);
  } catch (e) {
    console.error("[FACULTY] /assignments/my:", e.message);
    res.json([]);
  }
});

router.post("/assignments/create", async (req, res) => {
  const fid = req.session.user.id;
  const { course_id, title, description, due_date, scoring_type, total_marks } = req.body;

  if (!course_id)     return res.json({ success: false, message: "course_id is required" });
  if (!title?.trim()) return res.json({ success: false, message: "Title is required" });

  const type  = scoring_type === "outof" ? "outof" : "percentage";
  const marks = type === "outof" ? (parseInt(total_marks) || null) : null;
  if (type === "outof" && !marks)
    return res.json({ success: false, message: "total_marks required for outof scoring" });

  try {
    const [[course]] = await db.promise().query(
      "SELECT id FROM courses WHERE id = ? AND faculty_id = ?", [course_id, fid]);
    if (!course) return res.json({ success: false, message: "Course not found or not yours" });

    const [r] = await db.promise().query(
      `INSERT INTO assignments (course_id, faculty_id, title, description, due_date, scoring_type, total_marks, max_marks)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [course_id, fid, title.trim(), description?.trim() || null,
       due_date || null, type, marks, type === "outof" ? marks : 100]
    );
    res.json({ success: true, assignment_id: r.insertId });
  } catch (e) {
    console.error("[FACULTY] /assignments/create:", e.message);
    res.json({ success: false, message: e.message });
  }
});


// ADD THIS - HTML calls /assignments/list
router.get("/assignments/list", async (req, res) => {
  const fid = req.session.user.id;
  try {
    const [rows] = await db.promise().query(
      `SELECT a.id, a.title, a.description, a.due_date, a.course_id,
         a.faculty_id, a.max_marks,
         IFNULL(a.scoring_type, 'percentage') AS scoring_type,
         a.total_marks,
         c.course_name,
         c.course_code,
         (SELECT COUNT(DISTINCT student_id) 
          FROM course_enrollments 
          WHERE course_id = a.course_id) AS enrolled_count,
         (SELECT COUNT(*) 
          FROM submissions s 
          WHERE s.assignment_id = a.id) AS submission_count
       FROM assignments a
       LEFT JOIN courses c ON a.course_id = c.id
       WHERE a.faculty_id = ?
       ORDER BY a.id DESC`,
      [fid]
    );
    res.json(rows);
  } catch (e) {
    console.error("[FACULTY] /assignments/list:", e.message);
    res.json([]);
  }
});


router.get("/assignments/:id/submissions", async (req, res) => {
  const fid      = req.session.user.id;
  const assignId = req.params.id;
  try {
    const [[assign]] = await db.promise().query(
      "SELECT id, course_id FROM assignments WHERE id = ? AND faculty_id = ?", [assignId, fid]);
    if (!assign) return res.json([]);

    const [rows] = await db.promise().query(
      `SELECT u.id AS student_id, u.username AS student_name, u.prn,
         s.id AS id, s.submitted_at, s.grade, s.feedback, s.file_path
       FROM course_enrollments ce
       JOIN users u ON ce.student_id = u.id
       LEFT JOIN submissions s ON s.assignment_id = ? AND s.student_id = u.id
       WHERE ce.course_id = ?
       ORDER BY u.username ASC`,
      [assignId, assign.course_id]
    );
    res.json(rows);
  } catch (e) {
    console.error("[FACULTY] /assignments/:id/submissions:", e.message);
    res.json([]);
  }
});

router.post("/assignments/grade", async (req, res) => {
  const fid = req.session.user.id;
  const { submission_id, student_id, assignment_id, grade, feedback } = req.body;

  if (grade === undefined || grade === null)
    return res.json({ success: false, message: "grade is required" });

  try {
    if (submission_id) {
      const [[sub]] = await db.promise().query(
        `SELECT s.id FROM submissions s
         JOIN assignments a ON s.assignment_id = a.id
         WHERE s.id = ? AND a.faculty_id = ?`,
        [submission_id, fid]
      );
      if (!sub) return res.json({ success: false, message: "Submission not found" });
      await db.promise().query(
        "UPDATE submissions SET grade = ?, feedback = ? WHERE id = ?",
        [grade, feedback?.trim() || null, submission_id]
      );
      return res.json({ success: true });
    }

    if (!student_id || !assignment_id)
      return res.json({ success: false, message: "student_id and assignment_id required" });

    const [[assign]] = await db.promise().query(
      "SELECT id FROM assignments WHERE id = ? AND faculty_id = ?", [assignment_id, fid]);
    if (!assign) return res.json({ success: false, message: "Assignment not found" });

    await db.promise().query(
      `INSERT INTO submissions (assignment_id, student_id, grade, feedback, submitted_at)
       VALUES (?, ?, ?, ?, NOW())
       ON DUPLICATE KEY UPDATE grade = VALUES(grade), feedback = VALUES(feedback)`,
      [assignment_id, student_id, grade, feedback?.trim() || null]
    );
    res.json({ success: true });
  } catch (e) {
    console.error("[FACULTY] /assignments/grade:", e.message);
    res.json({ success: false, message: e.message });
  }
});

router.post("/assignments/delete", async (req, res) => {
  const fid = req.session.user.id;
  const { assignment_id } = req.body;
  if (!assignment_id) return res.json({ success: false, message: "assignment_id required" });
  try {
    const [[assign]] = await db.promise().query(
      "SELECT id FROM assignments WHERE id = ? AND faculty_id = ?", [assignment_id, fid]);
    if (!assign) return res.json({ success: false, message: "Assignment not found" });

    await db.promise().query(
      "DELETE FROM submissions WHERE assignment_id = ?", [assignment_id]).catch(() => {});
    await db.promise().query(
      "DELETE FROM assignments WHERE id = ? AND faculty_id = ?", [assignment_id, fid]);

    res.json({ success: true });
  } catch (e) {
    console.error("[FACULTY] /assignments/delete:", e.message);
    res.json({ success: false, message: e.message });
  }
});

/* ════════════════════════════════════════
   RESOURCES
════════════════════════════════════════ */
router.get("/resources/my", async (req, res) => {
  const fid = req.session.user.id;
  try {
    const [rows] = await db.promise().query(
      `SELECT id, title, subject, semester, type, downloads, file_path, created_at
       FROM resources
       WHERE uploaded_by = ?
       ORDER BY id DESC`,
      [fid]
    );
    res.json(rows);
  } catch (e) {
    console.error("[FACULTY] /resources/my:", e.message);
    res.json([]);
  }
});

router.post("/resources/delete", async (req, res) => {
  const fid = req.session.user.id;
  const { resource_id } = req.body;
  if (!resource_id) return res.json({ success: false, message: "resource_id required" });
  try {
    const [[r]] = await db.promise().query(
      "SELECT id, file_path FROM resources WHERE id = ? AND uploaded_by = ?", [resource_id, fid]);
    if (!r) return res.json({ success: false, message: "Resource not found" });

    const fs = require("fs");
    const fp = path.join(__dirname, "../public", r.file_path);
    if (fs.existsSync(fp)) fs.unlinkSync(fp);

    await db.promise().query("DELETE FROM resources WHERE id = ?", [resource_id]);
    res.json({ success: true });
  } catch (e) {
    console.error("[FACULTY] /resources/delete:", e.message);
    res.json({ success: false, message: e.message });
  }
});

/* ════════════════════════════════════════
   ATTENDANCE SESSIONS
════════════════════════════════════════ */

router.get("/attendance/sessions", async (req, res) => {
  const fid      = req.session.user.id;
  const courseId = req.query.course_id;
  if (!courseId) return res.json([]);

  try {
    const [[course]] = await db.promise().query(
      "SELECT id FROM courses WHERE id = ? AND faculty_id = ?", [courseId, fid]);
    if (!course) return res.json([]);

    const [sessions] = await db.promise().query(
      `SELECT
         s.id,
         DATE_FORMAT(s.session_date, '%Y-%m-%d') AS session_date,
         s.session_type,
         s.topic,
         (SELECT COUNT(*) FROM course_enrollments WHERE course_id = s.course_id) AS total_enrolled,
         (SELECT COUNT(*) FROM attendance_records r
          WHERE r.session_id = s.id AND r.status IN ('present','late')) AS present_count
       FROM attendance_sessions s
       WHERE s.course_id = ?
       ORDER BY s.session_date DESC`,
      [courseId]
    );
    res.json(sessions);
  } catch (e) {
    console.error("[FACULTY] /attendance/sessions:", e.message);
    res.json([]);
  }
});

/* FIX: attendance_sessions.batch_id is NOT NULL
   → auto-create a default batch if none exists */
router.post("/attendance/session/create", async (req, res) => {
  const fid = req.session.user.id;
  const { course_id, session_date, session_type, topic } = req.body;

  if (!course_id)    return res.json({ success: false, message: "course_id required" });
  if (!session_date) return res.json({ success: false, message: "session_date required" });

  try {
    const [[course]] = await db.promise().query(
      "SELECT id FROM courses WHERE id = ? AND faculty_id = ?", [course_id, fid]);
    if (!course) return res.json({ success: false, message: "Course not found" });

    /* Map frontend lowercase values to DB enum */
    const typeMap = { lecture: "Lecture", lab: "Lab", seminar: "Tutorial", tutorial: "Tutorial" };
    const dbSessionType = typeMap[(session_type || "").toLowerCase()] || "Lecture";

    /* Get or create default batch for this course */
    let [[batch]] = await db.promise().query(
      "SELECT id FROM course_batches WHERE course_id = ? LIMIT 1", [course_id]);

    if (!batch) {
      const [br] = await db.promise().query(
        "INSERT INTO course_batches (course_id, name, type) VALUES (?, 'Default', 'Lecture')",
        [course_id]);
      batch = { id: br.insertId };
    }

    const [r] = await db.promise().query(
      `INSERT INTO attendance_sessions
         (course_id, batch_id, session_date, session_type, topic, created_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [course_id, batch.id, session_date,
       dbSessionType, topic?.trim() || null, fid]
    );

    res.json({ success: true, session_id: r.insertId });
  } catch (e) {
    console.error("[FACULTY] /attendance/session/create:", e.message);
    res.json({ success: false, message: e.message });
  }
});

router.get("/attendance/session/:session_id/students", async (req, res) => {
  const fid       = req.session.user.id;
  const sessionId = req.params.session_id;

  try {
    const [[session]] = await db.promise().query(
      `SELECT s.id, s.course_id FROM attendance_sessions s
       JOIN courses c ON s.course_id = c.id
       WHERE s.id = ? AND c.faculty_id = ?`,
      [sessionId, fid]);
    
    if (!session) return res.json([]);

    const [students] = await db.promise().query(
      `SELECT
         u.id, u.username, u.email, u.prn, u.class_name,
         COALESCE(r.status, 'absent') AS status,
         CASE WHEN r.status IN ('present','late') THEN 1 ELSE 0 END AS is_present
       FROM course_enrollments ce
       JOIN users u ON ce.student_id = u.id
       LEFT JOIN attendance_records r
         ON r.session_id = ? AND r.student_id = u.id
       WHERE ce.course_id = ?
         AND u.role = 'student'
       ORDER BY u.username ASC`,
      [sessionId, session.course_id]
    );
    
    console.log(`[ATTENDANCE] Session ${sessionId}: Found ${students.length} students`);
    res.json(students);
  } catch (e) {
    console.error("[FACULTY] /attendance/session/:id/students:", e.message);
    res.json([]);
  }
});

/* FIX: HTML posts to /attendance/session/:id/mark (id in URL, not body) */
router.post("/attendance/session/:session_id/mark", async (req, res) => {
  const fid       = req.session.user.id;
  const sessionId = req.params.session_id;
  const records   = req.body.records;

  if (!Array.isArray(records) || !records.length)
    return res.json({ success: false, message: "records array required" });

  try {
    const [[session]] = await db.promise().query(
      `SELECT s.id FROM attendance_sessions s
       JOIN courses c ON s.course_id = c.id
       WHERE s.id = ? AND c.faculty_id = ?`,
      [sessionId, fid]);
    if (!session) return res.json({ success: false, message: "Session not found" });

    for (const rec of records) {
      const status = rec.is_present ? "present" : "absent";
      await db.promise().query(
        `INSERT INTO attendance_records (session_id, student_id, status)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE status = VALUES(status)`,
        [sessionId, rec.student_id, status]
      );
    }

    res.json({ success: true, saved: records.length });
  } catch (e) {
    console.error("[FACULTY] /attendance/session/:id/mark:", e.message);
    res.json({ success: false, message: e.message });
  }
});

router.post("/attendance/session/delete", async (req, res) => {
  const fid = req.session.user.id;
  const { session_id } = req.body;
  if (!session_id) return res.json({ success: false, message: "session_id required" });
  try {
    const [[session]] = await db.promise().query(
      `SELECT s.id FROM attendance_sessions s
       JOIN courses c ON s.course_id = c.id
       WHERE s.id = ? AND c.faculty_id = ?`,
      [session_id, fid]);
    if (!session) return res.json({ success: false, message: "Session not found" });

    await db.promise().query("DELETE FROM attendance_records WHERE session_id = ?", [session_id]);
    await db.promise().query("DELETE FROM attendance_sessions WHERE id = ?", [session_id]);
    res.json({ success: true });
  } catch (e) {
    console.error("[FACULTY] /attendance/session/delete:", e.message);
    res.json({ success: false, message: e.message });
  }
});

router.get("/attendance/course-summary", async (req, res) => {
  const fid      = req.session.user.id;
  const courseId = req.query.course_id;
  if (!courseId) return res.json([]);

  try {
    const [[course]] = await db.promise().query(
      "SELECT id FROM courses WHERE id = ? AND faculty_id = ?", [courseId, fid]);
    if (!course) return res.json([]);

    const [rows] = await db.promise().query(
      `SELECT
         u.id, u.username, u.prn, u.class_name,
         COUNT(DISTINCT s.id) AS total_sessions,
         SUM(CASE WHEN r.status IN ('present','late') THEN 1 ELSE 0 END) AS present_count
       FROM course_enrollments ce
       JOIN users u ON ce.student_id = u.id
       CROSS JOIN (
         SELECT id FROM attendance_sessions WHERE course_id = ?
       ) s
       LEFT JOIN attendance_records r ON r.session_id = s.id AND r.student_id = u.id
       WHERE ce.course_id = ?
         AND u.role = 'student'
       GROUP BY u.id, u.username, u.prn, u.class_name
       ORDER BY u.username ASC`,
      [courseId, courseId]
    );
    res.json(rows);
  } catch (e) {
    console.error("[FACULTY] /attendance/course-summary:", e.message);
    res.json([]);
  }
});

module.exports = router;
