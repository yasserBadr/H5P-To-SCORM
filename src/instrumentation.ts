/**
 * Runs once when the server starts: expired upload jobs are removed on a
 * timer, not only when someone uploads a new file.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startPeriodicCleanup } = await import("@/lib/jobs/storage");
  startPeriodicCleanup();
}
