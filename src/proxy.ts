import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Optional password protection for the whole app (HTTP Basic auth), enabled
 * by setting APP_PASSWORD (and optionally APP_USER, default "admin").
 *
 * Two routes stay open: the files of an uploaded package and the H5P runtime.
 * The preview runs sandboxed with an opaque origin, so the browser does not
 * send credentials with its fetches; those files are only reachable through a
 * random, unguessable job identifier.
 */
const OPEN_PATHS = [/^\/api\/jobs\/job_[a-f0-9]{16}\/content\//, /^\/api\/runtime\//];

function same(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function proxy(request: NextRequest) {
  const password = process.env.APP_PASSWORD;
  if (!password) return NextResponse.next();
  if (OPEN_PATHS.some((pattern) => pattern.test(request.nextUrl.pathname))) return NextResponse.next();

  const header = request.headers.get("authorization") || "";
  if (header.startsWith("Basic ")) {
    const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
    const separator = decoded.indexOf(":");
    const user = decoded.slice(0, separator);
    const given = decoded.slice(separator + 1);
    if (separator >= 0 && same(user, process.env.APP_USER || "admin") && same(given, password))
      return NextResponse.next();
  }
  return new NextResponse("Authentication required", {
    status: 401,
    headers: { "www-authenticate": 'Basic realm="H5P to SCORM", charset="UTF-8"' }
  });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"]
};
