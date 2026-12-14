/**
 * Simple in-process limits for a single server instance. Behind several
 * instances, put an external rate limiter (reverse proxy, gateway) in front.
 */

const number = (value: string | undefined, fallback: number) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

export const limits = () => ({
  /** Uploads per client IP per window. */
  uploadsPerWindow: number(process.env.UPLOADS_PER_WINDOW, 60),
  /** SCORM exports per client IP per window. */
  exportsPerWindow: number(process.env.EXPORTS_PER_WINDOW, 20),
  windowMilliseconds: number(process.env.RATE_LIMIT_WINDOW_MINUTES, 10) * 60_000,
  /** Total disk space all stored jobs may use. */
  maxStorageBytes: number(process.env.MAX_STORAGE_MB, 20_480) * 1024 * 1024,
  /** SCORM exports built at the same time. */
  maxConcurrentExports: number(process.env.MAX_CONCURRENT_EXPORTS, 2)
});

/** The client IP as reported by the first proxy, or a shared bucket when unknown. */
export function clientKey(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip") || "unknown";
}

const buckets = new Map<string, { count: number; resetAt: number }>();

/**
 * Fixed-window counter. Returns 0 when the request is allowed, otherwise the
 * number of seconds until the client may try again.
 */
export function rateLimit(
  scope: string,
  key: string,
  maxPerWindow: number,
  windowMilliseconds: number,
  now = Date.now()
) {
  if (buckets.size > 10_000) {
    for (const [name, bucket] of buckets) if (bucket.resetAt <= now) buckets.delete(name);
  }
  const name = `${scope}:${key}`;
  const bucket = buckets.get(name);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(name, { count: 1, resetAt: now + windowMilliseconds });
    return 0;
  }
  if (bucket.count >= maxPerWindow) return Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
  bucket.count += 1;
  return 0;
}

let activeExports = 0;

/** Reserves an export slot; returns a release function, or null when all slots are busy. */
export function acquireExportSlot(maxConcurrent: number) {
  if (activeExports >= maxConcurrent) return null;
  activeExports += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeExports -= 1;
  };
}

export const tooManyRequests = (retryAfterSeconds: number, message: string) =>
  Response.json({ error: message }, { status: 429, headers: { "retry-after": String(retryAfterSeconds) } });
