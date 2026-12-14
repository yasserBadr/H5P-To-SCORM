import { createWriteStream } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import yauzl from "yauzl";
import { prepareH5PPackage, type H5PDependency } from "./dependency-resolver";

type H5PJson = {
  title?: string;
  mainLibrary?: string;
  preloadedDependencies?: H5PDependency[];
  dynamicDependencies?: H5PDependency[];
};

const MAX_FILES = 10_000;
const MAX_EXTRACTED_BYTES = 5 * 1024 * 1024 * 1024;

const openZip = (file: string) =>
  new Promise<yauzl.ZipFile>((resolve, reject) =>
    yauzl.open(file, { lazyEntries: true, decodeStrings: true, validateEntrySizes: true }, (error, zip) =>
      error ? reject(error) : resolve(zip)
    )
  );

const entryStream = (zip: yauzl.ZipFile, entry: yauzl.Entry) =>
  new Promise<NodeJS.ReadableStream>((resolve, reject) =>
    zip.openReadStream(entry, (error, stream) =>
      error || !stream ? reject(error || new Error("Unreadable ZIP entry")) : resolve(stream)
    )
  );

/** Resolves an entry name inside `destination`, refusing absolute paths and "..". */
function safeTarget(destination: string, fileName: string) {
  const normalized = fileName.replace(/\\/g, "/");
  if (
    normalized.includes("\0") ||
    normalized.startsWith("/") ||
    /^[A-Za-z]:/.test(normalized) ||
    normalized.split("/").includes("..")
  ) {
    throw new Error("Unsafe path in H5P package");
  }
  const segments = normalized.split("/").filter((segment) => segment && segment !== ".");
  const root = path.resolve(destination);
  const target = path.resolve(root, ...segments);
  if (target !== root && !target.startsWith(root + path.sep)) throw new Error("Unsafe path in H5P package");
  return { target, isDirectory: normalized.endsWith("/") };
}

/** Extracts the archive with size, count and path checks. Returns the extracted byte count. */
async function extract(archive: string, destination: string) {
  const zip = await openZip(archive);
  let files = 0;
  let total = 0;
  await new Promise<void>((resolve, reject) => {
    zip.on("error", reject);
    zip.on("end", resolve);
    zip.on("entry", async (entry: yauzl.Entry) => {
      try {
        files += 1;
        total += entry.uncompressedSize;
        if (files > MAX_FILES || total > MAX_EXTRACTED_BYTES)
          throw new Error("H5P package exceeds safe extraction limits");
        const { target, isDirectory } = safeTarget(destination, entry.fileName);
        if (isDirectory) {
          await mkdir(target, { recursive: true });
        } else {
          await mkdir(path.dirname(target), { recursive: true });
          await pipeline(await entryStream(zip, entry), createWriteStream(target, { flags: "wx" }));
        }
        zip.readEntry();
      } catch (error) {
        zip.close();
        reject(error);
      }
    });
    zip.readEntry();
  });
  return total;
}

export async function extractAndValidate(archive: string, destination: string) {
  const extractedBytes = await extract(archive, destination);

  let h5p: H5PJson;
  try {
    h5p = JSON.parse(await readFile(path.join(destination, "h5p.json"), "utf8"));
  } catch {
    throw new Error("h5p.json is missing or invalid");
  }
  try {
    JSON.parse(await readFile(path.join(destination, "content", "content.json"), "utf8"));
  } catch {
    throw new Error("content/content.json is missing or invalid");
  }
  if (h5p.mainLibrary !== "H5P.InteractiveVideo") throw new Error("This file is not H5P Interactive Video");

  await prepareH5PPackage(destination);
  const mainDependency = (h5p.preloadedDependencies || []).find(
    (dependency) => dependency.machineName === h5p.mainLibrary
  );
  const version = mainDependency
    ? `${mainDependency.majorVersion}.${mainDependency.minorVersion}`
    : "version not declared";
  return { title: h5p.title || "Untitled Interactive Video", mainLibrary: h5p.mainLibrary, version, extractedBytes };
}
