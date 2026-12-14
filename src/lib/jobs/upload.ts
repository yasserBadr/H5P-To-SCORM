import { createWriteStream } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { finished } from "node:stream/promises";
import Busboy from "busboy";

/**
 * Streams the single .h5p file of a multipart request to `archive` and
 * resolves with its original file name only once the file is fully written
 * and closed on disk. Busboy's "finish" alone is not enough: it fires when the
 * request is parsed, possibly before the write stream has flushed, and the ZIP
 * would then be read while still incomplete.
 */
export function saveUploadedH5P(request: Request, archive: string, maxBytes: number): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    let settled = false;
    const fail = (error: unknown) => {
      if (settled) return;
      settled = true;
      reject(error instanceof Error ? error : new Error(String(error)));
    };

    let original = "upload.h5p";
    let written: Promise<void> | null = null;
    const bus = Busboy({
      headers: Object.fromEntries(request.headers),
      limits: { files: 1, fileSize: maxBytes, fields: 0 }
    });

    bus.on("file", (_name, file, info) => {
      if (written) {
        file.resume();
        return;
      }
      original = path.basename(info.filename || "upload.h5p");
      if (!original.toLowerCase().endsWith(".h5p")) {
        file.resume();
        fail(new Error("Only .h5p files are supported"));
        return;
      }
      const out = createWriteStream(archive, { flags: "wx" });
      file.on("limit", () => {
        file.unpipe(out);
        out.destroy();
        file.resume();
        fail(new Error("Upload exceeds configured size limit"));
      });
      file.on("error", fail);
      file.pipe(out);
      written = finished(out);
      written.catch(fail);
    });
    bus.on("error", fail);
    bus.on("close", () => {
      if (!written) {
        fail(new Error("No H5P file was uploaded"));
        return;
      }
      written.then(() => {
        if (settled) return;
        settled = true;
        resolve(original);
      }, fail);
    });

    if (!request.body) {
      fail(new Error("Invalid multipart upload"));
      return;
    }
    Readable.fromWeb(request.body as never)
      .on("error", fail)
      .pipe(bus);
  });
}
