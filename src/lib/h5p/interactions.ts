/**
 * Interaction types inside an Interactive Video that a learner answers and
 * that report a score. Text, images, links, hotspots, "go to" buttons and
 * questionnaires are not counted: they cannot be "answered" for a grade.
 */
const SCORED_LIBRARIES = new Set([
  "H5P.Blanks",
  "H5P.DragQuestion",
  "H5P.DragText",
  "H5P.FreeTextQuestion",
  "H5P.MarkTheWords",
  "H5P.MultiChoice",
  "H5P.MultiMediaChoice",
  "H5P.SingleChoiceSet",
  "H5P.Summary",
  "H5P.TrueFalse"
]);

type Runnable = { library?: unknown; subContentId?: unknown; params?: Record<string, unknown> };

const machineName = (library: unknown) => (typeof library === "string" ? library.trim().split(/\s+/)[0] : "");

function scoredId(runnable: Runnable | undefined) {
  if (!runnable || !SCORED_LIBRARIES.has(machineName(runnable.library))) return null;
  return typeof runnable.subContentId === "string" && runnable.subContentId ? runnable.subContentId : null;
}

// Mirrors InteractiveVideo's own test for whether the end summary task is shown.
function summaryIsShown(task: Runnable | undefined) {
  const summaries = task?.params?.summaries;
  if (!Array.isArray(summaries) || !summaries.length) return false;
  const first = summaries[0] as { summary?: unknown } | undefined;
  return Array.isArray(first?.summary) && first.summary.length > 0;
}

/**
 * Returns the subContentIds of the scored interactions in an Interactive Video
 * content.json. These are what the "all_required" completion rule waits for.
 */
export function requiredInteractionIds(content: unknown): string[] {
  const video = (content as { interactiveVideo?: Record<string, unknown> } | null)?.interactiveVideo;
  if (!video || typeof video !== "object") return [];
  const ids: string[] = [];
  const interactions = (video.assets as { interactions?: unknown } | undefined)?.interactions;
  if (Array.isArray(interactions)) {
    for (const interaction of interactions) {
      const id = scoredId((interaction as { action?: Runnable } | null)?.action);
      if (id) ids.push(id);
    }
  }
  const task = (video.summary as { task?: Runnable } | undefined)?.task;
  if (summaryIsShown(task)) {
    const id = scoredId(task);
    if (id) ids.push(id);
  }
  return [...new Set(ids)];
}
