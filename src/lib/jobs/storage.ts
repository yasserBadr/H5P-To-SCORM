import { mkdir, readdir, readFile, rm, stat, utimes } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const ROOT = path.join(os.tmpdir(), "h5p-scorm");

export type JobMeta = {
  title: string;
  filename: string;
  size: number;
  mainLibrary: string;
  version: string;
  /** Bytes the job takes on disk (uploaded archive plus extracted files). */
  diskBytes?: number;
};

export const validJobId = (id: string) => /^job_[a-f0-9]{16}$/.test(id);

export function jobDir(id: string) {
  if (!validJobId(id)) throw new Error("Invalid job identifier");
  return path.join(ROOT, id);
}

export async function createJob(id: string) {
  await mkdir(ROOT, { recursive: true });
  const dir = jobDir(id);
  await mkdir(dir, { recursive: false });
  return dir;
}

export async function readMeta(id: string): Promise<JobMeta> {
  return JSON.parse(await readFile(path.join(jobDir(id), "meta.json"), "utf8")) as JobMeta;
}

/** Marks a job as recently used, so expiry counts from its last use rather than its upload. */
export async function touchJob(id: string) {
  const now = new Date();
  await utimes(jobDir(id), now, now).catch(() => undefined);
}

const ttlMilliseconds = () => Number(process.env.H5P_JOB_TTL_HOURS || 6) * 3_600_000;

/** Deletes jobs that have not been used for longer than H5P_JOB_TTL_HOURS. */
export async function cleanupExpired() {
  await mkdir(ROOT, { recursive: true });
  const ttl = ttlMilliseconds();
  for (const name of await readdir(ROOT)) {
    if (!validJobId(name)) continue;
    try {
      const info = await stat(jobDir(name));
      if (Date.now() - info.mtimeMs > ttl) await rm(jobDir(name), { recursive: true, force: true });
    } catch {
      // The job may have been removed concurrently.
    }
  }
}

/** Bytes used by all stored jobs, from the size recorded in each job's metadata. */
export async function storageUsage() {
  await mkdir(ROOT, { recursive: true });
  let total = 0;
  for (const name of await readdir(ROOT)) {
    if (!validJobId(name)) continue;
    try {
      const meta = await readMeta(name);
      total += meta.diskBytes ?? meta.size;
    } catch {
      // A job still uploading has no metadata yet; its size is bounded by the upload limit.
    }
  }
  return total;
}

let cleanupTimer: NodeJS.Timeout | null = null;

/** Sweeps expired jobs now and then every `intervalMs`, once per server process. */
export function startPeriodicCleanup(intervalMs = 15 * 60_000) {
  if (cleanupTimer) return;
  const sweep = () => void cleanupExpired().catch((error) => console.error("Job cleanup failed", error));
  cleanupTimer = setInterval(sweep, intervalMs);
  cleanupTimer.unref();
  sweep();
}
