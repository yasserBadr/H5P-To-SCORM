import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { saveUploadedH5P } from "../src/lib/jobs/upload";

const temporaryDirectories: string[] = [];
afterEach(async () =>
  Promise.all(temporaryDirectories.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
);

async function workspace() {
  const dir = await mkdtemp(path.join(os.tmpdir(), "h5p-upload-"));
  temporaryDirectories.push(dir);
  return path.join(dir, "upload.h5p");
}

/** Sends the multipart body in small chunks, like a real network upload. */
function multipartRequest(filename: string, payload: Buffer | null) {
  const boundary = "----h5ptestboundary";
  const parts: Buffer[] = [];
  if (payload) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/octet-stream\r\n\r\n`
      )
    );
    parts.push(payload, Buffer.from("\r\n"));
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`));
  const body = Buffer.concat(parts);
  let offset = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset >= body.length) {
        controller.close();
        return;
      }
      const end = Math.min(body.length, offset + 64 * 1024);
      controller.enqueue(new Uint8Array(body.subarray(offset, end)));
      offset = end;
    }
  });
  return new Request("http://localhost/api/jobs", {
    method: "POST",
    headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
    body: stream,
    duplex: "half"
  } as RequestInit);
}

describe("H5P upload", () => {
  it("resolves only after the whole file is on disk", async () => {
    const archive = await workspace();
    const payload = Buffer.alloc(12 * 1024 * 1024);
    for (let i = 0; i < payload.length; i += 1) payload[i] = i % 251;
    const name = await saveUploadedH5P(multipartRequest("lesson.h5p", payload), archive, 50 * 1024 * 1024);
    expect(name).toBe("lesson.h5p");
    const saved = await readFile(archive);
    expect(saved.length).toBe(payload.length);
    expect(saved.equals(payload)).toBe(true);
  });

  it("rejects files that are not .h5p", async () => {
    const archive = await workspace();
    await expect(saveUploadedH5P(multipartRequest("notes.zip", Buffer.from("x")), archive, 1024)).rejects.toThrow(
      "Only .h5p files"
    );
  });

  it("rejects uploads over the size limit", async () => {
    const archive = await workspace();
    await expect(saveUploadedH5P(multipartRequest("big.h5p", Buffer.alloc(4096)), archive, 1024)).rejects.toThrow(
      "size limit"
    );
  });

  it("rejects a request without a file", async () => {
    const archive = await workspace();
    await expect(saveUploadedH5P(multipartRequest("x.h5p", null), archive, 1024)).rejects.toThrow("No H5P file");
  });
});
