"use strict";

const express = require("express");
const router = express.Router();
const db = require("../db");
const path = require("path");
const authMiddleware = require("../middleware/authMiddleware");

// Middleware: Alumni only
function alumniOnly(req, res, next) {
  if (req.session?.user?.role !== "alumni") {
    if (req.headers.accept?.includes("application/json"))
      return res.status(403).json({ error: "Alumni access only" });
    return res.redirect("/login.html");
  }
  next();
}

// PUBLIC — all roles can see alumni posts (add ABOVE the alumniOnly middleware)
router.get("/public/posts", authMiddleware, async (req, res) => {
  try {
    const [posts] = await db.promise().query(
      `SELECT ap.id, ap.title, ap.description, ap.link, ap.image, ap.created_at,
              u.username AS alumni_name
       FROM alumni_posts ap
       JOIN users u ON u.id = ap.alumni_id
       ORDER BY ap.created_at DESC
       LIMIT 20`
    );
    return res.json(posts);
  } catch (err) {
    console.error("Public posts error:", err.message);
    return res.json([]);
  }
});

router.use(authMiddleware, alumniOnly);

// ═══════════════════════════════════════════════════════════════
// SERVE ALUMNI DASHBOARD HTML
// ═══════════════════════════════════════════════════════════════
router.get("/", (req, res) =>
  res.sendFile(path.join(__dirname, "../public/dashboards/alumni/alumni-dashboard.html"))
);

// ═══════════════════════════════════════════════════════════════
// GET ALUMNI PROFILE DATA
// ═══════════════════════════════════════════════════════════════
router.get("/data", async (req, res) => {
  const userId = req.session.user.id;

  try {
    // Get alumni profile
    const [[profile]] = await db.promise().query(
      `SELECT 
        ap.id, ap.full_name, ap.graduation_year, ap.degree, 
        ap.company, ap.job_title, ap.work_location, ap.linkedin, ap.profile_photo,
        u.email
      FROM alumni_profiles ap
      LEFT JOIN users u ON u.id = ap.user_id
      WHERE ap.user_id = ?
      ORDER BY ap.updated_at DESC
      LIMIT 1`,
      [userId]
    );

    if (!profile) {
      return res.json({
        user: req.session.user.username || "Alumni",
        email: "",
        fullName: "",
        graduationYear: null,
        degree: "",
        company: "",
        jobTitle: "",
        workLocation: "",
        linkedin: "",
        profilePhoto: null,
        postCount: 0,
        studentCount: 0,
        postsData: []
      });
    }

    // Get post count
    const [[postCountResult]] = await db.promise().query(
      "SELECT COUNT(*) as count FROM alumni_posts WHERE alumni_id = ?",
      [userId]
    );

    // Get alumni posts
    const [posts] = await db.promise().query(
      `SELECT id, title, description, link, created_at FROM alumni_posts 
       WHERE alumni_id = ? ORDER BY created_at DESC`,
      [userId]
    );

    // Get total registered students count (from users table with student role)
    const [[studentCountResult]] = await db.promise().query(
      "SELECT COUNT(*) as count FROM users WHERE role = 'student'"
    );

    return res.json({
      user: req.session.user.username || profile.full_name || "Alumni",
      email: profile.email || "",
      fullName: profile.full_name || "",
      graduationYear: profile.graduation_year,
      degree: profile.degree || "",
      company: profile.company || "",
      jobTitle: profile.job_title || "",
      workLocation: profile.work_location || "",
      linkedin: profile.linkedin || "",
      profilePhoto: profile.profile_photo || null,
      postCount: postCountResult.count,
      studentCount: studentCountResult.count,
      postsData: posts
    });
  } catch (err) {
    console.error("Alumni data error:", err.message);
    return res.status(500).json({ error: "Failed to fetch alumni data" });
  }
});

// ═══════════════════════════════════════════════════════════════
// GET ALUMNI PROFILE (for editing)
// ═══════════════════════════════════════════════════════════════
router.get("/profile", async (req, res) => {
  const userId = req.session.user.id;

  try {
    const [[profile]] = await db.promise().query(
      `SELECT * FROM alumni_profiles WHERE user_id = ?
       ORDER BY updated_at DESC LIMIT 1`,
      [userId]
    );

    if (!profile) {
      return res.json({
        id: null,
        fullName: "",
        graduationYear: null,
        degree: "",
        company: "",
        jobTitle: "",
        workLocation: "",
        linkedin: "",
        bio: "",
        branch: "",
        openToMentorship: false
      });
    }

    return res.json({
      id: profile.id,
      fullName: profile.full_name || "",
      graduationYear: profile.graduation_year,
      degree: profile.degree || "",
      company: profile.company || "",
      jobTitle: profile.job_title || "",
      workLocation: profile.work_location || "",
      linkedin: profile.linkedin || "",
      bio: profile.bio || "",
      branch: profile.branch || "",
      openToMentorship: profile.open_to_mentorship || false
    });
  } catch (err) {
    console.error("Get profile error:", err.message);
    return res.status(500).json({ error: "Failed to fetch profile" });
  }
});

