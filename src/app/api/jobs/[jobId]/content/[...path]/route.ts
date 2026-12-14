import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { jobDir, validJobId } from "@/lib/jobs/storage";
import { UPLOADED_FILE_HEADERS } from "@/lib/security/headers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const types: Record<string, string> = {
  ".json": "application/json; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".ogg": "audio/ogg",
  ".mp3": "audio/mpeg",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".vtt": "text/vtt; charset=utf-8"
};

const notFound = () => new Response("Not found", { status: 404 });

export async function GET(_request: Request, { params }: { params: Promise<{ jobId: string; path: string[] }> }) {
  const { jobId, path: segments } = await params;
  if (!validJobId(jobId)) return notFound();
  const root = path.resolve(jobDir(jobId), "content");
  const target = path.resolve(root, ...segments);
  if (!target.startsWith(root + path.sep)) return notFound();
  try {
    const info = await stat(target);
    if (!info.isFile()) return notFound();
    return new Response(Readable.toWeb(createReadStream(target)) as ReadableStream, {
      headers: {
        ...UPLOADED_FILE_HEADERS,
        "content-type": types[path.extname(target).toLowerCase()] || "application/octet-stream",
        "content-length": String(info.size),
        "cache-control": "private, max-age=3600"
      }
    });
  } catch {
    return notFound();
  }
}
