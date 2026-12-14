import { describe, expect, it } from "vitest";
import { requiredInteractionIds } from "../src/lib/h5p/interactions";

const action = (library: string, subContentId?: string) => ({ action: { library, subContentId, params: {} } });

describe("required interactions of an Interactive Video", () => {
  it("lists scored interactions and skips non-graded ones", () => {
    const content = {
      interactiveVideo: {
        assets: {
          interactions: [
            action("H5P.MultiChoice 1.16", "q1"),
            action("H5P.Text 1.1", "text"),
            action("H5P.TrueFalse 1.8", "q2"),
            action("H5P.IVHotspot 1.2", "hotspot"),
            action("H5P.Questionnaire 1.3", "survey"),
            action("H5P.Blanks 1.14"),
            action("H5P.DragText 1.10", "q1")
          ]
        }
      }
    };
    expect(requiredInteractionIds(content)).toEqual(["q1", "q2"]);
  });

  it("counts the end summary task only when it is shown", () => {
    const withSummary = (summaries: unknown) => ({
      interactiveVideo: {
        assets: { interactions: [] },
        summary: { task: { library: "H5P.Summary 1.10", subContentId: "end", params: { summaries } } }
      }
    });
    expect(requiredInteractionIds(withSummary([{ summary: ["a", "b"] }]))).toEqual(["end"]);
    expect(requiredInteractionIds(withSummary([{}]))).toEqual([]);
    expect(requiredInteractionIds(withSummary([]))).toEqual([]);
  });

  it("returns nothing for malformed content", () => {
    expect(requiredInteractionIds(null)).toEqual([]);
    expect(requiredInteractionIds({})).toEqual([]);
    expect(requiredInteractionIds({ interactiveVideo: { assets: { interactions: "x" } } })).toEqual([]);
  });
});
