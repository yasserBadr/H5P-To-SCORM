import { describe, expect, it } from "vitest";
import vm from "node:vm";
import { PLAYER_JS, SCORM_12_JS, type ScormCourse } from "../src/lib/scorm/templates";

type Listener = (event: unknown) => void;

function fakeElement() {
  const listeners: Record<string, Listener[]> = {};
  const element = {
    textContent: "",
    className: "",
    disabled: false,
    title: "",
    type: "",
    dir: "",
    style: {} as Record<string, string>,
    children: [] as unknown[],
    append: (...nodes: unknown[]) => {
      element.children.push(...nodes);
    },
    appendChild: (node: unknown) => {
      element.children.push(node);
    },
    addEventListener: (type: string, listener: Listener) => {
      (listeners[type] ||= []).push(listener);
    },
    querySelector: (_selector: string): unknown => null,
    querySelectorAll: (_selector: string): unknown[] => []
  };
  return element;
}

/** An InteractiveVideo stand-in: its score is the sum of its answered questions. */
function fakeVideo(maxScore: number) {
  const answers: Record<string, number> = {};
  const listeners: Listener[] = [];
  const videoListeners: Listener[] = [];
  const dispatcher = {
    on: (_type: string, listener: Listener) => {
      listeners.push(listener);
    }
  };
  const instance = {
    getScore: () => Object.values(answers).reduce((sum, value) => sum + value, 0),
    getMaxScore: () => maxScore,
    getCurrentState: () => ({ progress: 4, answers: Object.keys(answers) }),
    video: {
      on: (_type: string, listener: Listener) => {
        videoListeners.push(listener);
      }
    },
    $container: null
  };
  const statement = (verb: string, objectId: string, raw?: number, max?: number) => ({
    data: {
      statement: {
        verb: { id: `http://adlnet.gov/expapi/verbs/${verb}` },
        object: { id: objectId },
        result: raw === undefined ? undefined : { score: { raw, max, scaled: raw / (max || 1) } }
      }
    }
  });
  return {
    instance,
    frame: { contentWindow: { H5P: { instances: [instance], externalDispatcher: dispatcher, Video: { ENDED: 0 } } } },
    /** The learner answers a question inside the video. */
    answer(subContentId: string, raw: number, max = 1) {
      answers[subContentId] = raw;
      const event = statement("answered", `https://lms.test/h5p?subContentId=${subContentId}`, raw, max);
      listeners.forEach((listener) => listener(event));
    },
    /** The video plays to its end (H5P.Video.ENDED is 0 in the fake frame). */
    end() {
      videoListeners.forEach((listener) => listener({ data: 0 }));
    },
    /** InteractiveVideo's own statement for the whole video. */
    complete(raw: number, max: number) {
      const event = statement("completed", "https://lms.test/h5p", raw, max);
      listeners.forEach((listener) => listener(event));
    }
  };
}

async function runPlayer(
  course: ScormCourse,
  video: ReturnType<typeof fakeVideo>,
  suspendData = "",
  loads: unknown[] = []
) {
  const lms: Record<string, string> = { "cmi.suspend_data": suspendData };
  const elements: Record<string, ReturnType<typeof fakeElement>> = {};
  const container = fakeElement();
  let mounted = false;
  container.querySelector = (selector: string) => (selector === "iframe" && mounted ? video.frame : null);
  container.querySelectorAll = (selector: string) => (selector === "iframe" && mounted ? [video.frame] : []);
  const document = {
    currentScript: null,
    body: { innerHTML: "", classList: { toggle: () => undefined } },
    head: fakeElement(),
    getElementById: (id: string) => (id === "h5p-container" ? container : (elements[id] ||= fakeElement())),
    createElement: () => fakeElement(),
    createEvent: () => ({ initEvent: () => undefined })
  };
  const context: Record<string, unknown> = {
    document,
    URL,
    location: { protocol: "https:", href: "https://lms.test/course/index.html" },
    setTimeout: () => 0,
    requestAnimationFrame: () => 0,
    dispatchEvent: () => true,
    COURSE_DATA: course,
    SCORM_BUILD: "test",
    CourseSCORM: {
      initialize: () => true,
      get: (key: string) => lms[key] || "",
      set: (key: string, value: unknown) => {
        lms[key] = String(value);
        return true;
      },
      commit: () => true
    },
    H5PStandalone: {
      H5P: function (_container: unknown, options: unknown) {
        loads.push(options);
        mounted = true;
        return Promise.resolve();
      }
    }
  };
  context.window = context;
  vm.runInNewContext(PLAYER_JS, context);
  for (let i = 0; i < 10; i += 1) await new Promise((resolve) => setImmediate(resolve));
  return Object.assign(lms, {
    finish: () => (context.CourseSCORM as { beforeFinish: () => void }).beforeFinish(),
    element: (id: string) => elements[id]
  });
}

