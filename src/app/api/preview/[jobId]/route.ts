import { prepareH5PPackage } from "@/lib/h5p/dependency-resolver";
import { jobDir, touchJob, validJobId } from "@/lib/jobs/storage";
import { PREVIEW_SANDBOX } from "@/lib/security/headers";
import path from "node:path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const html = (jobId: string) => `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>H5P Preview</title>
  <style>
    html,body{margin:0;min-height:100%;font-family:Arial,sans-serif;background:#fff}
    #status{padding:28px;text-align:center;color:#64748b;line-height:1.7}
    #status.error{margin:16px;color:#b42318;background:#fee4e2;border:1px solid #fda29b;border-radius:10px}
    #retry{display:none;margin:12px auto;border:0;border-radius:8px;background:#b42318;color:#fff;padding:9px 16px;cursor:pointer}
  </style>
</head>
<body>
  <div id="status">جارٍ تحميل مكتبات H5P والتفاعلات…</div>
  <button id="retry" type="button" onclick="location.reload()">إعادة المحاولة</button>
  <div id="h5p-container" dir="ltr"></div>
  <script>
    // In the sandbox the page has no storage; H5P expects localStorage, so give
    // it an in-memory one that lasts for this preview only.
    (function () {
      function memoryStorage() {
        var data = {};
        return {
          getItem: function (key) { return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null; },
          setItem: function (key, value) { data[key] = String(value); },
          removeItem: function (key) { delete data[key]; },
          clear: function () { data = {}; },
          key: function (index) { return Object.keys(data)[index] || null; },
          get length() { return Object.keys(data).length; }
        };
      }
      ["localStorage", "sessionStorage"].forEach(function (name) {
        try { void window[name]; }
        catch (_) {
          try { Object.defineProperty(window, name, { value: memoryStorage(), configurable: true }); } catch (_) {}
        }
      });
    })();
  </script>
  <script src="/api/runtime/main.bundle.js"></script>
  <script>
    (async function () {
      var status = document.getElementById("status");
      var retry = document.getElementById("retry");
      var container = document.getElementById("h5p-container");
      try {
        if (!window.H5PStandalone || typeof window.H5PStandalone.H5P !== "function") {
          throw new Error("لم يكتمل تحميل مشغّل H5P");
        }
        await new window.H5PStandalone.H5P(container, {
          id: "h5p-preview-${jobId}",
          h5pJsonPath: "/api/jobs/${jobId}/content",
          frameJs: "/api/runtime/frame.bundle.js",
          frameCss: "/api/runtime/styles/h5p.css",
          frame: true,
          fullScreen: true,
          reportingIsEnabled: true,
          // Render in this (sandboxed) page itself: the sandbox keeps the
          // runtime from writing into a nested about:blank frame.
          embedType: "div"
        });
        await new Promise(function (resolve, reject) {
          var attempts = 40;
          function inspect() {
            try {
              var h5p = window.H5P;
              if (h5p && Array.isArray(h5p.instances) && h5p.instances.length) return resolve();
            } catch (_) {}
            if (attempts-- <= 0) return reject(new Error("لم تُسجّل مكتبة H5P.InteractiveVideo داخل المشغّل"));
            setTimeout(inspect, 100);
          }
          inspect();
        });
        status.remove();
      } catch (error) {
        status.className = "error";
        status.textContent = "تعذرت المعاينة: " + (error && error.message ? error.message : "خطأ غير معروف");
        retry.style.display = "block";
      }
    })();
  </script>
</body>
</html>`;

export async function GET(_request: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  if (!validJobId(jobId)) return new Response("Not found", { status: 404 });
  try {
    await prepareH5PPackage(path.join(jobDir(jobId), "content"));
    await touchJob(jobId);
    return new Response(html(jobId), {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        // The uploaded package's own JavaScript runs in this page. The sandbox
        // gives it an opaque origin, so it cannot read or act on this app's
        // origin (cookies, storage, same-origin requests to the app).
        "content-security-policy": PREVIEW_SANDBOX
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "تعذرت المعاينة";
    return new Response(
      `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><body><p>${message.replaceAll("<", "&lt;")}</p></body></html>`,
      {
        status: 422,
        headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }
      }
    );
  }
}
