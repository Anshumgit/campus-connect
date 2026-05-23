"use strict";

/* ============================================================
   student-nav.js
   Drop this script into any student-facing page to get a
   consistent sidebar. It replaces whatever <aside class="sidebar">
   exists on the page, or injects one if none is present.

   Usage — add ONE line to any student page's <head> or before </body>:
     <script src="/common/student-nav.js"></script>
============================================================ */

(function () {
  const NAV_LINKS = [
    { href: "/dashboard",                                label: "🏠 Dashboard",     match: "dashboard" },
    { href: "/dashboards/student/profile.html",          label: "👤 Profile",       match: "profile" },
    { href: "/common/events/events.html",                label: "🎉 Events",        match: "events" },
    { href: "/common/resources/resources.html",          label: "📚 Resources",     match: "resources" },
    { href: "/dashboards/student/academics.html",        label: "📊 Academics",     match: "academics" },
    { href: "/dashboards/student/student-courses.html",  label: "🎓 My Courses",   match: "student-courses" },
    { href: "/dashboards/student/ai-advisor.html",       label: "🤖 AI Advisor",   match: "ai-advisor" },
    { href: "/dashboards/student/student-club.html",     label: "🏆 My Club",      match: "student-club" },
    { href: "/dashboards/student/notifications.html",    label: "🔔 Notifications", match: "notifications" },
  ];

  const currentPath = window.location.pathname;

  function isActive(link) {
    // Exact match for /dashboard to avoid matching everything
    if (link.match === "dashboard") return currentPath === "/dashboard" || currentPath === "/dashboard/";
    return currentPath.includes(link.match);
  }

  const navHTML = NAV_LINKS.map(l => `
    <a href="${l.href}" class="nav-link${isActive(l) ? " active" : ""}">
      ${l.label}
    </a>`).join("");

  const sidebarHTML = `
    <div class="brand">
      <div class="brand-icon">CC</div>
      <span class="brand-name">Campus Connect</span>
    </div>
    <nav class="nav">${navHTML}</nav>
    <a href="/logout" class="logout-btn">🚪 Logout</a>`;

  function inject() {
    const existing = document.querySelector("aside.sidebar");
    if (existing) {
      existing.innerHTML = sidebarHTML;
    } else {
      const aside = document.createElement("aside");
      aside.className = "sidebar";
      aside.innerHTML = sidebarHTML;
      document.body.prepend(aside);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", inject);
  } else {
    inject();
  }
})();