const baseCourse = (completionRule: ScormCourse["completionRule"], required?: string[]): ScormCourse => ({
  title: "Course",
  passingScore: 70,
  navigation: "free",
  completionRule,
  contents: [{ id: "job_1234567890abcdef", title: "Video", path: "h5p/content-001", required }]
});

describe("SCORM player scoring and completion", () => {
  it("reports the whole video's score, not the last sub-question's", async () => {
    const video = fakeVideo(5);
    const lms = await runPlayer(baseCourse("passing_score"), video);
    for (const id of ["q1", "q2", "q3", "q4"]) video.answer(id, 1);
    video.answer("q5", 0);
    expect(lms["cmi.core.score.raw"]).toBe("80");
    expect(lms["cmi.core.lesson_status"]).toBe("passed");
  });

  it("keeps the best score when a later attempt is lower", async () => {
    const video = fakeVideo(2);
    const lms = await runPlayer(baseCourse("passing_score"), video);
    video.answer("q1", 1);
    video.answer("q2", 1);
    video.answer("q2", 0);
    expect(lms["cmi.core.score.raw"]).toBe("100");
  });

  it("uses the top-level statement's score when the instance has no score API", async () => {
    const video = fakeVideo(0);
    const lms = await runPlayer(baseCourse("passing_score"), video);
    video.answer("q1", 0);
    expect(lms["cmi.core.score.raw"]).toBeUndefined();
    video.complete(3, 4);
    expect(lms["cmi.core.score.raw"]).toBe("75");
  });

  it("all_required completes once every scored interaction is answered", async () => {
    const video = fakeVideo(2);
    const lms = await runPlayer(baseCourse("all_required", ["q1", "q2"]), video);
    expect(lms["cmi.core.lesson_status"]).toBe("incomplete");
    video.answer("q1", 1);
    video.answer("other", 1);
    expect(lms["cmi.core.lesson_status"]).toBe("incomplete");
    video.answer("q2", 1);
    expect(lms["cmi.core.lesson_status"]).toBe("passed");
  });

  it("all_required differs from all_completed, which waits for the video's end", async () => {
    const video = fakeVideo(1);
    const lms = await runPlayer(baseCourse("all_completed", ["q1"]), video);
    video.answer("q1", 1);
    expect(lms["cmi.core.lesson_status"]).toBe("incomplete");
  });

  it("restores answered interactions from suspend_data", async () => {
    const saved = JSON.stringify({ c: 0, v: [1], d: [0], s: [50], r: ["10"] });
    const video = fakeVideo(2);
    const lms = await runPlayer(baseCourse("all_required", ["q1", "q2"]), video, saved);
    expect(JSON.parse(lms["cmi.suspend_data"]).r).toEqual(["10"]);
    video.answer("q2", 1);
    expect(JSON.parse(lms["cmi.suspend_data"]).r).toEqual(["11"]);
    expect(lms["cmi.core.lesson_status"]).toBe("failed");
  });

  it("reports a course without graded work as completed, never failed, and sends no score", async () => {
    const video = fakeVideo(0);
    const lms = await runPlayer(baseCourse("all_completed", []), video);
    expect(lms["cmi.core.lesson_status"]).toBe("incomplete");
    expect(lms["cmi.core.exit"]).toBe("suspend");
    video.end();
    expect(lms["cmi.core.lesson_status"]).toBe("completed");
    expect(lms["cmi.core.exit"]).toBe("");
    expect(lms["cmi.core.score.raw"]).toBeUndefined();
  });

  it("passing_score without any question completes when the videos are watched", async () => {
    const video = fakeVideo(0);
    const lms = await runPlayer(baseCourse("passing_score", []), video);
    expect(lms["cmi.core.lesson_status"]).toBe("incomplete");
    video.end();
    expect(lms["cmi.core.lesson_status"]).toBe("completed");
  });

  it("keeps the attempt resumable until it is complete", async () => {
    const video = fakeVideo(2);
    const lms = await runPlayer(baseCourse("all_required", ["q1", "q2"]), video);
    video.answer("q1", 1);
    expect(lms["cmi.core.exit"]).toBe("suspend");
    video.answer("q2", 1);
    expect(lms["cmi.core.exit"]).toBe("");
  });

  it("saves each video's answers and hands them back when the video is opened again", async () => {
    const video = fakeVideo(2);
    const lms = await runPlayer(baseCourse("all_required", ["q1", "q2"]), video);
    video.answer("q1", 1);
    expect(JSON.parse(lms["cmi.suspend_data"]).u).toEqual({ 0: { progress: 4, answers: ["q1"] } });

    const loads: Array<{ contentUserData?: Array<{ state: string }>; saveFreq?: number }> = [];
    await runPlayer(baseCourse("all_required", ["q1", "q2"]), fakeVideo(2), lms["cmi.suspend_data"], loads);
    expect(JSON.parse(loads[0].contentUserData![0].state)).toEqual({ progress: 4, answers: ["q1"] });
    // h5p-standalone only restores state when saveFreq is a number.
    expect(typeof loads[0].saveFreq).toBe("number");
  });

  it("saves the latest state right before the session ends", async () => {
    const video = fakeVideo(2);
    const lms = await runPlayer(baseCourse("all_completed", ["q1", "q2"]), video);
    lms.finish();
    expect(JSON.parse(lms["cmi.suspend_data"]).u[0]).toEqual({ progress: 4, answers: [] });
  });

  it("keeps suspend_data within the SCORM 1.2 limit of 4096 characters", async () => {
    const big = { progress: 1, answers: ["x".repeat(3000)] };
    const saved = JSON.stringify({ c: 0, v: [1, 0], d: [0, 0], s: [null, null], r: ["", ""], u: { 1: big } });
    const course: ScormCourse = {
      ...baseCourse("all_completed", []),
      contents: [
        { id: "job_1234567890abcdef", title: "A", path: "h5p/content-001", required: [] },
        { id: "job_1234567890abcdee", title: "B", path: "h5p/content-002", required: [] }
      ]
    };
    const video = fakeVideo(0);
    video.instance.getCurrentState = () => ({ progress: 2, answers: ["y".repeat(2000)] });
    const lms = await runPlayer(course, video, saved);
    lms.finish();
    expect(lms["cmi.suspend_data"].length).toBeLessThanOrEqual(4096);
    expect(Object.keys(JSON.parse(lms["cmi.suspend_data"]).u)).toEqual(["0"]);
  });

  it("sequential navigation opens the next video only after the previous one is done", async () => {
    const course: ScormCourse = {
      ...baseCourse("all_completed", []),
      navigation: "sequential",
      contents: [
        { id: "job_1234567890abcdef", title: "A", path: "h5p/content-001", required: [] },
        { id: "job_1234567890abcdee", title: "B", path: "h5p/content-002", required: [] }
      ]
    };
    const video = fakeVideo(0);
    const loads: unknown[] = [];
    const lms = await runPlayer(course, video, "", loads);
    expect(loads).toHaveLength(1);
    expect(lms.element("next").disabled).toBe(true);
    expect(lms.element("next").title).toBe("أكمل المحتوى السابق أولًا");
    video.end();
    expect(lms.element("next").disabled).toBe(false);
    expect(lms.element("next").title).toBe("");
  });
});

describe("SCORM 1.2 API wrapper", () => {
  it("reports the session time in CMITimespan format when finishing", () => {
    const calls: Array<[string, string]> = [];
    const listeners: Record<string, () => void> = {};
    let now = 1_000_000;
    const context: Record<string, unknown> = {
      Date: { now: () => now },
      addEventListener: (type: string, listener: () => void) => {
        listeners[type] = listener;
      },
      API: {
        LMSInitialize: () => "true",
        LMSSetValue: (key: string, value: string) => {
          calls.push([key, value]);
          return "true";
        },
        LMSCommit: () => "true",
        LMSFinish: () => "true",
        LMSGetValue: () => ""
      }
    };
    context.window = context;
    context.parent = context;
    vm.runInNewContext(SCORM_12_JS, context);
    const scorm = context.CourseSCORM as { initialize: () => boolean; finish: () => boolean };
    expect(scorm.initialize()).toBe(true);
    now += (3600 + 2 * 60 + 5.5) * 1000;
    listeners.pagehide();
    listeners.beforeunload();
    expect(calls.filter(([key]) => key === "cmi.core.session_time")).toEqual([
      ["cmi.core.session_time", "0001:02:05.50"]
    ]);
  });
});
