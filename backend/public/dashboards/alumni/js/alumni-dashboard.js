"use strict";

// ═══════════════════════════════════════════════════════════════
// GLOBAL STATE
// ═══════════════════════════════════════════════════════════════
const state = {
  currentUser: null,
  posts: [],
  students: [],
  profile: {}
};

// ═══════════════════════════════════════════════════════════════
// INITIALIZATION
// ═══════════════════════════════════════════════════════════════
document.addEventListener("DOMContentLoaded", async () => {
  initializeUI();
  await loadDashboardData();
  attachEventListeners();
});

// ═══════════════════════════════════════════════════════════════
// INITIALIZE UI
// ═══════════════════════════════════════════════════════════════
function initializeUI() {
  // Generate random avatar initials
  const avatarBg = ["#FF6B6B", "#4ECDC4", "#45B7D1", "#FFA07A", "#98D8C8"];
  const randomBg = avatarBg[Math.floor(Math.random() * avatarBg.length)];
  
  document.querySelectorAll(".su-avatar").forEach(el => {
    el.style.backgroundColor = randomBg;
  });

  // Populate graduation year select
  const yearSelect = document.getElementById("pfYear");
  const currentYear = new Date().getFullYear();
  for (let i = currentYear; i >= currentYear - 20; i--) {
    const option = document.createElement("option");
    option.value = i;
    option.textContent = i;
    yearSelect.appendChild(option);
  }
}

// ═══════════════════════════════════════════════════════════════
// LOAD DASHBOARD DATA
// ═══════════════════════════════════════════════════════════════
async function loadDashboardData() {
  try {
    // Fetch user data
    const dataRes = await fetch("/alumni/data");
    const data = await dataRes.json();

    state.currentUser = data;

    // Update sidebar
    const suName = document.getElementById("suName");
    const suAvatar = document.getElementById("suAvatar");
    suName.textContent = data.user || "Alumni";
    suAvatar.textContent = (data.user || "A").charAt(0).toUpperCase();

    // Update hero stats
    document.getElementById("postCount").textContent = data.postCount || 0;
    document.getElementById("studentCount").textContent = data.studentCount || 0;

    // Load profile data
    await loadProfileData();

    // Load posts
    await loadPosts();

    // Load students
    await loadStudents();
  } catch (err) {
    console.error("Error loading dashboard data:", err);
    showToast("Failed to load dashboard data", "error");
  }
}

// ═══════════════════════════════════════════════════════════════
// LOAD PROFILE DATA
// ═══════════════════════════════════════════════════════════════
async function loadProfileData() {
  try {
    const res = await fetch("/alumni/profile");
    const profile = await res.json();
    state.profile = profile;

    // Populate form
    document.getElementById("pfName").value = profile.fullName || "";
    document.getElementById("pfEmail").value = state.currentUser.email || "";
    document.getElementById("pfRole").value = profile.jobTitle || "";
    document.getElementById("pfCompany").value = profile.company || "";
    document.getElementById("pfBranch").value = profile.branch || "";
    document.getElementById("pfYear").value = profile.graduationYear || "";
    document.getElementById("pfLinkedin").value = profile.linkedin || "";
    document.getElementById("pfBio").value = profile.bio || "";
    document.getElementById("pfMentor").checked = profile.openToMentorship || false;

    // Update preview card
    updateProfilePreview(profile);
  } catch (err) {
    console.error("Error loading profile:", err);
  }
}

// ═══════════════════════════════════════════════════════════════
// UPDATE PROFILE PREVIEW
// ═══════════════════════════════════════════════════════════════
function updateProfilePreview(profile) {
  document.getElementById("ppName").textContent = profile.fullName || "Your Name";
  document.getElementById("ppRole").textContent = 
    `${profile.jobTitle || "Role"} @ ${profile.company || "Company"}`;
  document.getElementById("ppBranch").textContent = profile.branch || "Branch";
  document.getElementById("ppYear").textContent = profile.graduationYear || "Year";
  document.getElementById("ppPostsStat").textContent = state.currentUser.postCount || 0;
  document.getElementById("ppMentorStat").textContent = profile.openToMentorship ? "Yes" : "No";
}

