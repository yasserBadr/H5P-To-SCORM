import { ZipArchive } from "archiver";
import { createWriteStream } from "node:fs";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { jobDir, readMeta, touchJob, validJobId } from "@/lib/jobs/storage";
import { prepareH5PPackage } from "@/lib/h5p/dependency-resolver";
import { requiredInteractionIds } from "@/lib/h5p/interactions";
import { LAUNCH_WARNING_CSS } from "./extra-css";
import { DEFAULT_ACCENT, DEFAULT_BACKGROUND } from "./palette";
import {
  H5P_RUNTIME_DIRECTORY,
  indexHtml,
  manifestXml,
  PACKAGE_README,
  PLAYER_CSS,
  PLAYER_JS,
  PLAYER_RESPONSIVE_CSS,
  SCORM_12_JS,
  SCORM_BUILD,
  type ScormCourse
} from "./templates";

export type ScormSettings = {
  jobIds: string[];
  courseTitle: string;
  passingScore: number;
  navigation: ScormCourse["navigation"];
  completionRule: ScormCourse["completionRule"];
  playerBackground: string;
  playerAccent: string;
};

const safeColor = (value: string, fallback: string) => (/^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback);

async function listFiles(root: string, directory = root): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) found.push(...(await listFiles(root, absolute)));
    else if (entry.isFile()) found.push(path.relative(root, absolute).split(path.sep).join("/"));
  }
  return found;
}

/**
 * Download names: an ASCII fallback for old clients and the real (possibly
 * Arabic) title for the RFC 6266 `filename*` parameter.
 */
export function downloadNames(title: string) {
  const build = SCORM_BUILD.replace(/[^a-zA-Z0-9.-]+/g, "-");
  const ascii = title
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  // Keep letters in any script; drop characters that are not allowed in file names.
  const unicode = title
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  return {
    ascii: `${ascii || "H5P_Course"}_SCORM_1.2_build-${build}.zip`,
    unicode: `${unicode || "H5P Course"} - SCORM 1.2.zip`
  };
}

/** A Content-Disposition value carrying both names. */
export function contentDisposition(title: string) {
  const names = downloadNames(title);
  return `attachment; filename="${names.ascii}"; filename*=UTF-8''${encodeURIComponent(names.unicode)}`;
}

async function zipDirectory(source: string, target: string) {
  await new Promise<void>((resolve, reject) => {
    const output = createWriteStream(target, { flags: "wx" });
    const archive = new ZipArchive({ zlib: { level: 6 } });
    output.on("close", resolve);
    output.on("error", reject);
    archive.on("warning", (error) => (error.code === "ENOENT" ? undefined : reject(error)));
    archive.on("error", reject);
    archive.pipe(output);
    archive.directory(source, false);
    void archive.finalize();
  });
}

export async function generateScormPackage(settings: ScormSettings) {
  const uniqueJobIds = [...new Set(settings.jobIds)];
  if (!uniqueJobIds.length || uniqueJobIds.length > 50 || uniqueJobIds.some((id) => !validJobId(id))) {
    throw new Error("قائمة ملفات H5P غير صالحة.");
  }

  const temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), "h5p-scorm-build-"));
  try {
    const zipPath = await buildPackage(settings, uniqueJobIds, temporaryDirectory);
    return { zipPath, temporaryDirectory, title: packageTitle(settings) };
  } catch (error) {
    // A failed build must not leave its copied videos and libraries behind.
    await rm(temporaryDirectory, { recursive: true, force: true });
    throw error;
  }
}

const packageTitle = (settings: ScormSettings) =>
  settings.courseTitle.trim().slice(0, 200) || "H5P Interactive Video Course";

async function buildPackage(settings: ScormSettings, uniqueJobIds: string[], temporaryDirectory: string) {
  const packageDirectory = path.join(temporaryDirectory, "package");
  const zipPath = path.join(temporaryDirectory, "course.zip");
  await mkdir(packageDirectory);

  const contents: ScormCourse["contents"] = [];
  for (let index = 0; index < uniqueJobIds.length; index += 1) {
    const jobId = uniqueJobIds[index];
    const meta = await readMeta(jobId).catch(() => {
      throw new Error(
        `أحد الملفات المرفوعة لم يعد متاحًا (انتهت صلاحيته أو حُذف). ارفع الملف رقم ${index + 1} مرة أخرى.`
      );
    });
    await touchJob(jobId);
    const folder = `content-${String(index + 1).padStart(3, "0")}`;
    const contentDirectory = path.join(packageDirectory, "h5p", folder);
    await cp(path.join(jobDir(jobId), "content"), contentDirectory, { recursive: true });
    await prepareH5PPackage(contentDirectory);
    const contentJson = JSON.parse(await readFile(path.join(contentDirectory, "content", "content.json"), "utf8"));
    contents.push({
      id: jobId,
      title: meta.title,
      path: `h5p/${folder}`,
      required: requiredInteractionIds(contentJson)
    });
  }

  const course: ScormCourse = {
    title: packageTitle(settings),
    passingScore: Math.max(0, Math.min(100, Math.round(settings.passingScore))),
    navigation: settings.navigation,
    completionRule: settings.completionRule,
    theme: {
      background: safeColor(settings.playerBackground, DEFAULT_BACKGROUND),
      accent: safeColor(settings.playerAccent, DEFAULT_ACCENT)
    },
    contents
  };

  await mkdir(path.join(packageDirectory, "course"), { recursive: true });
  await mkdir(path.join(packageDirectory, "player"), { recursive: true });
  await mkdir(path.join(packageDirectory, "scorm"), { recursive: true });
  await mkdir(path.join(packageDirectory, "assets"), { recursive: true });
  await cp(
    path.join(process.cwd(), "node_modules", "h5p-standalone", "dist"),
    path.join(packageDirectory, "assets", H5P_RUNTIME_DIRECTORY),
    { recursive: true }
  );
  await Promise.all([
    writeFile(path.join(packageDirectory, "index.html"), indexHtml(course), "utf8"),
    writeFile(path.join(packageDirectory, "course", "course.json"), JSON.stringify(course, null, 2), "utf8"),
    writeFile(path.join(packageDirectory, "player", "player.js"), PLAYER_JS, "utf8"),
    writeFile(
      path.join(packageDirectory, "player", "player.css"),
      PLAYER_CSS + PLAYER_RESPONSIVE_CSS + LAUNCH_WARNING_CSS,
      "utf8"
    ),
    writeFile(path.join(packageDirectory, "scorm", "scorm12.js"), SCORM_12_JS, "utf8"),
    writeFile(path.join(packageDirectory, "SCORM-README.txt"), PACKAGE_README, "utf8")
  ]);

  const files = (await listFiles(packageDirectory)).sort();
  await writeFile(path.join(packageDirectory, "imsmanifest.xml"), manifestXml(course.title, files), "utf8");
  await zipDirectory(packageDirectory, zipPath);
  return zipPath;
}
