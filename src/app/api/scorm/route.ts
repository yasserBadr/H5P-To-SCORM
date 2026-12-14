import { createReadStream } from "node:fs";
import { rm, stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { contentDisposition, generateScormPackage, type ScormSettings } from "@/lib/scorm/generator";
import { DEFAULT_ACCENT, DEFAULT_BACKGROUND } from "@/lib/scorm/palette";
import { acquireExportSlot, clientKey, limits, rateLimit } from "@/lib/security/limits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const navigations = new Set<ScormSettings["navigation"]>(["free", "sequential"]);
const rules = new Set<ScormSettings["completionRule"]>([
  "all_completed",
  "all_visited",
  "passing_score",
  "all_required"
]);

const escapeHtml = (value: string) =>
  value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

/**
 * The export is a plain link, so a failure is shown to people as a page they
 * can read (with a way back) rather than as raw JSON; scripts still get JSON.
 */
function failure(request: Request, status: number, message: string, headers: Record<string, string> = {}) {
  if (!(request.headers.get("accept") || "").includes("text/html")) {
    return Response.json({ error: message }, { status, headers });
  }
  const page = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>تعذر التصدير</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:"Segoe UI",Tahoma,sans-serif;background:#07111f;color:#f5f8fc}main{max-width:560px;margin:24px;padding:28px;border:1px solid #23344c;border-radius:18px;background:#0e1b2d;line-height:1.8}h1{margin:0 0 8px;font-size:22px;color:#ff9d9d}a{display:inline-block;margin-top:14px;border-radius:10px;padding:10px 16px;background:#65e1b8;color:#06251f;font-weight:700;text-decoration:none}</style></head>
<body><main><h1>تعذر إنشاء حزمة SCORM</h1><p>${escapeHtml(message)}</p><a href="/">العودة إلى التطبيق</a></main></body></html>`;
  return new Response(page, {
    status,
    headers: { ...headers, "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }
  });
}

export async function GET(request: Request) {
  const settings = limits();
  const retryAfter = rateLimit("export", clientKey(request), settings.exportsPerWindow, settings.windowMilliseconds);
  if (retryAfter)
    return failure(request, 429, "عدد كبير من عمليات التصدير. حاول مرة أخرى بعد قليل.", {
      "retry-after": String(retryAfter)
    });
  const release = acquireExportSlot(settings.maxConcurrentExports);
  if (!release)
    return failure(request, 429, "يجري إنشاء حزم أخرى الآن. حاول مرة أخرى بعد دقيقة.", { "retry-after": "60" });

  const url = new URL(request.url);
  const navigation = url.searchParams.get("navigation") as ScormSettings["navigation"];
  const completionRule = url.searchParams.get("completionRule") as ScormSettings["completionRule"];
  const passingScore = Number(url.searchParams.get("passingScore") ?? 70);
  let generated: Awaited<ReturnType<typeof generateScormPackage>>;
  try {
    generated = await generateScormPackage({
      jobIds: url.searchParams.getAll("job"),
      courseTitle: url.searchParams.get("title") || "H5P Course",
      passingScore: Number.isFinite(passingScore) ? passingScore : 70,
      navigation: navigations.has(navigation) ? navigation : "free",
      completionRule: rules.has(completionRule) ? completionRule : "all_completed",
      playerBackground: url.searchParams.get("playerBackground") || DEFAULT_BACKGROUND,
      playerAccent: url.searchParams.get("playerAccent") || DEFAULT_ACCENT
    });
  } catch (error) {
    release();
    return failure(request, 422, error instanceof Error ? error.message : "تعذر إنشاء حزمة SCORM.");
  }
  // The slot covers building the package; streaming it out does not hold one.
  release();

  const cleanup = () => void rm(generated.temporaryDirectory, { recursive: true, force: true });
  try {
    const size = (await stat(generated.zipPath)).size;
    const source = createReadStream(generated.zipPath);
    source.once("close", cleanup);
    source.once("error", cleanup);
    return new Response(Readable.toWeb(source) as ReadableStream, {
      headers: {
        "content-type": "application/zip",
        "content-length": String(size),
        "content-disposition": contentDisposition(generated.title),
        "cache-control": "no-store"
      }
    });
  } catch (error) {
    cleanup();
    return failure(request, 500, error instanceof Error ? error.message : "تعذر إرسال حزمة SCORM.");
  }
}
