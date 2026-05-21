"use strict";

const express = require("express");
const router  = express.Router();
const db      = require("../db");
const path    = require("path");
const auth    = require("../middleware/authMiddleware");
const alumniMiddleware = require("../middleware/alumniMiddleware");

router.use(auth);

/* ── HTML PAGES ── */
router.get("/dashboard", alumniMiddleware, (req, res) =>
  res.sendFile(path.join(__dirname, "../public/dashboards/alumni/alumni-dashboard.html")));

router.get("/profile-page", alumniMiddleware, (req, res) =>
  res.sendFile(path.join(__dirname, "../public/dashboards/alumni/alumni-profile.html")));

/* ── PROFILE ── */
router.get("/profile", alumniMiddleware, async (req, res) => {
  try {
    const [rows] = await db.promise().query(
      "SELECT * FROM alumni_profiles WHERE user_id=?", [req.session.user.id]
    );
    res.json(rows[0] || {});
  } catch (e) { res.json({}); }
});

router.post("/profile/update", alumniMiddleware, async (req, res) => {
  const { full_name, graduation_year, degree, company, job_title, work_location, linkedin } = req.body;
  try {
    await db.promise().query(
      `INSERT INTO alumni_profiles
         (user_id, full_name, graduation_year, degree, company, job_title, work_location, linkedin)
       VALUES (?,?,?,?,?,?,?,?)
       ON DUPLICATE KEY UPDATE
         full_name=VALUES(full_name), graduation_year=VALUES(graduation_year),
         degree=VALUES(degree), company=VALUES(company), job_title=VALUES(job_title),
         work_location=VALUES(work_location), linkedin=VALUES(linkedin)`,
      [req.session.user.id, full_name, graduation_year||null, degree, company, job_title, work_location, linkedin]
    );
    res.json({ success: true });
  } catch (e) { console.error(e); res.json({ success: false }); }
});

/* ── SEARCH STUDENTS ── */
// GET /alumni/students/search?q=<query>
router.get("/students/search", alumniMiddleware, async (req, res) => {
  try {
    const q = (req.query.q || "").trim();
    if (!q) return res.json({ students: [] });

    const like = `%${q}%`;

    // FIXED: use db.promise().query() — column is `username` not `name`
    const [rows] = await db.promise().query(
      `SELECT id, username AS name, email, prn, class_name, division, current_year
       FROM users
       WHERE role = 'student'
         AND status = 'active'
         AND (
           username     LIKE ? OR
           email        LIKE ? OR
           prn          LIKE ? OR
           class_name   LIKE ? OR
           current_year LIKE ?
         )
       ORDER BY username ASC
       LIMIT 30`,
      [like, like, like, like, like]
    );

    return res.json({ students: rows });
  } catch (err) {
    console.error("[Search students]", err);
    return res.status(500).json({ students: [], error: err.message });
  }
});

/* ── DASHBOARD DATA ── */
router.get("/data", alumniMiddleware, async (req, res) => {
  const uid = req.session.user.id;
  try {
    const [[profile]] = await db.promise().query(
      "SELECT username FROM users WHERE id=?", [uid]
    );

    const [[ec]] = await db.promise().query(
      "SELECT COUNT(*) c FROM events WHERE event_date >= CURDATE()"
    );

    const [[nc]] = await db.promise().query(
      "SELECT COUNT(*) c FROM notices"
    );

    // count this alumni's posted jobs
    const [[jc]] = await db.promise().query(
      "SELECT COUNT(*) c FROM alumni_jobs WHERE alumni_id=?", [uid]
    );

    const [events] = await db.promise().query(
      "SELECT title, event_date FROM events WHERE event_date >= CURDATE() ORDER BY event_date ASC LIMIT 5"
    );

    const [notices] = await db.promise().query(
      "SELECT title FROM notices ORDER BY created_at DESC LIMIT 5"
    );

    res.json({
      name:           profile?.username,
      upcomingEvents: ec.c,
      notices:        nc.c,
      jobsPosted:     jc.c,
      events,
      noticeList:     notices
    });
  } catch (e) { console.error(e); res.json({}); }
});