// ═══════════════════════════════════════════════════════════════
// LOAD ALUMNI POSTS
// ═══════════════════════════════════════════════════════════════
async function loadPosts() {
  try {
    const res = await fetch("/alumni/posts");
    const posts = await res.json();
    state.posts = posts;

    const postsList = document.getElementById("postsList");
    
    if (!posts || posts.length === 0) {
      postsList.innerHTML = `
        <div class="empty-state">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
            <path d="M12 8v8m-4-4h8M6 3h12a2 2 0 012 2v14a2 2 0 01-2 2H6a2 2 0 01-2-2V5a2 2 0 012-2z"/>
          </svg>
          <p>No posts yet. Create one to share opportunities with students!</p>
        </div>
      `;
      return;
    }

    postsList.innerHTML = posts.map(post => `
      <div class="post-card">
        <div class="post-head">
          <h3>${escapeHtml(post.title)}</h3>
          <button class="post-delete" onclick="deletePost(${post.id})" title="Delete">×</button>
        </div>
        <p class="post-desc">${escapeHtml(post.description || "")}</p>
        ${post.link ? `<a href="${escapeHtml(post.link)}" target="_blank" class="post-link">Learn more →</a>` : ""}
        <div class="post-meta">
          ${new Date(post.created_at).toLocaleDateString("en-IN", {
            year: "numeric",
            month: "short",
            day: "numeric"
          })}
        </div>
      </div>
    `).join("");
  } catch (err) {
    console.error("Error loading posts:", err);
  }
}