// ═══════════════════════════════════════════════════════════════
// UPDATE ALUMNI PROFILE
// ═══════════════════════════════════════════════════════════════
router.post("/profile/update", async (req, res) => {
  const userId = req.session.user.id;
  const {
    fullName,
    graduationYear,
    degree,
    company,
    jobTitle,
    workLocation,
    linkedin,
    bio,
    branch,
    openToMentorship
  } = req.body;

  if (!fullName || fullName.trim().length < 2) {
    return res.json({
      success: false,
      message: "Full name must be at least 2 characters"
    });
  }

  try {
    // Check if profile exists
    const [[existingProfile]] = await db.promise().query(
      "SELECT id FROM alumni_profiles WHERE user_id = ?",
      [userId]
    );

    if (existingProfile) {
      // Update existing profile
      await db.promise().query(
        `UPDATE alumni_profiles SET 
          full_name = ?, graduation_year = ?, degree = ?, company = ?,
          job_title = ?, work_location = ?, linkedin = ?, bio = ?, 
          branch = ?, open_to_mentorship = ?, updated_at = NOW()
         WHERE user_id = ?`,
        [
          fullName.trim(),
          graduationYear || null,
          (degree || "").trim(),
          (company || "").trim(),
          (jobTitle || "").trim(),
          (workLocation || "").trim(),
          (linkedin || "").trim(),
          (bio || "").trim(),
          (branch || "").trim(),
          openToMentorship ? 1 : 0,
          userId
        ]
      );
    } else {
      // Create new profile
      await db.promise().query(
        `INSERT INTO alumni_profiles 
          (user_id, full_name, graduation_year, degree, company, 
           job_title, work_location, linkedin, bio, branch, open_to_mentorship)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
  userId,
  fullName.trim(),
  graduationYear || null,
  (degree || "").trim(),
  (company || "").trim(),
  (jobTitle || "").trim(),
  (workLocation || "").trim(),
  (linkedin || "").trim(),
  (bio || "").trim(),
  (branch || "").trim(),
  openToMentorship ? 1 : 0
]
      );
    }

    // Log activity
    await db.promise().query(
      "INSERT INTO activity_log (user_id, activity) VALUES (?, 'Updated alumni profile')",
      [userId]
    );

    return res.json({
      success: true,
      message: "Profile updated successfully"
    });
  } catch (err) {
    console.error("Profile update error:", err.message);
    return res.status(500).json({
      success: false,
      message: "Failed to update profile: " + err.message
    });
  }
});

// ═══════════════════════════════════════════════════════════════
// CREATE ALUMNI POST
// ═══════════════════════════════════════════════════════════════
router.post("/posts/create", async (req, res) => {
  const userId = req.session.user.id;
  const { title, description, link, image } = req.body;

  if (!title || title.trim().length < 3) {
    return res.json({
      success: false,
      message: "Title must be at least 3 characters"
    });
  }

  try {
    await db.promise().query(
      `INSERT INTO alumni_posts (alumni_id, title, description, link, image)
       VALUES (?, ?, ?, ?, ?)`,
      [userId, title.trim(), (description || "").trim(), link || null, image || null]
    );

    // Log activity
    await db.promise().query(
      "INSERT INTO activity_log (user_id, activity) VALUES (?, 'Created alumni post')",
      [userId]
    );

    return res.json({
      success: true,
      message: "Post created successfully"
    });
  } catch (err) {
    console.error("Create post error:", err.message);
    return res.status(500).json({
      success: false,
      message: "Failed to create post: " + err.message
    });
  }
});

// ═══════════════════════════════════════════════════════════════
// GET ALUMNI POSTS
// ═══════════════════════════════════════════════════════════════
router.get("/posts", async (req, res) => {
  const userId = req.session.user.id;

  try {
    const [posts] = await db.promise().query(
      `SELECT id, title, description, link, image, created_at 
       FROM alumni_posts WHERE alumni_id = ? 
       ORDER BY created_at DESC`,
      [userId]
    );

    return res.json(posts);
  } catch (err) {
    console.error("Get posts error:", err.message);
    return res.status(500).json([]);
  }
});

// ═══════════════════════════════════════════════════════════════
// DELETE ALUMNI POST
// ═══════════════════════════════════════════════════════════════
router.delete("/posts/:id", async (req, res) => {
  const userId = req.session.user.id;
  const postId = req.params.id;

  try {
    const [[post]] = await db.promise().query(
      "SELECT alumni_id FROM alumni_posts WHERE id = ?",
      [postId]
    );

    if (!post || post.alumni_id !== userId) {
      return res.status(403).json({
        success: false,
        message: "Unauthorized to delete this post"
      });
    }

    await db.promise().query("DELETE FROM alumni_posts WHERE id = ?", [postId]);

    return res.json({
      success: true,
      message: "Post deleted successfully"
    });
  } catch (err) {
    console.error("Delete post error:", err.message);
    return res.status(500).json({
      success: false,
      message: "Failed to delete post: " + err.message
    });
  }
});

// ═══════════════════════════════════════════════════════════════
// GET ALL STUDENTS
// ═══════════════════════════════════════════════════════════════
router.get("/students", async (req, res) => {
  const search = req.query.search || "";

  try {
    let query = `SELECT id, username, email, prn, class_name FROM users 
                 WHERE role = 'student'`;
    let params = [];

    if (search) {
      query += ` AND (username LIKE ? OR email LIKE ? OR prn LIKE ?)`;
      const searchTerm = `%${search}%`;
      params = [searchTerm, searchTerm, searchTerm];
    }

    query += ` ORDER BY username ASC LIMIT 50`;

    const [students] = await db.promise().query(query, params);

    return res.json(students);
  } catch (err) {
    console.error("Get students error:", err.message);
    return res.status(500).json([]);
  }
});

// ═══════════════════════════════════════════════════════════════
// GET CURRENT USER
// ═══════════════════════════════════════════════════════════════
router.get("/me", (req, res) => {
  const user = req.session.user;
  if (!user) return res.status(401).json({ error: "Not authenticated" });
  return res.json({ user });
});

module.exports = router;