/* ── JOB POSTING ── */
// FIXED: removed duplicate route, kept only this one with alumniMiddleware
// Accepts JSON body: { company_name, job_title, job_description, application_link }
router.post("/job/post", alumniMiddleware, async (req, res) => {
  const { company_name, job_title, job_description, location, salary_range, requirements, application_link } = req.body;
  const uid = req.session.user.id;

  if (!company_name || !job_title)
    return res.json({ success: false, message: "Company and job title required" });

  try {
    await db.promise().query(
      `INSERT INTO alumni_jobs
         (alumni_id, company_name, job_title, job_description, location, salary_range, requirements, application_link, status)
       VALUES (?,?,?,?,?,?,?,?,'approved')`,
      [uid, company_name, job_title, job_description||"", location||"", salary_range||"", requirements||"", application_link||""]
    );
    res.json({ success: true });
  } catch (e) { console.error(e); res.json({ success: false, message: e.message }); }
});

router.get("/jobs/my", alumniMiddleware, async (req, res) => {
  const uid = req.session.user.id;
  try {
    const [jobs] = await db.promise().query(
      `SELECT j.*, COUNT(a.id) AS application_count
       FROM alumni_jobs j
       LEFT JOIN job_applications a ON j.id = a.job_id
       WHERE j.alumni_id = ?
       GROUP BY j.id
       ORDER BY j.created_at DESC`,
      [uid]
    );
    res.json(jobs);
  } catch (e) { console.error(e); res.json([]); }
});

router.get("/jobs/all", auth, async (req, res) => {
  try {
    const [jobs] = await db.promise().query(
      `SELECT j.*, u.username AS alumni_name
       FROM alumni_jobs j
       JOIN users u ON j.alumni_id = u.id
       WHERE j.status = 'approved'
       ORDER BY j.created_at DESC`
    );
    res.json(jobs);
  } catch (e) { console.error(e); res.json([]); }
});

router.post("/job/apply", auth, async (req, res) => {
  const { job_id, cover_letter } = req.body;
  if (!job_id) return res.json({ success: false, message: "Job ID required" });
  try {
    await db.promise().query(
      "INSERT INTO job_applications (student_id, job_id, cover_letter, status) VALUES (?,?,?,'applied')",
      [req.session.user.id, job_id, cover_letter]
    );
    res.json({ success: true });
  } catch (e) {
    if (e.code === "ER_DUP_ENTRY") return res.json({ success: false, message: "Already applied" });
    console.error(e); res.json({ success: false });
  }
});

router.get("/job/applications/:job_id", alumniMiddleware, async (req, res) => {
  try {
    const [applications] = await db.promise().query(
      `SELECT a.*, u.username, u.email, u.prn, u.class_name
       FROM job_applications a
       JOIN users u ON a.student_id = u.id
       WHERE a.job_id = ?
       ORDER BY a.applied_at DESC`,
      [req.params.job_id]
    );
    res.json(applications);
  } catch (e) { console.error(e); res.json([]); }
});

/* ── SEND NOTIFICATION TO STUDENTS ── */
router.post("/notify", alumniMiddleware, async (req, res) => {
  const { message, target_role } = req.body;
  if (!message) return res.json({ success: false });
  try {
    const [users] = await db.promise().query(
      "SELECT id FROM users WHERE role=?", [target_role || "student"]
    );
    const inserts = users.map(u => [u.id, message]);
    if (inserts.length) {
      await db.promise().query(
        "INSERT INTO notifications (user_id, message) VALUES ?", [inserts]
      );
    }
    res.json({ success: true, sent: inserts.length });
  } catch (e) { res.json({ success: false }); }
});

module.exports = router;