// ═══════════════════════════════════════════════════════════════
// LOAD STUDENTS
// ═══════════════════════════════════════════════════════════════
async function loadStudents(search = "") {
  try {
    const url = new URL("/alumni/students", window.location.origin);
    if (search) url.searchParams.append("search", search);

    const res = await fetch(url);
    const students = await res.json();
    state.students = students;

    const grid = document.getElementById("studentsGrid");
    
    if (!students || students.length === 0) {
      grid.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
            <circle cx="12" cy="8" r="4"/>
            <path d="M4 20c0-4 3.5-7 8-7s8 3 8 7"/>
          </svg>
          <p>No students found</p>
        </div>
      `;
      return;
    }

    grid.innerHTML = students.map(student => `
      <div class="student-card">
        <div class="student-avatar">${(student.username || "S").charAt(0).toUpperCase()}</div>
        <div class="student-name">${escapeHtml(student.username || "Student")}</div>
        <div class="student-prn">${escapeHtml(student.prn || "—")}</div>
        <div class="student-email">${escapeHtml(student.email || "—")}</div>
        <div class="student-class">${escapeHtml(student.class_name || "—")}</div>
      </div>
    `).join("");
  } catch (err) {
    console.error("Error loading students:", err);
  }
}

// ═══════════════════════════════════════════════════════════════
// ATTACH EVENT LISTENERS
// ═══════════════════════════════════════════════════════════════
function attachEventListeners() {
  // Post form submission
  document.getElementById("postForm").addEventListener("submit", handlePostSubmit);

  // Profile form submission
  document.getElementById("profileForm").addEventListener("submit", handleProfileSubmit);

  // Profile form reset button
  document.getElementById("profileResetBtn").addEventListener("click", loadProfileData);

  // Student search
  document.getElementById("studentSearch").addEventListener("input", (e) => {
    loadStudents(e.target.value);
  });

  // Image upload
  setupImageUpload();

  // Mobile menu toggle
  const mobToggle = document.getElementById("mobToggle");
  const sidebar = document.getElementById("sidebar");
  const overlay = document.getElementById("sidebarOverlay");

  mobToggle?.addEventListener("click", () => {
    sidebar.classList.toggle("active");
    overlay.classList.toggle("active");
  });

  overlay?.addEventListener("click", () => {
    sidebar.classList.remove("active");
    overlay.classList.remove("active");
  });
}

// ═══════════════════════════════════════════════════════════════
// HANDLE POST SUBMIT
// ═══════════════════════════════════════════════════════════════
async function handlePostSubmit(e) {
  e.preventDefault();

  const title = document.getElementById("postTitle").value.trim();
  const description = document.getElementById("postDesc").value.trim();
  const link = document.getElementById("postLink").value.trim();
  const image = document.getElementById("imgPreview").src || null;

  if (!title) {
    showToast("Title is required", "error");
    return;
  }

  try {
    const res = await fetch("/alumni/posts/create", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, description, link, image })
    });

    const result = await res.json();

    if (result.success) {
      showToast("Post created successfully!", "success");
      document.getElementById("postForm").reset();
      document.getElementById("imgPreview").classList.add("hidden");
      document.getElementById("imgRemove").classList.add("hidden");
      await loadPosts();
    } else {
      showToast(result.message || "Failed to create post", "error");
    }
  } catch (err) {
    console.error("Error creating post:", err);
    showToast("Failed to create post", "error");
  }
}

// ═══════════════════════════════════════════════════════════════
// DELETE POST
// ═══════════════════════════════════════════════════════════════
async function deletePost(postId) {
  if (!confirm("Delete this post?")) return;

  try {
    const res = await fetch(`/alumni/posts/${postId}`, {
      method: "DELETE"
    });

    const result = await res.json();

    if (result.success) {
      showToast("Post deleted successfully", "success");
      await loadPosts();
    } else {
      showToast(result.message || "Failed to delete post", "error");
    }
  } catch (err) {
    console.error("Error deleting post:", err);
    showToast("Failed to delete post", "error");
  }
}

// ═══════════════════════════════════════════════════════════════
// HANDLE PROFILE SUBMIT
// ═══════════════════════════════════════════════════════════════
async function handleProfileSubmit(e) {
  e.preventDefault();

  const fullName = document.getElementById("pfName").value.trim();
  const company = document.getElementById("pfCompany").value.trim();
  const jobTitle = document.getElementById("pfRole").value.trim();

  if (!fullName) {
    showToast("Full name is required", "error");
    return;
  }

  try {
    const res = await fetch("/alumni/profile/update", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName,
        graduationYear: document.getElementById("pfYear").value || null,
        degree: document.getElementById("pfBranch").value || "",
        company,
        jobTitle,
        workLocation: "",
        linkedin: document.getElementById("pfLinkedin").value.trim(),
        bio: document.getElementById("pfBio").value.trim(),
        branch: document.getElementById("pfBranch").value.trim(),
        openToMentorship: document.getElementById("pfMentor").checked
      })
    });

    const result = await res.json();

    if (result.success) {
      showToast("Profile updated successfully!", "success");
      await loadProfileData();
    } else {
      showToast(result.message || "Failed to update profile", "error");
    }
  } catch (err) {
    console.error("Error updating profile:", err);
    showToast("Failed to update profile", "error");
  }
}

// ═══════════════════════════════════════════════════════════════
// IMAGE UPLOAD SETUP
// ═══════════════════════════════════════════════════════════════
function setupImageUpload() {
  const imgDrop = document.getElementById("imgDrop");
  const imgInput = document.getElementById("postImage");
  const imgBrowse = document.getElementById("imgBrowse");
  const imgRemove = document.getElementById("imgRemove");
  const imgPreview = document.getElementById("imgPreview");

  imgBrowse?.addEventListener("click", (e) => {
    e.preventDefault();
    imgInput.click();
  });

  imgInput?.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (file) displayImagePreview(file);
  });

  imgDrop?.addEventListener("dragover", (e) => {
    e.preventDefault();
    imgDrop.style.borderColor = "#007AFF";
  });

  imgDrop?.addEventListener("dragleave", () => {
    imgDrop.style.borderColor = "#ddd";
  });

  imgDrop?.addEventListener("drop", (e) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith("image/")) {
      imgInput.files = e.dataTransfer.files;
      displayImagePreview(file);
    }
  });

  imgRemove?.addEventListener("click", (e) => {
    e.preventDefault();
    imgInput.value = "";
    imgPreview.classList.add("hidden");
    imgRemove.classList.add("hidden");
  });
}

function displayImagePreview(file) {
  const reader = new FileReader();
  reader.onload = (e) => {
    const imgPreview = document.getElementById("imgPreview");
    const imgRemove = document.getElementById("imgRemove");
    imgPreview.src = e.target.result;
    imgPreview.classList.remove("hidden");
    imgRemove.classList.remove("hidden");
  };
  reader.readAsDataURL(file);
}

// ═══════════════════════════════════════════════════════════════
// TAB SWITCHING
// ═══════════════════════════════════════════════════════════════
function switchTab(tabName) {
  // Hide all panels
  document.querySelectorAll(".tab-panel").forEach(panel => {
    panel.classList.remove("active");
  });

  // Remove active class from nav links
  document.querySelectorAll(".nav-link").forEach(link => {
    link.classList.remove("active");
  });

  // Show selected panel
  const panel = document.getElementById(`tab-${tabName}`);
  if (panel) panel.classList.add("active");

  // Mark nav link as active
  const navLink = document.querySelector(`[data-tab="${tabName}"]`);
  if (navLink) navLink.classList.add("active");

  // Close mobile menu
  const sidebar = document.getElementById("sidebar");
  const overlay = document.getElementById("sidebarOverlay");
  sidebar.classList.remove("active");
  overlay.classList.remove("active");
}

// ═══════════════════════════════════════════════════════════════
// TOAST NOTIFICATION
// ═══════════════════════════════════════════════════════════════
function showToast(message, type = "info") {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.className = `toast ${type}`;
  toast.classList.remove("hidden");

  setTimeout(() => {
    toast.classList.add("hidden");
  }, 3000);
}

// ═══════════════════════════════════════════════════════════════
// UTILITIES
// ═══════════════════════════════════════════════════════════════
function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}