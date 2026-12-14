import { randomBytes } from "node:crypto";
import { mkdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { extractAndValidate } from "@/lib/h5p/extractor";
import { cleanupExpired, createJob, storageUsage } from "@/lib/jobs/storage";
import { saveUploadedH5P } from "@/lib/jobs/upload";
import { clientKey, limits, rateLimit, tooManyRequests } from "@/lib/security/limits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const settings = limits();
  const retryAfter = rateLimit("upload", clientKey(request), settings.uploadsPerWindow, settings.windowMilliseconds);
  if (retryAfter) return tooManyRequests(retryAfter, "عدد كبير من عمليات الرفع. حاول مرة أخرى بعد قليل.");

  const max = Number(process.env.MAX_UPLOAD_SIZE_MB || 1000) * 1024 * 1024;
  const length = Number(request.headers.get("content-length") || 0);
  if (length > max + 1024 * 1024) return Response.json({ error: "الملف أكبر من الحد المسموح." }, { status: 413 });
  const type = request.headers.get("content-type") || "";
  if (!type.startsWith("multipart/form-data") || !request.body) {
    return Response.json({ error: "Invalid multipart upload" }, { status: 400 });
  }

  await cleanupExpired();
  // The request size is the best estimate of what the upload will need before accepting it.
  if ((await storageUsage()) + Math.max(length, 1) > settings.maxStorageBytes) {
    return Response.json({ error: "مساحة التخزين المؤقتة ممتلئة حاليًا. حاول لاحقًا." }, { status: 507 });
  }

  const id = `job_${randomBytes(8).toString("hex")}`;
  const dir = await createJob(id);
  const archive = path.join(dir, "upload.h5p");
  try {
    const original = await saveUploadedH5P(request, archive, max);
    const content = path.join(dir, "content");
    await mkdir(content);
    const { extractedBytes, ...parsed } = await extractAndValidate(archive, content);
    const size = (await stat(archive)).size;
    const meta = { ...parsed, filename: original, size, diskBytes: size + extractedBytes };
    await writeFile(path.join(dir, "meta.json"), JSON.stringify(meta));
    return Response.json({ jobId: id, ...parsed, filename: original, size }, { status: 201 });
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    return Response.json(
      { error: error instanceof Error ? error.message : "Unable to extract H5P package" },
      { status: 422 }
    );
  }
}
