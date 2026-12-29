/*
 * script.js — Math Learning Platform behaviour (Vanilla JS, no dependencies)
 *
 * Modules (sections below):
 *   1. Constants + DOM helpers
 *   2. Curriculum index        – fast lookups from data.js
 *   3. Storage                 – localStorage wrappers (lessons, admin flag)
 *   4. State                   – single in-memory state object
 *   5. Router                  – hash routing (#/course/:id/topic/:id/subtopic/:id)
 *   6. Renderers               – landing page, course view, sidebar, lesson viewer
 *   7. Lesson frame            – sandboxed iframe (srcdoc) so <style>/<script> run
 *   8. Admin                   – toggle, save/load/clear, preview, export/import
 *   9. Events                  – event delegation only (no inline handlers)
 *  10. Boot
 *
 * Everything lives in one IIFE → no globals except window.MathPlatform (debug API).
 */
(function () {
  "use strict";

  /* ======================================================================
   * 1. Constants + DOM helpers
   * ==================================================================== */
  const STORAGE_KEYS = {
    lessons: "mathPlatformAdminLessons",   // { lessonId: "<html string>" }
    adminMode: "mathPlatformAdminMode"     // "true" | "false"
  };

  const FRAME_MIN_HEIGHT = 320;      // px – never smaller than this
  const FRAME_DEFAULT_HEIGHT = 600;  // px – until the lesson reports its real height
  const LOADER_TIMEOUT_MS = 4000;    // hide the loader even if the frame never loads

  const COURSE_ICONS = { algebra: "x&#178;", trigonometry: "sin", calculus: "&#8747;", geometry: "&#9651;", statistics: "x&#772;" };

  const curriculum = window.MATH_CURRICULUM;
  if (!curriculum || !Array.isArray(curriculum.courses)) {
    throw new Error("MATH_CURRICULUM is missing — make sure data.js loads before script.js");
  }

  const isAdminPage = document.body.dataset.page === "admin";

  /** Query helper. */
  const $ = (selector, root = document) => root.querySelector(selector);

  /** Escape text for safe insertion into innerHTML (never used for lesson HTML). */
  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /** Cached DOM references (filled once in cacheDom). */
  const dom = {};

  function cacheDom() {
    const ids = [
      "view-landing", "view-course", "course-grid", "course-search", "course-search-empty", "hero-start",
      "course-layout", "sidebar", "sidebar-tree", "sidebar-toggle", "sidebar-toggle-current", "sidebar-backdrop",
      "breadcrumb", "lesson-eyebrow", "lesson-title", "lesson-description", "lesson-id", "course-overview",
      "admin-panel", "admin-toggle", "admin-indicator", "admin-page-link", "admin-lesson-title", "admin-lesson-id",
      "admin-html-input", "admin-status", "admin-replace", "admin-import", "admin-summary", "back-to-site",
      "lesson-viewer", "lesson-pager", "toast"
    ];
    ids.forEach((id) => { dom[id] = document.getElementById(id); });
  }

  /* ======================================================================
   * 2. Curriculum index
   * ==================================================================== */
  const courseIndex = new Map();   // courseId  → course
  const topicIndex = new Map();    // topicId   → topic
  const lessonIndex = new Map();   // lessonId  → { type, course, topic, node }
  const lessonOrder = [];          // ordered lesson ids (topics and subtopics, depth-first)

  function buildIndexes() {
    curriculum.courses.forEach((course) => {
      courseIndex.set(course.id, course);
      course.topics.forEach((topic) => {
        topicIndex.set(topic.id, topic);
        registerLesson(topic.id, { type: "topic", course, topic, node: topic });
        topic.subtopics.forEach((sub) => {
          registerLesson(sub.id, { type: "subtopic", course, topic, node: sub });
        });
      });
    });
  }

  function registerLesson(id, info) {
    if (lessonIndex.has(id)) {
      throw new Error("Duplicate lesson id in data.js: " + id);
    }
    lessonIndex.set(id, info);
    lessonOrder.push(id);
  }

  /** Route helper: builds a hash route string for a lesson. */
  function lessonHref(lessonId) {
    const info = lessonIndex.get(lessonId);
    if (!info) return "#/";
    const base = "#/course/" + info.course.id + "/topic/" + info.topic.id;
    return info.type === "topic" ? base : base + "/subtopic/" + info.node.id;
  }

  /** Number of subtopics in a course. */
  function countLessons(course) {
    return course.topics.reduce((sum, topic) => sum + topic.subtopics.length, 0);
  }

  /** The lesson id for the current route (subtopic → topic → null). */
  function currentLessonId() {
    const r = state.route;
    return r.subtopicId || r.topicId || null;
  }

  /* ======================================================================
   * 3. Storage (localStorage with graceful failure)
   * ==================================================================== */
  function storageGet(key) {
    try { return window.localStorage.getItem(key); } catch (err) { return null; }
  }

  function storageSet(key, value) {
    try { window.localStorage.setItem(key, value); return true; } catch (err) { return false; }
  }

  /** Read the lesson map { id: html }. Malformed data is ignored rather than crashing. */
  function loadLessons() {
    const raw = storageGet(STORAGE_KEYS.lessons);
    if (!raw) return {};
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
      const clean = {};
      Object.keys(parsed).forEach((id) => { if (typeof parsed[id] === "string") clean[id] = parsed[id]; });
      return clean;
    } catch (err) {
      return {};
    }
  }

  function persistLessons() {
    return storageSet(STORAGE_KEYS.lessons, JSON.stringify(state.lessons));
  }

  function loadAdminMode() {
    return storageGet(STORAGE_KEYS.adminMode) === "true";
  }

  /* ======================================================================
   * 4. State
   * ==================================================================== */
  const state = {
    route: { view: "landing", courseId: null, topicId: null, subtopicId: null },
    adminMode: isAdminPage || loadAdminMode(),   // the dedicated admin page is always in admin mode
    lessons: loadLessons(),
    drafts: {},                 // unsaved textarea content per lesson id (in-memory only)
    previewHtml: null,          // unsaved HTML shown after "Preview" (in-memory only)
    previewLessonId: null,
    expandedTopics: new Set(),  // accordion state (topic ids)
    sidebarCourseId: null,      // which course the sidebar currently renders
    adminLessonId: null,        // lesson the textarea currently reflects
    currentFrame: null          // the lesson iframe that may post height messages
  };

  /* ======================================================================
   * 5. Router
   * ==================================================================== */
  /**
   * Parse window.location.hash into a route object.
   *   #/                                                   → landing
   *   #/course/algebra                                     → course overview
   *   #/course/algebra/topic/algebra-basics                → topic lesson
   *   #/course/algebra/topic/algebra-basics/subtopic/x     → subtopic lesson
   * Unknown routes are flagged `invalid` so the caller can fall back to the landing page.
   */
  function parseHash(hash = window.location.hash) {
    const route = { view: "landing", courseId: null, topicId: null, subtopicId: null, invalid: false };
    const clean = String(hash).replace(/^#\/?/, "");
    const parts = clean.split("/").filter(Boolean).map((part) => {
      try { return decodeURIComponent(part); } catch (err) { return part; }
    });

    if (parts.length === 0) return route;
    if (parts[0] !== "course") { route.invalid = true; return route; }

    const course = courseIndex.get(parts[1]);
    if (!course) { route.invalid = true; return route; }
    route.view = "course";
    route.courseId = course.id;
    if (parts.length === 2) return route;

    if (parts[2] !== "topic" || !topicIndex.has(parts[3])) { route.invalid = true; return route; }
    route.topicId = parts[3];
    if (parts.length === 4) return route;

    if (parts.length === 6 && parts[4] === "subtopic") {
      const topic = topicIndex.get(parts[3]);
      const sub = topic.subtopics.find((s) => s.id === parts[5]);
      if (sub) { route.subtopicId = sub.id; return route; }
    }
    route.invalid = true;
    return route;
  }

  /** React to hash changes (navigation, back/forward). */
  function handleHashChange() {
    const hash = window.location.hash;
    // In-page anchors such as #main or #courses are not routes — ignore them.
    if (hash && !hash.startsWith("#/")) return;

    let route = parseHash(hash);
    if (route.invalid) {
      // Fall back to the landing page for unknown routes.
      try { window.history.replaceState(null, "", "#/"); } catch (err) { /* file:// in old browsers */ }
      route = parseHash("#/");
      showToast("Page not found — showing the home page.");
    }

    // The dedicated admin page always needs a lesson to edit: jump to the first one.
    if (isAdminPage && !route.topicId) {
      const firstCourse = curriculum.courses[0];
      window.location.hash = "#/course/" + firstCourse.id + "/topic/" + firstCourse.topics[0].id;
      return;
    }

    state.route = route;
    state.previewHtml = null;
    state.previewLessonId = null;

    // Make sure the active topic is expanded in the accordion.
    if (route.topicId) state.expandedTopics.add(route.topicId);

    render();
  }

  function initRouter() {
    window.addEventListener("hashchange", handleHashChange);
    handleHashChange();
  }

  /* ======================================================================
   * 6. Renderers
   * ==================================================================== */
  /** Top-level render: switches views and updates admin chrome. */
  function render() {
    const isCourse = state.route.view === "course";
    dom["view-landing"].hidden = isCourse;
    dom["view-course"].hidden = !isCourse;
    document.body.dataset.adminMode = String(state.adminMode);
    applyAdminChrome();

    if (!isCourse) {
      renderLanding();
      setSidebarOpen(false);
      document.title = "Math Learning Platform";
      return;
    }
    renderCourse();
  }

  /** Header bits that depend on Admin Mode (toggle, indicator, links). */
  function applyAdminChrome() {
    if (dom["admin-toggle"]) {
      dom["admin-toggle"].setAttribute("aria-pressed", String(state.adminMode));
      dom["admin-toggle"].setAttribute("aria-label", state.adminMode ? "Exit Admin Mode" : "Enter Admin Mode");
    }
    if (dom["admin-indicator"]) dom["admin-indicator"].hidden = !state.adminMode;
    if (dom["admin-page-link"]) dom["admin-page-link"].hidden = !state.adminMode;
    if (dom["back-to-site"]) dom["back-to-site"].href = "index.html" + (window.location.hash || "#/");
  }

  /* ---------- Landing page ---------- */
  function renderLanding() {
    const cards = curriculum.courses.map((course) => `
      <article class="course-card" data-course-id="${course.id}">
        <div class="course-card-icon" aria-hidden="true">${COURSE_ICONS[course.id] || "&#8721;"}</div>
        <h3>${escapeHtml(course.title)}</h3>
        <p class="course-card-description">${escapeHtml(course.description)}</p>
        <p class="course-card-meta">
          <span><strong>${course.topics.length}</strong> topics</span>
          <span><strong>${countLessons(course)}</strong> lessons</span>
        </p>
        <a class="btn course-card-open" href="#/course/${course.id}">Open Course<span class="visually-hidden">: ${escapeHtml(course.title)}</span></a>
      </article>`);
    dom["course-grid"].innerHTML = cards.join("");
    filterCourses(dom["course-search"].value);
  }

  /** Show/hide course cards by title (or description) substring. */
  function filterCourses(query) {
    const needle = String(query || "").trim().toLowerCase();
    let visible = 0;
    dom["course-grid"].querySelectorAll(".course-card").forEach((card) => {
      const course = courseIndex.get(card.dataset.courseId);
      const match = !needle || course.title.toLowerCase().includes(needle) || course.description.toLowerCase().includes(needle);
      card.hidden = !match;
      if (match) visible += 1;
    });
    dom["course-search-empty"].hidden = visible > 0;
  }

  /* ---------- Course view ---------- */
  function renderCourse() {
    const course = courseIndex.get(state.route.courseId);
    const lessonId = currentLessonId();

    if (state.sidebarCourseId !== course.id) renderSidebar(course);
    updateSidebarState();

    renderBreadcrumb(course);
    renderLessonHeader(course);
    renderCourseOverview(course);
    renderAdminPanel(false);
    renderLesson();
    renderPager();

    const subject = lessonId ? lessonIndex.get(lessonId).node.title : course.title;
    document.title = subject + " — Math Learning Platform";
    setSidebarOpen(false);
  }

  /** Build the accordion tree for a course (only when the course changes). */
  function renderSidebar(course) {
    const chevron = '<svg class="chevron" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path fill="currentColor" d="M6 4a1 1 0 0 1 1.7-.7l4 4a1 1 0 0 1 0 1.4l-4 4A1 1 0 0 1 6 12V4z"/></svg>';
    const dot = '<span class="has-content" aria-label="Has saved content"></span>';
    const groups = course.topics.map((topic) => `
      <div class="topic-group" data-topic-id="${topic.id}">
        <div class="topic-row">
          <button type="button" class="topic-toggle" aria-expanded="false" aria-controls="subtopics-${topic.id}" aria-label="Toggle subtopics for ${escapeHtml(topic.title)}">${chevron}</button>
          <a class="topic-link" href="${lessonHref(topic.id)}" data-lesson-id="${topic.id}"><span>${escapeHtml(topic.title)}</span>${dot}</a>
        </div>
        <div class="subtopic-list" id="subtopics-${topic.id}">
          <div class="subtopic-list-inner">
            <ul>
              ${topic.subtopics.map((sub) => `<li><a href="${lessonHref(sub.id)}" data-lesson-id="${sub.id}"><span>${escapeHtml(sub.title)}</span>${dot}</a></li>`).join("")}
            </ul>
          </div>
        </div>
      </div>`).join("");

    // On the dedicated admin page there is no landing view, so offer a course switcher instead.
    const switcher = isAdminPage
      ? `<label class="sidebar-switcher"><span class="visually-hidden">Switch course</span>
           <select id="course-switcher" aria-label="Switch course">${curriculum.courses.map((c) =>
             `<option value="${c.id}"${c.id === course.id ? " selected" : ""}>${escapeHtml(c.title)}</option>`).join("")}</select>
         </label>`
      : '<a class="sidebar-home" href="#/">&larr; All courses</a>';

    dom["sidebar-tree"].innerHTML = `
      <p class="sidebar-title">${escapeHtml(course.title)}</p>
      <p class="sidebar-subtitle">${course.topics.length} topics &middot; ${countLessons(course)} lessons</p>
      ${switcher}
      <nav aria-label="Topics in ${escapeHtml(course.title)}">${groups}</nav>`;
    state.sidebarCourseId = course.id;
  }

  /** Sync accordion expansion, active highlight and content dots with the current route. */
  function updateSidebarState() {
    const lessonId = currentLessonId();
    dom["sidebar-tree"].querySelectorAll(".topic-group").forEach((group) => {
      const isOpen = state.expandedTopics.has(group.dataset.topicId);
      group.classList.toggle("is-open", isOpen);
      group.classList.toggle("is-current", group.dataset.topicId === state.route.topicId);
      $(".topic-toggle", group).setAttribute("aria-expanded", String(isOpen));
    });
    dom["sidebar-tree"].querySelectorAll("[data-lesson-id]").forEach((link) => {
      const id = link.dataset.lessonId;
      if (id === lessonId) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
      link.dataset.hasContent = state.lessons[id] ? "true" : "false";
    });
  }

  function renderBreadcrumb(course) {
    const r = state.route;
    const sep = '<li class="breadcrumb-sep" aria-hidden="true">&rsaquo;</li>';
    const items = ['<li><a href="#/">Home</a></li>'];
    if (!r.topicId) {
      items.push(sep, `<li><span aria-current="page">${escapeHtml(course.title)}</span></li>`);
    } else {
      const topic = topicIndex.get(r.topicId);
      items.push(sep, `<li><a href="#/course/${course.id}">${escapeHtml(course.title)}</a></li>`);
      if (r.subtopicId) {
        const sub = topic.subtopics.find((s) => s.id === r.subtopicId);
        items.push(sep, `<li><a href="${lessonHref(topic.id)}">${escapeHtml(topic.title)}</a></li>`);
        items.push(sep, `<li><span aria-current="page">${escapeHtml(sub.title)}</span></li>`);
      } else {
        items.push(sep, `<li><span aria-current="page">${escapeHtml(topic.title)}</span></li>`);
      }
    }
    dom.breadcrumb.innerHTML = `<ol>${items.join("")}</ol>`;
  }

  function renderLessonHeader(course) {
    const lessonId = currentLessonId();
    let eyebrow = "Course";
    let title = course.title;
    let description = course.description;
    let id = "—";
    if (lessonId) {
      const info = lessonIndex.get(lessonId);
      eyebrow = info.type === "topic" ? "Topic" : "Subtopic";
      title = info.node.title;
      description = info.node.description;
      id = info.node.id;
    }
    dom["lesson-eyebrow"].textContent = eyebrow;
    dom["lesson-title"].textContent = title;
    dom["lesson-description"].textContent = description;
    dom["lesson-id"].textContent = id;
    dom["sidebar-toggle-current"].textContent = title;
  }

  /** Route #/course/:id (no topic): grid of topic cards. */
  function renderCourseOverview(course) {
    const show = !state.route.topicId;
    dom["course-overview"].hidden = !show;
    if (!show) { dom["course-overview"].innerHTML = ""; return; }
    const hint = state.adminMode
      ? '<p class="admin-hint-box">Admin Mode is on. Select a topic or subtopic in the sidebar to edit its lesson HTML.</p>'
      : "";
    const cards = course.topics.map((topic) => `
      <article class="topic-card">
        <h3><a href="${lessonHref(topic.id)}">${escapeHtml(topic.title)}</a></h3>
        <ul>${topic.subtopics.map((sub) => `<li><a href="${lessonHref(sub.id)}">${escapeHtml(sub.title)}</a></li>`).join("")}</ul>
      </article>`).join("");
    dom["course-overview"].innerHTML = hint + `<div class="topic-grid">${cards}</div>`;
  }

  /** Show the admin panel for the current lesson and load its saved HTML into the textarea. */
  function renderAdminPanel(force) {
    const id = currentLessonId();
    const show = Boolean(state.adminMode && id);
    dom["admin-panel"].hidden = !show;
    if (!show) { state.adminLessonId = null; return; }

    dom["admin-lesson-title"].textContent = lessonIndex.get(id).node.title;
    dom["admin-lesson-id"].textContent = id;
    const savedCount = Object.keys(state.lessons).length;
    dom["admin-summary"].textContent = savedCount + " of " + lessonOrder.length + " lessons have saved content.";

    if (state.adminLessonId !== id || force) {
      state.adminLessonId = id;
      const saved = loadLessonHtml(id);
      const hasDraft = Object.prototype.hasOwnProperty.call(state.drafts, id);
      dom["admin-html-input"].value = hasDraft ? state.drafts[id] : (saved || "");
      if (!hasDraft) {
        setAdminStatus(saved ? `Loaded saved HTML (${saved.length} characters).` : "No saved HTML for this lesson yet — paste some and press Save.", "info");
      }
    }
  }

  /** Refresh the admin panel (incl. the "N of M lessons" line) after save / clear / import. */
  function refreshAdminPanel() {
    if (state.adminMode && currentLessonId()) renderAdminPanel(false);
  }

  /* ---------- Lesson viewer ---------- */
  function renderLesson() {
    const viewer = dom["lesson-viewer"];
    const id = currentLessonId();
    state.currentFrame = null;

    if (!id) { viewer.hidden = true; viewer.innerHTML = ""; return; }
    viewer.hidden = false;

    const isPreview = state.previewLessonId === id && state.previewHtml !== null;
    const html = isPreview ? state.previewHtml : (state.lessons[id] || null);
    const hasContent = Boolean(html && html.trim());
    viewer.classList.toggle("is-preview", isPreview && hasContent);
    viewer.innerHTML = isPreview ? '<span class="preview-tag">Preview &mdash; unsaved</span>' : "";

    if (!hasContent) {
      viewer.insertAdjacentHTML("beforeend", emptyStateHtml(id));
      return;
    }
    mountLessonFrame(viewer, html, id);
  }

  function emptyStateHtml(id) {
    const enable = state.adminMode ? "" : '<button type="button" class="btn btn-primary" id="empty-enable-admin">Enable Admin Mode</button>';
    return `<div class="lesson-state">
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M4 5a2 2 0 0 1 2-2h8.6a1 1 0 0 1 .7.3l4.4 4.4a1 1 0 0 1 .3.7V19a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5Zm2 .4V19h12V9h-3.5a.5.5 0 0 1-.5-.5V5H6.4A.4.4 0 0 0 6 5.4Z"/></svg>
      <h3>No lesson content yet</h3>
      <p>No lesson content yet. Use Admin Mode to inject HTML.</p>
      <p><code>${escapeHtml(id)}</code></p>
      ${enable}
    </div>`;
  }

  function renderPager() {
    const pager = dom["lesson-pager"];
    const id = currentLessonId();
    if (!id) { pager.hidden = true; pager.innerHTML = ""; return; }
    const index = lessonOrder.indexOf(id);
    const link = (lessonId, label, extra) => {
      if (!lessonId) return "<span></span>";
      return `<a href="${lessonHref(lessonId)}"${extra}><span class="pager-direction">${label}</span><span>${escapeHtml(lessonIndex.get(lessonId).node.title)}</span></a>`;
    };
    pager.hidden = false;
    pager.innerHTML = link(lessonOrder[index - 1], "Previous", "") + link(lessonOrder[index + 1], "Next", ' class="pager-next"');
  }

  /* ---------- Mobile sidebar drawer ---------- */
  function setSidebarOpen(open) {
    dom["course-layout"].classList.toggle("is-sidebar-open", open);
    dom["sidebar-toggle"].setAttribute("aria-expanded", String(open));
    dom["sidebar-backdrop"].hidden = !open;
  }

  /* ---------- Small UI helpers ---------- */
  let toastTimer = null;
  function showToast(message) {
    const toast = dom.toast;
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 2600);
  }

  function setAdminStatus(message, kind) {
    const status = dom["admin-status"];
    status.textContent = message || "";
    status.className = "admin-status" + (kind ? " is-" + kind : "");
  }

  /* ======================================================================
   * 7. Lesson frame
   * ======================================================================
   * Lesson HTML is rendered inside a sandboxed <iframe srcdoc>. This is the
   * most reliable way to make pasted <style> and <script> tags execute, and
   * it isolates lesson CSS/JS from the main site so malformed or aggressive
   * lesson code cannot break the platform layout.
   */

  /**
   * Tiny script injected into every lesson document: reports its content height
   * to the parent so the iframe can grow/shrink to fit (no inner scrollbar).
   * documentElement.scrollHeight is never smaller than the viewport, so for
   * short lessons we measure the <body> box instead and allow shrinking.
   */
  function heightReporterScript(lessonId) {
    return "<script>(function(){var id=" + JSON.stringify(lessonId) + ";var last=0;var de=document.documentElement;" +
      "function r(){var b=document.body;if(!b||!de){return;}" +
      "var rect=b.getBoundingClientRect();var m=0;var l=b.lastElementChild;" +
      "if(l){m=parseFloat(getComputedStyle(l).marginBottom)||0;}" +
      "var bodyBottom=rect.bottom+(window.pageYOffset||0)+m;" +
      "var docH=de.scrollHeight>de.clientHeight?de.scrollHeight:0;" +
      "var h=Math.ceil(Math.max(bodyBottom,docH,0));" +
      "if(h!==last){last=h;parent.postMessage({type:'math-lesson-height',id:id,height:h},'*');}}" +
      "window.addEventListener('load',r);window.addEventListener('resize',r);" +
      "if(window.MutationObserver&&de){new MutationObserver(r).observe(de,{childList:true,subtree:true,attributes:true});}" +
      "if(window.ResizeObserver&&de){new ResizeObserver(r).observe(de);}" +
      "setTimeout(r,50);setTimeout(r,600);})();</scr" + "ipt>";
  }

  /** Base styles for lesson fragments so they match the platform look. */
  function lessonBaseStyles() {
    const css = getComputedStyle(document.documentElement);
    const v = (name, fallback) => (css.getPropertyValue(name).trim() || fallback);
    return "<style>" +
      "html{color-scheme:light;}*{box-sizing:border-box;}" +
      "body{margin:0;padding:" + v("--space-5", "24px") + ";font-family:" + v("--font-sans", "system-ui, sans-serif") +
      ";font-size:" + v("--font-size-base", "16px") + ";line-height:1.6;color:" + v("--color-text", "#1f2430") +
      ";background:" + v("--color-surface", "#fff") + ";overflow-wrap:anywhere;}" +
      "img,video{max-width:100%;height:auto;}svg,canvas,iframe,table{max-width:100%;}table{border-collapse:collapse;}" +
      "</style>";
  }

  /**
   * Turn raw admin HTML into a full document for srcdoc.
   * Fragments are wrapped; full documents (with <html>/<body>) are kept as-is
   * so the author keeps control of their own <head>.
   */
  function buildLessonDocument(rawHtml, lessonId) {
    const html = String(rawHtml || "");
    const reporter = heightReporterScript(lessonId);
    const isFullDocument = /<!doctype/i.test(html) || /<html[\s>]/i.test(html) || /<body[\s>]/i.test(html);

    if (!isFullDocument) {
      return "<!DOCTYPE html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">" +
        lessonBaseStyles() + reporter + "</head><body>" + html + "</body></html>";
    }
    // Full document: insert the reporter right after <head> (or <html>) without disturbing the doctype.
    if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (match) => match + reporter);
    if (/<html[^>]*>/i.test(html)) return html.replace(/<html[^>]*>/i, (match) => match + "<head>" + reporter + "</head>");
    return "<!DOCTYPE html><html><head>" + reporter + "</head><body>" + html + "</body></html>";
  }

  /** Create the iframe + loader inside the viewer. */
  function mountLessonFrame(viewer, html, lessonId) {
    const loader = document.createElement("div");
    loader.className = "lesson-loader";
    loader.innerHTML = '<div class="spinner" role="status"><span class="visually-hidden">Loading lesson&hellip;</span></div>';

    const iframe = document.createElement("iframe");
    iframe.className = "lesson-frame";
    iframe.title = "Lesson content";
    // allow-scripts → lesson JS runs; allow-same-origin → lessons may use localStorage / same-origin assets.
    iframe.setAttribute("sandbox", "allow-scripts allow-same-origin allow-forms allow-modals allow-popups");
    iframe.style.height = FRAME_DEFAULT_HEIGHT + "px";

    const timer = setTimeout(() => loader.classList.add("is-hidden"), LOADER_TIMEOUT_MS);
    iframe.addEventListener("load", () => {
      clearTimeout(timer);
      setTimeout(() => loader.classList.add("is-hidden"), 0);
    });

    iframe.srcdoc = buildLessonDocument(html, lessonId);
    viewer.append(loader, iframe);
    state.currentFrame = iframe;
  }

  /** Resize the current lesson iframe to the height reported by the lesson document. */
  function handleFrameMessage(event) {
    const data = event.data;
    if (!data || data.type !== "math-lesson-height" || typeof data.height !== "number") return;
    const frame = state.currentFrame;
    if (!frame || event.source !== frame.contentWindow) return;
    frame.style.height = Math.max(FRAME_MIN_HEIGHT, Math.ceil(data.height)) + "px";
  }

  /* ======================================================================
   * 8. Admin
   * ==================================================================== */
  /** Saved HTML for a lesson id ("" when nothing is saved). */
  function loadLessonHtml(lessonId) {
    return state.lessons[lessonId] || "";
  }

  /**
   * Save raw HTML under the lesson id and persist to localStorage.
   * An empty/whitespace-only value removes the entry instead of storing it.
   */
  function saveLessonHtml(lessonId, html) {
    if (!lessonIndex.has(lessonId)) return { ok: false, message: "Unknown lesson id: " + lessonId };
    if (typeof html === "string" && html.trim()) state.lessons[lessonId] = html;
    else delete state.lessons[lessonId];
    if (!persistLessons()) return { ok: false, message: "Could not save — browser storage is unavailable or full." };
    return { ok: true };
  }

  function clearLessonHtml(lessonId) {
    delete state.lessons[lessonId];
    delete state.drafts[lessonId];
    persistLessons();
  }

  /** Turn Admin Mode on/off. `force` (boolean) sets an explicit state. */
  function toggleAdminMode(force) {
    state.adminMode = typeof force === "boolean" ? force : !state.adminMode;
    if (!isAdminPage) storageSet(STORAGE_KEYS.adminMode, String(state.adminMode));
    render();
  }

  function resetPreview() {
    state.previewHtml = null;
    state.previewLessonId = null;
  }

  function handleAdminSave() {
    const id = state.adminLessonId;
    if (!id) return;
    const html = dom["admin-html-input"].value;
    const result = saveLessonHtml(id, html);
    if (!result.ok) { setAdminStatus(result.message, "error"); return; }
    delete state.drafts[id];
    resetPreview();
    setAdminStatus(html.trim() ? "Saved." : "Saved an empty lesson — its saved HTML was removed.", "success");
    updateSidebarState();
    renderLesson();
    refreshAdminPanel();
    showToast("Lesson saved");
  }

  function handleAdminClear() {
    const id = state.adminLessonId;
    if (!id) return;
    const hasDraft = Object.prototype.hasOwnProperty.call(state.drafts, id);
    if (!state.lessons[id] && !hasDraft) {
      setAdminStatus("Nothing to clear — this lesson has no saved HTML.", "info");
      return;
    }
    if (!window.confirm("Clear the saved HTML for this lesson? This cannot be undone.")) return;
    clearLessonHtml(id);
    dom["admin-html-input"].value = "";
    resetPreview();
    setAdminStatus("Cleared.", "success");
    updateSidebarState();
    renderLesson();
    refreshAdminPanel();
  }

  /** Render the textarea's current (unsaved) content in the lesson viewer. */
  function handleAdminPreview() {
    const id = state.adminLessonId;
    if (!id) return;
    const html = dom["admin-html-input"].value;
    state.drafts[id] = html;
    state.previewHtml = html;
    state.previewLessonId = id;
    renderLesson();
    setAdminStatus("Previewing unsaved HTML below. Press Save Lesson HTML to keep it.", "info");
    dom["lesson-viewer"].scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  /** Track unsaved edits per lesson so navigating away and back does not lose them. */
  function handleAdminInput() {
    const id = state.adminLessonId;
    if (!id) return;
    const value = dom["admin-html-input"].value;
    const saved = state.lessons[id] || "";
    if (value === saved) {
      delete state.drafts[id];
      setAdminStatus(saved ? "No unsaved changes." : "No saved HTML for this lesson yet — paste some and press Save.", "info");
    } else {
      state.drafts[id] = value;
      setAdminStatus("Unsaved changes — press Save Lesson HTML.", "");
    }
  }

  /** Download every saved lesson as a JSON file. */
  function exportLessons() {
    const payload = {
      app: "math-learning-platform",
      version: 1,
      exportedAt: new Date().toISOString(),
      lessons: state.lessons
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "math-platform-lessons-" + new Date().toISOString().slice(0, 10) + ".json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    const count = Object.keys(state.lessons).length;
    setAdminStatus("Exported " + count + " lesson" + (count === 1 ? "" : "s") + " as JSON.", "success");
  }

  /**
   * Validate imported data. Accepts either { lessons: { id: html } }
   * or a plain { id: html } map. Unknown ids / non-string values are ignored.
   */
  function normalizeImport(data) {
    let source = data;
    if (data && typeof data === "object" && !Array.isArray(data) &&
        data.lessons && typeof data.lessons === "object" && !Array.isArray(data.lessons)) {
      source = data.lessons;
    }
    if (!source || typeof source !== "object" || Array.isArray(source)) {
      throw new Error("Invalid JSON structure — expected an object mapping lesson ids to HTML strings.");
    }
    const lessons = {};
    let ignored = 0;
    Object.keys(source).forEach((id) => {
      const value = source[id];
      if (lessonIndex.has(id) && typeof value === "string" && value.trim()) lessons[id] = value;
      else ignored += 1;
    });
    return { lessons, ignored };
  }

  /** Import lessons from raw JSON text. `replace` discards existing lessons first. */
  function importLessons(rawText, replace) {
    let data;
    try {
      data = JSON.parse(rawText);
    } catch (err) {
      return { ok: false, message: "Invalid JSON: " + err.message };
    }
    let normalized;
    try {
      normalized = normalizeImport(data);
    } catch (err) {
      return { ok: false, message: err.message };
    }
    if (replace) state.lessons = {};
    Object.assign(state.lessons, normalized.lessons);
    if (!persistLessons()) return { ok: false, message: "Could not write to browser storage." };
    return { ok: true, count: Object.keys(normalized.lessons).length, ignored: normalized.ignored };
  }

  function handleImportFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = importLessons(String(reader.result), dom["admin-replace"].checked);
      if (!result.ok) { setAdminStatus(result.message, "error"); return; }
      let message = "Imported " + result.count + " lesson" + (result.count === 1 ? "" : "s") + ".";
      if (result.ignored) {
        message += " " + result.ignored + " entr" + (result.ignored === 1 ? "y" : "ies") + " ignored (unknown lesson id or not a string).";
      }
      setAdminStatus(message, "success");
      resetPreview();
      updateSidebarState();
      renderAdminPanel(true);
      renderLesson();
    };
    reader.onerror = () => setAdminStatus("Could not read the file.", "error");
    reader.readAsText(file);
  }

  function copyLessonId() {
    const id = state.adminLessonId;
    if (!id) return;
    const done = () => setAdminStatus("Lesson ID copied to clipboard.", "success");
    const fallback = () => {
      const helper = document.createElement("textarea");
      helper.value = id;
      helper.setAttribute("readonly", "");
      helper.style.position = "fixed";
      helper.style.left = "-9999px";
      document.body.appendChild(helper);
      helper.select();
      try { document.execCommand("copy"); done(); } catch (err) { setAdminStatus("Copy failed — select the ID manually.", "error"); }
      helper.remove();
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(id).then(done, fallback);
    else fallback();
  }

  /* ======================================================================
   * 9. Events (delegation only — no inline handlers in the HTML)
   * ==================================================================== */
  /** addEventListener that tolerates elements missing on the current page. */
  function on(element, eventName, handler) {
    if (element) element.addEventListener(eventName, handler);
  }

  function toggleTopicGroup(button) {
    const group = button.closest(".topic-group");
    if (!group) return;
    const id = group.dataset.topicId;
    const willOpen = !state.expandedTopics.has(id);
    if (willOpen) state.expandedTopics.add(id);
    else state.expandedTopics.delete(id);
    group.classList.toggle("is-open", willOpen);
    button.setAttribute("aria-expanded", String(willOpen));
  }

  function initEvents() {
    // One delegated click handler for every button/link, including rendered ones.
    document.addEventListener("click", (event) => {
      const topicToggle = event.target.closest(".topic-toggle");
      if (topicToggle) { toggleTopicGroup(topicToggle); return; }

      const target = event.target.closest("[id]");
      if (!target) return;
      switch (target.id) {
        case "admin-toggle": toggleAdminMode(); break;
        case "empty-enable-admin": toggleAdminMode(true); break;
        case "hero-start": window.location.hash = lessonHref(curriculum.courses[0].topics[0]); break;
        case "sidebar-toggle": setSidebarOpen(dom["sidebar-toggle"].getAttribute("aria-expanded") !== "true"); break;
        case "sidebar-backdrop": setSidebarOpen(false); break;
        case "admin-save": handleAdminSave(); break;
        case "admin-preview": handleAdminPreview(); break;
        case "admin-clear": handleAdminClear(); break;
        case "admin-export": exportLessons(); break;
        case "admin-copy-id": copyLessonId(); break;
        default: break;
      }
    });

    on(dom["course-search"], "input", (event) => filterCourses(event.target.value));
    on(dom["admin-html-input"], "input", handleAdminInput);
    on(dom["admin-import"], "change", (event) => {
      handleImportFile(event.target.files[0]);
      event.target.value = "";   // allow re-importing the same file
    });
    // Admin page: course switcher at the top of the sidebar.
    document.addEventListener("change", (event) => {
      if (event.target && event.target.id === "course-switcher") {
        const course = courseIndex.get(event.target.value);
        if (course) window.location.hash = lessonHref(course.topics[0].id);
      }
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") setSidebarOpen(false);
      // Ctrl/Cmd + S inside the admin panel saves the lesson.
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s" && state.adminMode && !dom["admin-panel"].hidden) {
        event.preventDefault();
        handleAdminSave();
      }
    });

    window.addEventListener("message", handleFrameMessage);
  }

  /* ======================================================================
   * 10. Boot
   * ==================================================================== */
  function init() {
    cacheDom();
    buildIndexes();
    initEvents();
    initRouter();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  // Small public API for the browser console / tests.
  window.MathPlatform = {
    exportLessons,
    importLessons,
    loadLessonHtml,
    saveLessonHtml,
    clearLessonHtml,
    toggleAdminMode,
    lessonIds: () => lessonOrder.slice(),
    getLessons: () => Object.assign({}, state.lessons),
    getRoute: () => Object.assign({}, state.route)
  };

})();
