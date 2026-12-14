import { randomUUID } from "node:crypto";
import { DEFAULT_ACCENT, DEFAULT_BACKGROUND, derivePalette, isHexColor, paletteCss } from "./palette";

export type ScormCourse = {
  title: string;
  passingScore: number;
  navigation: "free" | "sequential";
  completionRule: "all_completed" | "all_visited" | "passing_score" | "all_required";
  theme?: { background: string; accent: string };
  /** `required` lists the subContentIds of the video's scored interactions (all_required rule). */
  contents: Array<{ id: string; title: string; path: string; required?: string[] }>;
};

export const SCORM_BUILD = "2026.12.13-cloud.10";
export const H5P_RUNTIME_DIRECTORY = "h5p-runtime-3.8.2";

const xml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");

const safeHex = (value: string | undefined, fallback: string) => (isHexColor(value) ? value.toLowerCase() : fallback);

function themeCss(course: ScormCourse) {
  return paletteCss(
    derivePalette(course.theme?.background ?? DEFAULT_BACKGROUND, course.theme?.accent ?? DEFAULT_ACCENT)
  );
}

export function manifestXml(title: string, files: string[], identifier = `H5P-SCORM-${randomUUID()}`) {
  const fileEntries = files.map((file) => `      <file href="${xml(file)}"/>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="${xml(identifier)}" version="1.0"
  xmlns="http://www.imsproject.org/xsd/imscp_rootv1p1p2"
  xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_rootv1p2"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xsi:schemaLocation="http://www.imsproject.org/xsd/imscp_rootv1p1p2 imscp_rootv1p1p2.xsd http://www.adlnet.org/xsd/adlcp_rootv1p2 adlcp_rootv1p2.xsd">
  <metadata><schema>ADL SCORM</schema><schemaversion>1.2</schemaversion></metadata>
  <organizations default="ORG-1">
    <organization identifier="ORG-1">
      <title>${xml(title)}</title>
      <item identifier="ITEM-1" identifierref="RESOURCE-1"><title>${xml(title)}</title></item>
    </organization>
  </organizations>
  <resources>
    <resource identifier="RESOURCE-1" type="webcontent" adlcp:scormtype="sco" href="index.html">
${fileEntries}
    </resource>
  </resources>
</manifest>`;
}

export function indexHtml(course: ScormCourse) {
  const normalizedCourse: ScormCourse = {
    ...course,
    theme: {
      background: safeHex(course.theme?.background, DEFAULT_BACKGROUND),
      accent: safeHex(course.theme?.accent, DEFAULT_ACCENT)
    }
  };
  const data = JSON.stringify(normalizedCourse).replaceAll("<", "\\u003c");
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${xml(course.title)}</title>
  <link rel="stylesheet" href="player/player.css">
  <style>${themeCss(normalizedCourse)}</style>
</head>
<body>
  <div class="course-shell">
    <header class="topbar">
      <button id="menu-toggle" class="icon-button" type="button" aria-label="إظهار أو إخفاء قائمة المحتويات">☰</button>
      <div class="course-heading"><strong id="course-title"></strong><span id="current-title"></span></div>
      <div class="score"><span id="score-value">0%</span><small>النتيجة</small></div>
    <div class="progress"><span id="progress-label">إنجاز المقرر: 0% — مكتمل 0 من 0</span><div><i id="progress-bar"></i></div></div>
    </header>
    <div class="workspace">
      <aside id="sidebar"><h2>محتويات المقرر</h2><nav id="course-menu"></nav></aside>
      <main class="content-area">
        <div id="status-message" role="status"></div>
        <div id="h5p-container"></div>
      </main>
    </div>
    <footer>
      <button id="previous" type="button">السابق</button>
      <span id="position"></span>
      <small id="build-id" class="build-id">Build ${SCORM_BUILD}</small>
      <button id="next" type="button">التالي</button>
    </footer>
  </div>
  <script>window.SCORM_BUILD=${JSON.stringify(SCORM_BUILD)};window.COURSE_DATA=${data};</script>
  <script src="scorm/scorm12.js"></script>
  <script src="player/player.js"></script>
</body>
</html>`;
}

export const PACKAGE_README = `H5P Interactive Video — SCORM 1.2

طريقة التشغيل الصحيحة:
1. لا تفك ضغط ملف ZIP ولا تفتح index.html بالنقر المزدوج.
2. ارفع ملف ZIP نفسه كنشاط SCORM 1.2 إلى Moodle أو SCORM Cloud أو أي LMS يدعم SCORM 1.2.
3. للمعاينة قبل الرفع استخدم زر "معاينة" داخل تطبيق H5P to SCORM.

ملاحظة: الحزمة لا تحتاج إلى الإنترنت أو إلى تطبيق التحويل بعد رفعها، لكنها تحتاج أن يقدمها نظام LMS عبر HTTP/HTTPS. متصفحات الويب تمنع مشغل H5P من قراءة ملفات JSON عند التشغيل المباشر عبر file://.
`;

export const SCORM_12_JS = String.raw`(function () {
  "use strict";
  var api = null;
  var initialized = false;
  var startedAt = 0;

  // SCORM 1.2 CMITimespan: HHHH:MM:SS.SS
  function timespan(milliseconds) {
    var total = Math.max(0, Math.round(milliseconds / 10)) / 100;
    var hours = Math.floor(total / 3600);
    var minutes = Math.floor((total % 3600) / 60);
    var seconds = total - hours * 3600 - minutes * 60;
    function pad(value, size) { value = String(value); while (value.length < size) value = "0" + value; return value; }
    return pad(Math.min(hours, 9999), 4) + ":" + pad(minutes, 2) + ":" + pad(seconds.toFixed(2), 5);
  }

  function search(start) {
    try {
      var current = start;
      for (var depth = 0; depth < 20 && current; depth += 1) {
        if (current.API) return current.API;
        if (current.parent === current) break;
        current = current.parent;
      }
    } catch (_) {}
    return null;
  }

  function locate() {
    return search(window) || (window.opener ? search(window.opener) : null);
  }

  window.CourseSCORM = {
    initialize: function () {
      if (initialized) return true;
      api = locate();
      if (!api) return false;
      initialized = api.LMSInitialize("") === "true";
      if (initialized) startedAt = Date.now();
      return initialized;
    },
    get: function (key) {
      if (!initialized || !api) return "";
      try { return api.LMSGetValue(key) || ""; } catch (_) { return ""; }
    },
    set: function (key, value) {
      if (!initialized || !api) return false;
      try { return api.LMSSetValue(key, String(value)) === "true"; } catch (_) { return false; }
    },
    commit: function () {
      if (!initialized || !api) return false;
      try { return api.LMSCommit("") === "true"; } catch (_) { return false; }
    },
    finish: function () {
      if (!initialized || !api) return false;
      try {
        if (typeof this.beforeFinish === "function") {
          try { this.beforeFinish(); } catch (_) {}
        }
        this.set("cmi.core.session_time", timespan(Date.now() - startedAt));
        this.commit();
        var result = api.LMSFinish("") === "true";
        initialized = false;
        return result;
      } catch (_) { return false; }
    },
    available: function () { return Boolean(api && initialized); },
    /** Set by the player to save its latest state right before the session ends. */
    beforeFinish: null
  };

  // finish() is idempotent, so listening to both covers LMS frames that skip one of them.
  window.addEventListener("pagehide", function () { window.CourseSCORM.finish(); });
  window.addEventListener("beforeunload", function () { window.CourseSCORM.finish(); });
})();`;

export const PLAYER_JS = String.raw`(function () {
  "use strict";
  if (window.location.protocol === "file:") {
    document.body.innerHTML = '<main class="launch-warning" dir="rtl"><h1>لا تفتح index.html مباشرة</h1><p>متصفح الويب يمنع مشغل H5P من قراءة ملفات الحزمة عند التشغيل عبر <b>file://</b>.</p><p>ارفع ملف ZIP نفسه إلى Moodle أو SCORM Cloud كنشاط SCORM 1.2. للمعاينة المحلية استخدم زر «معاينة» داخل تطبيق التحويل.</p><p>الحزمة مستقلة ولا تحتاج إلى الإنترنت بعد رفعها إلى نظام إدارة التعلم.</p></main>';
    return;
  }
  var playerScript = document.currentScript;
  var packageRoot = new URL("../", playerScript && playerScript.src ? playerScript.src : window.location.href).href;
  var runtimePromise = null;
  var H5PConstructor = null;
  var contentLoading = false;
  var activeContentIndex = -1;
  var course = window.COURSE_DATA;
  var build = window.SCORM_BUILD || "unknown";
  var scorm = window.CourseSCORM;
  var count = course.contents.length;
  var state = {
    c: 0,
    v: Array(count).fill(0),
    d: Array(count).fill(0),
    s: Array(count).fill(null),
    r: course.contents.map(function (content) { return "0".repeat((content.required || []).length); }),
    // u: each video's own H5P state (answers, video position), keyed by index.
    u: {}
  };
  // SCORM 1.2 limits cmi.suspend_data to 4096 characters.
  var SUSPEND_DATA_LIMIT = 4096;
  var liveInstances = [];
  var connectedDispatchers = [];
  var connectedVideoInstances = [];

  var menu = document.getElementById("course-menu");
  var container = document.getElementById("h5p-container");
  var message = document.getElementById("status-message");
  var previous = document.getElementById("previous");
  var next = document.getElementById("next");

  function packageUrl(relativePath) {
    return new URL(relativePath, packageRoot).href;
  }

  function ensureH5PRuntime() {
    if (H5PConstructor) return Promise.resolve(H5PConstructor);
    if (window.H5PStandalone && typeof window.H5PStandalone.H5P === "function") {
      H5PConstructor = window.H5PStandalone.H5P;
      return Promise.resolve(H5PConstructor);
    }
    if (runtimePromise) return runtimePromise;
    runtimePromise = new Promise(function (resolve, reject) {
      var script = document.createElement("script");
      script.src = packageUrl("assets/${H5P_RUNTIME_DIRECTORY}/main.bundle.js");
      script.onload = function () {
        if (window.H5PStandalone && typeof window.H5PStandalone.H5P === "function") {
          H5PConstructor = window.H5PStandalone.H5P;
          resolve(H5PConstructor);
        }
        else reject(new Error("تم تحميل ملف H5P runtime لكنه لم يعرّف H5PStandalone"));
      };
      script.onerror = function () { reject(new Error("تعذر تحميل H5P runtime من: " + script.src)); };
      document.head.appendChild(script);
    }).catch(function (error) {
      runtimePromise = null;
      throw error;
    });
    return runtimePromise;
  }

  function restore() {
    scorm.initialize();
    try {
      var saved = JSON.parse(scorm.get("cmi.suspend_data") || "null");
      if (saved && Array.isArray(saved.v) && saved.v.length === count) {
        state.c = Math.max(0, Math.min(count - 1, Number(saved.c) || 0));
        state.v = saved.v.map(function (v) { return v ? 1 : 0; });
        state.d = (saved.d || []).map(function (v) { return v ? 1 : 0; });
        state.s = (saved.s || []).map(function (v) { return typeof v === "number" ? v : null; });
        while (state.d.length < count) state.d.push(0);
        while (state.s.length < count) state.s.push(null);
        if (saved.u && typeof saved.u === "object" && !Array.isArray(saved.u)) {
          Object.keys(saved.u).forEach(function (key) {
            var index = Number(key);
            if (Number.isInteger(index) && index >= 0 && index < count && saved.u[key] && typeof saved.u[key] === "object") state.u[index] = saved.u[key];
          });
        }
        state.r = state.r.map(function (empty, index) {
          var value = Array.isArray(saved.r) ? saved.r[index] : null;
          return typeof value === "string" && value.length === empty.length && /^[01]*$/.test(value) ? value : empty;
        });
      } else {
        var location = Number(scorm.get("cmi.core.lesson_location"));
        if (Number.isInteger(location) && location >= 0 && location < count) state.c = location;
      }
    } catch (_) {}
  }

  function courseScore() {
    var scored = state.s.filter(function (value) { return typeof value === "number"; });
    if (!scored.length) return 0;
    return Math.round(scored.reduce(function (sum, value) { return sum + value; }, 0) / scored.length);
  }

  function requiredIds(index) {
    return course.contents[index].required || [];
  }

  // A content counts as done according to the course rule. For all_required,
  // every scored interaction must be answered; a video without scored
  // interactions falls back to being watched to the end.
  function contentDone(index) {
    if (course.completionRule === "all_visited") return Boolean(state.v[index]);
    if (course.completionRule === "all_required" && requiredIds(index).length) return state.r[index].indexOf("0") < 0;
    return Boolean(state.d[index]);
  }

  function completedCount() {
    var total = 0;
    for (var i = 0; i < count; i += 1) if (contentDone(i)) total += 1;
    return total;
  }

  // True when at least one video in the course has graded interactions.
  var courseHasQuestions = course.contents.some(function (content) { return (content.required || []).length > 0; });

  function isComplete(score) {
    // Without any graded interaction a passing score can never be reached,
    // so the passing_score rule falls back to finishing every video.
    if (course.completionRule === "passing_score" && (courseHasQuestions || hasScores())) return score >= course.passingScore;
    return completedCount() === count;
  }

  // The full state if it fits; otherwise only the current video's answers; otherwise progress only.
  function suspendData() {
    var full = JSON.stringify(state);
    if (full.length <= SUSPEND_DATA_LIMIT) return full;
    var current = {};
    if (state.u[state.c]) current[state.c] = state.u[state.c];
    var reduced = JSON.stringify(Object.assign({}, state, { u: current }));
    if (reduced.length <= SUSPEND_DATA_LIMIT) return reduced;
    return JSON.stringify(Object.assign({}, state, { u: {} }));
  }

  /** Copies the video's own H5P state (answers, position) into the course state. */
  function captureState(index) {
    var instance = liveInstances[index];
    try {
      if (instance && typeof instance.getCurrentState === "function") {
        var current = instance.getCurrentState();
        if (current && typeof current === "object") state.u[index] = current;
      }
    } catch (_) {}
  }

  function hasScores() {
    return state.s.some(function (value) { return typeof value === "number"; });
  }

  // Passed/failed only makes sense once something was graded. A course
  // without graded work is reported as "completed", never as "failed".
  function lessonStatus(complete, score) {
    if (!complete) return "incomplete";
    if (!hasScores()) return "completed";
    return score >= course.passingScore ? "passed" : "failed";
  }

  function persist() {
    var score = courseScore();
    var complete = isComplete(score);
    scorm.set("cmi.core.lesson_location", state.c);
    scorm.set("cmi.suspend_data", suspendData());
    if (hasScores()) {
      scorm.set("cmi.core.score.min", 0);
      scorm.set("cmi.core.score.max", 100);
      scorm.set("cmi.core.score.raw", score);
    }
    scorm.set("cmi.core.lesson_status", lessonStatus(complete, score));
    // "suspend" tells the LMS to resume this attempt (and keep suspend_data) next time.
    scorm.set("cmi.core.exit", complete ? "" : "suspend");
    scorm.commit();
    renderStatus();
  }

  function isSmallScreen() {
    return Boolean(window.matchMedia && window.matchMedia("(max-width: 760px)").matches);
  }

  // Sequential navigation opens a content only once every earlier one is done
  // under the course's completion rule; going back is always allowed.
  function canOpen(index) {
    if (course.navigation === "free" || index <= state.c) return true;
    for (var i = 0; i < index; i += 1) if (!contentDone(i)) return false;
    return true;
  }

  var LOCKED_HINT = "أكمل المحتوى السابق أولًا";

  function renderMenu() {
    menu.textContent = "";
    course.contents.forEach(function (content, index) {
      var button = document.createElement("button");
      button.type = "button";
      var done = contentDone(index);
      button.className = "course-item" + (index === state.c ? " active" : "") + (done ? " done" : "");
      button.disabled = contentLoading || !canOpen(index);
      button.title = canOpen(index) ? "" : LOCKED_HINT;
      var number = document.createElement("span");
      number.className = "item-number";
      number.textContent = done ? "✓" : String(index + 1).padStart(2, "0");
      var label = document.createElement("span");
      label.textContent = content.title;
      button.append(number, label);
      button.addEventListener("click", function () {
        if (isSmallScreen()) document.body.classList.add("sidebar-collapsed");
        loadContent(index);
      });
      menu.appendChild(button);
    });
  }

  function renderStatus() {
    var completed = completedCount();
    var progress = Math.round(completed / count * 100);
    document.getElementById("progress-label").textContent = "إنجاز المقرر: " + progress + "% — مكتمل " + completed + " من " + count;
    document.getElementById("progress-bar").style.width = progress + "%";
    document.getElementById("score-value").textContent = courseScore() + "%";
    document.getElementById("position").textContent = (state.c + 1) + " / " + count;
    document.getElementById("current-title").textContent = course.contents[state.c].title;
    previous.disabled = contentLoading || state.c === 0;
    next.disabled = contentLoading || state.c === count - 1 || !canOpen(state.c + 1);
    next.title = state.c < count - 1 && !canOpen(state.c + 1) ? LOCKED_HINT : "";
    renderMenu();
  }

  function scoreFromResult(result) {
    if (!result || !result.score) return null;
    if (typeof result.score.scaled === "number") return Math.round(result.score.scaled * 100);
    if (typeof result.score.raw === "number" && typeof result.score.max === "number" && result.score.max > 0) {
      return Math.round(result.score.raw / result.score.max * 100);
    }
    return null;
  }

  function subContentIdOf(statement) {
    var extensions = statement.context && statement.context.extensions;
    var fromExtension = extensions && extensions["http://h5p.org/x-api/h5p-subContentId"];
    if (typeof fromExtension === "string" && fromExtension) return fromExtension;
    var objectId = statement.object && statement.object.id;
    var match = typeof objectId === "string" ? /[?&]subContentId=([^&#]+)/.exec(objectId) : null;
    if (!match) return null;
    try { return decodeURIComponent(match[1]); } catch (_) { return match[1]; }
  }

  // Overall score of the whole interactive video: InteractiveVideo sums the
  // score of every interaction, and its max score covers all of them from load.
  function instanceScore(index) {
    var instance = liveInstances[index];
    try {
      if (instance && typeof instance.getScore === "function" && typeof instance.getMaxScore === "function") {
        var max = Number(instance.getMaxScore());
        var raw = Number(instance.getScore());
        if (max > 0 && Number.isFinite(raw)) return Math.round(raw / max * 100);
      }
    } catch (_) {}
    return null;
  }

  function handleXAPI(event, index) {
    var statement = event && event.data && event.data.statement ? event.data.statement : event && event.statement;
    if (!statement) return;
    var verb = (statement.verb && (statement.verb.id || statement.verb.display && statement.verb.display["en-US"])) || "";
    verb = String(verb).toLowerCase().split("/").pop();
    var finished = verb === "answered" || verb === "completed";
    var subContentId = subContentIdOf(statement);
    var changed = false;

    if (finished && subContentId) {
      var position = requiredIds(index).indexOf(subContentId);
      if (position >= 0 && state.r[index].charAt(position) !== "1") {
        state.r[index] = state.r[index].slice(0, position) + "1" + state.r[index].slice(position + 1);
        changed = true;
      }
    }

    if (finished || (statement.result && statement.result.score)) {
      // A sub-question's own result is only that question's score, so never
      // store it as the video's score; read the whole video's score instead.
      var score = instanceScore(index);
      if (score === null && !subContentId) score = scoreFromResult(statement.result);
      if (score !== null) {
        score = Math.max(0, Math.min(100, score));
        // H5P does not restore answers between sessions, so keep the best score.
        if (state.s[index] === null || score > state.s[index]) {
          state.s[index] = score;
          changed = true;
        }
      }
    }

    captureState(index);
    if (changed) persist();
  }

  function markVideoCompleted(index) {
    if (state.d[index]) return;
    state.d[index] = 1;
    persist();
  }

  function connectVideoCompletion(frameH5P, instance, index) {
    if (!instance || connectedVideoInstances.indexOf(instance) >= 0) return;
    connectedVideoInstances.push(instance);

    var video = instance.video;
    if (video && typeof video.on === "function") {
      video.on("stateChange", function (event) {
        var endedState = frameH5P && frameH5P.Video ? frameH5P.Video.ENDED : null;
        if (endedState !== null && event && event.data === endedState) markVideoCompleted(index);
      });
    }

    try {
      var element = instance.$container && instance.$container[0]
        ? instance.$container[0].querySelector("video")
        : null;
      if (element) element.addEventListener("ended", function () { markVideoCompleted(index); });
    } catch (_) {}
  }

  function connectDispatcher(dispatcher, index) {
    if (!dispatcher || typeof dispatcher.on !== "function" || connectedDispatchers.indexOf(dispatcher) >= 0) return;
    connectedDispatchers.push(dispatcher);
    dispatcher.on("xAPI", function (event) { handleXAPI(event, index); });
  }

  function watchForXAPI(index, attempts) {
    try { if (window.H5P) connectDispatcher(window.H5P.externalDispatcher, index); } catch (_) {}
    Array.prototype.forEach.call(container.querySelectorAll("iframe"), function (frame) {
      try { connectDispatcher(frame.contentWindow.H5P.externalDispatcher, index); } catch (_) {}
    });
    if (attempts > 0) setTimeout(function () { watchForXAPI(index, attempts - 1); }, 500);
  }

  function waitForH5PInstance(attempts) {
    return new Promise(function (resolve, reject) {
      function inspect() {
        try {
          var frame = container.querySelector("iframe");
          var frameH5P = frame && frame.contentWindow && frame.contentWindow.H5P;
          if (frameH5P && Array.isArray(frameH5P.instances) && frameH5P.instances.length > 0) {
            resolve({ h5p: frameH5P, instance: frameH5P.instances[0] });
            return;
          }
        } catch (_) {}
        if (attempts <= 0) {
          reject(new Error("لم تُسجّل مكتبة H5P.InteractiveVideo داخل المشغّل"));
          return;
        }
        attempts -= 1;
        setTimeout(inspect, 100);
      }
      inspect();
    });
  }

  function showPlayerError(error, index) {
    var reason = error && error.message ? error.message : "خطأ غير معروف";
    message.textContent = "";
    message.className = "error-message";

    var title = document.createElement("strong");
    title.textContent = reason === "Failed to fetch"
      ? "تعذر تحميل ملفات H5P من نظام إدارة التعلم."
      : "تعذر تشغيل المحتوى: " + reason;

    var help = document.createElement("p");
    help.textContent = "أعد المحاولة مرة واحدة. إذا استمر الخطأ، انسخ معلومات التشخيص الظاهرة هنا وأرسلها للمطور.";

    var diagnostic = document.createElement("pre");
    diagnostic.className = "diagnostic";
    diagnostic.dir = "ltr";
    diagnostic.textContent = [
      "Build: " + build,
      "Content: " + String(index + 1) + "/" + String(count),
      "Protocol: " + window.location.protocol,
      "H5PStandalone: " + Boolean(window.H5PStandalone && window.H5PStandalone.H5P),
      "H5P global: " + Boolean(window.H5P),
      "Runtime: assets/${H5P_RUNTIME_DIRECTORY}/main.bundle.js"
    ].join("\n");

    var retry = document.createElement("button");
    retry.type = "button";
    retry.className = "retry-button";
    retry.textContent = "إعادة المحاولة";
    retry.addEventListener("click", function () { loadContent(index); });
    message.append(title, help, diagnostic, retry);
  }

  function requestPlayerResize() {
    function resize() {
      try {
        var frame = container.querySelector("iframe");
        var frameH5P = frame && frame.contentWindow && frame.contentWindow.H5P;
        var instances = frameH5P && Array.isArray(frameH5P.instances) ? frameH5P.instances : [];
        instances.forEach(function (instance) {
          if (instance && typeof instance.trigger === "function") instance.trigger("resize");
        });
      } catch (_) {}
      try {
        var event = document.createEvent("Event");
        event.initEvent("resize", false, false);
        window.dispatchEvent(event);
      } catch (_) {}
    }
    requestAnimationFrame(resize);
    setTimeout(resize, 260);
  }

  async function loadContent(index) {
    if (index === activeContentIndex && container.querySelector("iframe")) return;
    if (contentLoading) {
      message.textContent = "جارٍ تحميل المحتوى بالفعل… انتظر حتى يكتمل (Build " + build + ").";
      message.className = "loading-message";
      return;
    }
    if (!canOpen(index)) return;
    if (activeContentIndex >= 0) captureState(activeContentIndex);
    contentLoading = true;
    state.c = index;
    state.v[index] = 1;
    message.textContent = "جارٍ تحميل المحتوى… (Build " + build + ")";
    message.className = "loading-message";
    container.textContent = "";
    persist();
    try {
      var RuntimeH5P = await ensureH5PRuntime();
      if (typeof RuntimeH5P !== "function") {
        throw new Error("H5P runtime لم يكتمل تحميله");
      }
      await new RuntimeH5P(container, {
        id: "h5p-content-" + String(index + 1),
        h5pJsonPath: packageUrl(course.contents[index].path.replace(/\/?$/, "/")),
        frameJs: packageUrl("assets/${H5P_RUNTIME_DIRECTORY}/frame.bundle.js"),
        frameCss: packageUrl("assets/${H5P_RUNTIME_DIRECTORY}/styles/h5p.css"),
        frame: true,
        fullScreen: true,
        reportingIsEnabled: true,
        // H5P core hands saved state to the content only when saveFreq is set.
        // No user is configured, so H5P keeps the state in the page and never posts it.
        saveFreq: 30,
        // Earlier answers and video position, so the learner continues where they left off.
        contentUserData: state.u[index] ? [{ state: JSON.stringify(state.u[index]) }] : undefined
      });
      var loaded = await waitForH5PInstance(40);
      liveInstances[index] = loaded.instance;
      connectVideoCompletion(loaded.h5p, loaded.instance, index);
      activeContentIndex = index;
      message.textContent = "";
      message.className = "";
      watchForXAPI(index, 20);
      requestPlayerResize();
    } catch (error) {
      showPlayerError(error, index);
    } finally {
      contentLoading = false;
      renderStatus();
    }
  }

  document.getElementById("course-title").textContent = course.title;
  // On small screens the menu overlays the video, so it starts closed.
  if (isSmallScreen()) document.body.classList.add("sidebar-collapsed");
  document.getElementById("menu-toggle").addEventListener("click", function () {
    document.body.classList.toggle("sidebar-collapsed");
    requestPlayerResize();
  });
  previous.addEventListener("click", function () { if (state.c > 0) loadContent(state.c - 1); });
  next.addEventListener("click", function () { if (state.c < count - 1) loadContent(state.c + 1); });
  restore();
  scorm.beforeFinish = function () {
    if (activeContentIndex >= 0) captureState(activeContentIndex);
    persist();
  };
  renderStatus();
  loadContent(state.c);
})();`;

export const PLAYER_CSS = String.raw`:root{--bg:#07111f;--panel:#0d1b2d;--panel-strong:#0a1626;--panel-soft:#14243a;--line:#23364e;--text:#f5f8fc;--muted:#9aabc1;--accent:#65e1b8;--accent-text:#65e1b8;--accent-contrast:#06251f;--accent-soft:#174a4a;--radius:14px;--shadow:0 18px 44px rgba(0,0,0,.32);--bar-shadow:0 10px 30px rgba(0,0,0,.18)}
*{box-sizing:border-box}
html,body{margin:0;min-height:100%;font-family:"Segoe UI",Tahoma,"Noto Sans Arabic","Noto Kufi Arabic","Geeza Pro",system-ui,-apple-system,sans-serif;background:var(--bg);color:var(--text);-webkit-font-smoothing:antialiased}
button{font:inherit}
:focus-visible{outline:2px solid var(--accent-text);outline-offset:2px}
.course-shell{min-height:100vh;display:flex;flex-direction:column}
.topbar{position:relative;z-index:5;height:76px;display:flex;align-items:center;gap:18px;padding:12px 22px;background:var(--panel-strong);border-bottom:1px solid var(--line);box-shadow:var(--bar-shadow)}
.icon-button{display:grid;place-items:center;flex-shrink:0;width:42px;height:42px;padding:0;border:1px solid var(--line);background:var(--panel-soft);color:var(--text);border-radius:12px;font-size:18px;cursor:pointer;transition:border-color .15s,color .15s}
.icon-button:hover{border-color:var(--accent);color:var(--accent-text)}
.course-heading{display:flex;flex-direction:column;gap:3px;min-width:0;flex:1}
.course-heading strong{font-size:17px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.course-heading span{font-size:13px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.score{display:flex;flex-direction:column;align-items:center;justify-content:center;flex-shrink:0;min-width:78px;height:52px;padding:0 12px;border:1px solid var(--line);border-radius:12px;background:var(--panel-soft)}
.score span{direction:ltr;font-size:19px;font-weight:800;line-height:1.1;color:var(--accent-text);font-variant-numeric:tabular-nums}
.score small{font-size:11px;color:var(--muted)}
.progress{flex-shrink:0;width:min(300px,30vw);font-size:12px;color:var(--muted)}
.progress>span{display:block;direction:rtl;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.progress>div{height:8px;margin-top:7px;background:var(--line);border-radius:99px;overflow:hidden}
.progress i{display:block;height:100%;width:0;border-radius:inherit;background:var(--accent);transition:width .4s ease}
.workspace{display:flex;direction:rtl;flex:1;min-height:0}
aside{flex-shrink:0;width:290px;padding:22px 14px;background:var(--panel);border-left:1px solid var(--line);overflow-y:auto}
aside h2{margin:0 10px 14px;font-size:12px;font-weight:700;letter-spacing:.03em;color:var(--muted)}
#course-menu{display:flex;flex-direction:column;gap:4px}
.course-item{position:relative;width:100%;display:flex;align-items:center;gap:12px;margin:0;padding:10px 12px;text-align:right;line-height:1.45;border:1px solid transparent;border-radius:12px;background:transparent;color:var(--text);cursor:pointer;transition:background .15s,border-color .15s}
.course-item:hover{background:var(--panel-soft)}
.course-item.active{background:var(--accent-soft);border-color:var(--line)}
.course-item.active::before{content:"";position:absolute;top:10px;bottom:10px;right:-1px;width:3px;border-radius:3px;background:var(--accent)}
.course-item:disabled{opacity:.4;cursor:not-allowed}
.course-item:disabled:hover{background:transparent}
.item-number{direction:ltr;display:grid;place-items:center;flex-shrink:0;width:32px;height:32px;border:1px solid var(--line);border-radius:10px;background:var(--panel-soft);color:var(--muted);font-size:12px;font-weight:700;font-variant-numeric:tabular-nums}
.course-item.active .item-number{border-color:var(--accent);color:var(--accent-text)}
.course-item.done .item-number{border-color:var(--accent);background:var(--accent);color:var(--accent-contrast)}
.content-area{direction:ltr;flex:1;min-width:0;padding:18px;background:var(--bg);color:#111;overflow:auto}
.content-area #h5p-container{width:100%;max-width:none;margin:0}
.content-area #h5p-container>iframe{display:block;width:100%!important}
.content-area #h5p-container>iframe{border-radius:var(--radius);box-shadow:var(--shadow)}
#status-message{direction:rtl;max-width:760px;margin:0 auto 14px;padding:12px 16px;text-align:center;color:var(--muted);background:var(--panel);border:1px solid var(--line);border-radius:12px}
#status-message:empty{display:none}
.loading-message{display:flex;align-items:center;justify-content:center;gap:10px}
.loading-message::before{content:"";flex-shrink:0;width:16px;height:16px;border:2px solid var(--line);border-top-color:var(--accent-text);border-radius:50%;animation:player-spin .8s linear infinite}
@keyframes player-spin{to{transform:rotate(360deg)}}
#status-message.error-message{padding:16px 18px;text-align:right;color:#912018;background:#fef3f2;border-color:#fda29b}
.error-message strong{display:block;font-size:15px}
.error-message p{margin:8px 0;color:#7a271a}
.diagnostic{direction:ltr;margin:10px 0;padding:10px 12px;text-align:left;white-space:pre-wrap;font:12px/1.6 Consolas,"SFMono-Regular",Menlo,monospace;color:#7a271a;background:#fff;border:1px solid #fecdca;border-radius:8px}
.retry-button{padding:9px 18px;border:0;border-radius:10px;background:#b42318;color:#fff;font-weight:600;cursor:pointer}
.retry-button:hover{background:#912018}
footer{position:relative;height:68px;display:flex;justify-content:center;align-items:center;gap:16px;padding:0 20px;background:var(--panel-strong);border-top:1px solid var(--line)}
footer button{min-width:120px;padding:10px 22px;border:1px solid var(--line);border-radius:12px;background:var(--panel-soft);color:var(--text);font-weight:600;cursor:pointer;transition:border-color .15s,filter .15s}
footer button:hover:not(:disabled){border-color:var(--accent)}
footer #next{border-color:var(--accent);background:var(--accent);color:var(--accent-contrast)}
footer #next:hover:not(:disabled){filter:brightness(1.08)}
#previous::before{content:"→";margin-left:8px}
#next::after{content:"←";margin-right:8px}
footer button:disabled{opacity:.4;cursor:not-allowed}
#position{direction:ltr;min-width:64px;text-align:center;font-size:13px;color:var(--muted);font-variant-numeric:tabular-nums}
.build-id{position:absolute;left:16px;bottom:6px;direction:ltr;font-size:10px;color:var(--muted);opacity:.55}
.sidebar-collapsed aside{display:none}
@media(max-width:760px){.topbar{gap:10px;padding:10px 12px}.progress{display:none}.score{min-width:64px;height:46px}.score span{font-size:16px}.course-heading strong{font-size:14px}aside{position:fixed;z-index:20;top:76px;right:0;bottom:68px;width:min(85vw,320px);box-shadow:-12px 0 30px rgba(0,0,0,.5)}.sidebar-collapsed aside{display:none}.content-area{padding:10px}footer{gap:10px}footer button{min-width:0;padding:10px 16px}.build-id{display:none}}
@media(prefers-reduced-motion:reduce){*{transition:none!important}.loading-message::before{animation-duration:2.4s}}`;

export const PLAYER_RESPONSIVE_CSS = String.raw`.content-area #h5p-container{width:min(100%,calc(177.78vh - 320px));max-width:100%;margin:0 auto}@media(max-width:760px){.content-area #h5p-container{width:100%;max-width:none}}`;
