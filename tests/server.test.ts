import { afterEach, describe, expect, it, vi } from "vitest";
import { access, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { extractAndValidate } from "../src/lib/h5p/extractor";
import { contentDisposition, downloadNames, generateScormPackage } from "../src/lib/scorm/generator";
import { acquireExportSlot, rateLimit } from "../src/lib/security/limits";
import { proxy } from "../src/proxy";
import { rawZip } from "./helpers/zip";

const temporaryDirectories: string[] = [];
afterEach(async () => {
  vi.unstubAllEnvs();
  await Promise.all(temporaryDirectories.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function workspace() {
  const dir = await mkdtemp(path.join(os.tmpdir(), "h5p-server-test-"));
  temporaryDirectories.push(dir);
  return dir;
}

describe("package extraction", () => {
  it("refuses entries that escape the destination", async () => {
    const dir = await workspace();
    for (const name of ["../escape.txt", "content/../../escape.txt", "/abs.txt", "C:/win.txt"]) {
      const archive = path.join(dir, `bad-${Math.random().toString(16).slice(2)}.h5p`);
      await writeFile(
        archive,
        rawZip([
          { name: "h5p.json", data: "{}" },
          { name, data: "x" }
        ])
      );
      const destination = await mkdtemp(path.join(dir, "out-"));
      await expect(extractAndValidate(archive, destination)).rejects.toThrow(
        /Unsafe path|invalid relative path|absolute path/
      );
    }
    await expect(access(path.join(dir, "escape.txt"))).rejects.toThrow();
  });

  it("rejects packages that are not Interactive Video", async () => {
    const dir = await workspace();
    const archive = path.join(dir, "other.h5p");
    await writeFile(
      archive,
      rawZip([
        { name: "h5p.json", data: JSON.stringify({ mainLibrary: "H5P.MultiChoice" }) },
        { name: "content/content.json", data: "{}" }
      ])
    );
    await expect(extractAndValidate(archive, await mkdtemp(path.join(dir, "out-")))).rejects.toThrow(
      "not H5P Interactive Video"
    );
  });
});

describe("SCORM export", () => {
  it("removes its temporary folder when the build fails", async () => {
    const before = (await readdir(os.tmpdir())).filter((name) => name.startsWith("h5p-scorm-build-"));
    await expect(
      generateScormPackage({
        jobIds: ["job_0000000000000000"],
        courseTitle: "x",
        passingScore: 70,
        navigation: "free",
        completionRule: "all_completed",
        playerBackground: "#000000",
        playerAccent: "#ffffff"
      })
    ).rejects.toThrow("لم يعد متاحًا");
    const after = (await readdir(os.tmpdir())).filter((name) => name.startsWith("h5p-scorm-build-"));
    expect(after.filter((name) => !before.includes(name))).toEqual([]);
  });

  it("keeps an Arabic course title in the download name", () => {
    const names = downloadNames("مقرر السلامة: الوحدة 1/2");
    expect(names.ascii).toMatch(/^_?1_2_SCORM_1\.2_build-.*\.zip$|^H5P_Course_SCORM/);
    expect(names.unicode).toBe("مقرر السلامة الوحدة 1 2 - SCORM 1.2.zip");
    const header = contentDisposition("مقرر السلامة");
    expect(header).toContain(`filename*=UTF-8''${encodeURIComponent("مقرر السلامة - SCORM 1.2.zip")}`);
    expect(header).toMatch(/^attachment; filename="[\x20-\x7e]+";/);
  });
});

describe("limits", () => {
  it("rate limits per client within a window and resets after it", () => {
    const scope = `test-${Math.random()}`;
    expect(rateLimit(scope, "a", 2, 60_000, 0)).toBe(0);
    expect(rateLimit(scope, "a", 2, 60_000, 1)).toBe(0);
    expect(rateLimit(scope, "a", 2, 60_000, 2)).toBe(60);
    expect(rateLimit(scope, "b", 2, 60_000, 2)).toBe(0);
    expect(rateLimit(scope, "a", 2, 60_000, 60_001)).toBe(0);
  });

  it("limits concurrent exports and frees the slot once", () => {
    const first = acquireExportSlot(1);
    expect(first).not.toBeNull();
    expect(acquireExportSlot(1)).toBeNull();
    first!();
    first!();
    const second = acquireExportSlot(1);
    expect(second).not.toBeNull();
    second!();
  });
});

describe("optional password", () => {
  const request = (pathname: string, auth?: string) =>
    new NextRequest(`http://localhost${pathname}`, {
      headers: auth ? { authorization: `Basic ${Buffer.from(auth).toString("base64")}` } : {}
    });
  const allowed = (response: Response) => response.headers.get("x-middleware-next") === "1";

  it("is off unless APP_PASSWORD is set", () => {
    vi.stubEnv("APP_PASSWORD", "");
    expect(allowed(proxy(request("/")))).toBe(true);
  });

  it("asks for credentials and accepts only the right ones", () => {
    vi.stubEnv("APP_PASSWORD", "s3cret");
    const denied = proxy(request("/"));
    expect(denied.status).toBe(401);
    expect(denied.headers.get("www-authenticate")).toContain("Basic");
    expect(proxy(request("/", "admin:wrong")).status).toBe(401);
    expect(allowed(proxy(request("/api/scorm", "admin:s3cret")))).toBe(true);
    vi.stubEnv("APP_USER", "teacher");
    expect(proxy(request("/", "admin:s3cret")).status).toBe(401);
    expect(allowed(proxy(request("/", "teacher:s3cret")))).toBe(true);
  });

  it("leaves package files and the runtime reachable for the sandboxed preview", () => {
    vi.stubEnv("APP_PASSWORD", "s3cret");
    expect(allowed(proxy(request("/api/jobs/job_0123456789abcdef/content/h5p.json")))).toBe(true);
    expect(allowed(proxy(request("/api/runtime/main.bundle.js")))).toBe(true);
    expect(proxy(request("/api/preview/job_0123456789abcdef")).status).toBe(401);
    expect(proxy(request("/api/jobs")).status).toBe(401);
  });
});
