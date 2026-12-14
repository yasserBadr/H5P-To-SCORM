import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { RUNTIME_FILE_HEADERS } from "@/lib/security/headers";

export const runtime = "nodejs";

const types: Record<string, string> = {
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".eot": "application/vnd.ms-fontobject",
  ".png": "image/png",
  ".svg": "image/svg+xml"
};

const notFound = () => new Response("Not found", { status: 404 });

/** Serves the h5p-standalone runtime used by the preview. */
export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path: segments } = await params;
  const root = path.resolve(process.cwd(), "node_modules", "h5p-standalone", "dist");
  const target = path.resolve(root, ...segments);
  if (!target.startsWith(root + path.sep)) return notFound();
  try {
    const info = await stat(target);
    if (!info.isFile()) return notFound();
    return new Response(Readable.toWeb(createReadStream(target)) as ReadableStream, {
      headers: {
        ...RUNTIME_FILE_HEADERS,
        "content-type": types[path.extname(target).toLowerCase()] || "application/octet-stream",
        "content-length": String(info.size),
        "cache-control": "public, max-age=31536000, immutable"
      }
    });
  } catch {
    return notFound();
  }
}
