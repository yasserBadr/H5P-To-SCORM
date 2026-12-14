/**
 * Uploaded H5P packages contain arbitrary JavaScript. The preview page runs
 * it inside a CSP sandbox (an opaque origin) instead of on the app's origin.
 */
export const PREVIEW_SANDBOX =
  "sandbox allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation";

/**
 * Headers for files read from an uploaded package. A file opened directly
 * (for example an SVG with a script) is sandboxed without scripts, and the
 * sandboxed preview, whose origin is opaque ("null"), may still fetch the
 * package's JSON and fonts.
 */
export const UPLOADED_FILE_HEADERS: Record<string, string> = {
  "content-security-policy":
    "sandbox; default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'",
  "x-content-type-options": "nosniff",
  "access-control-allow-origin": "*",
  "cross-origin-resource-policy": "cross-origin"
};

/** The h5p-standalone runtime is loaded by the sandboxed preview, so it needs CORS for its fonts. */
export const RUNTIME_FILE_HEADERS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "access-control-allow-origin": "*"
};
